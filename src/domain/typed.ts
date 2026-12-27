// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import {
  EMPTY, LISTS, STEPS, isListStep, itemProblems, problemsIn, tidy, withItems, type Answers, type Item, type ListField, type ListStep,
  type Problem, type StepId,
} from "./application";
import { couldBeReal } from "./npi";

/**
 * Reads what the applicant typed in one step of the application and checks it. The browser uses these functions while
 * the applicant types, and the server uses them again before saving, so both always agree.
 */

/**
 * The HTML ID of the step form. Buttons that lead to other steps are outside the form and refer to it by this ID, which
 * also works without JavaScript.
 */
export const PART = "part";

/**
 * Without the lists, which change one entry at a time, and without the applicant type, which is chosen before the first
 * step.
 */
export type Typed = Partial<Record<Exclude<keyof Answers, ListField | "applicant">, string>>;
export type Lists = Pick<Answers, ListField>;

/** The text of one input. A value that a browser wouldn't send counts as empty. */
export function typedText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" && value.length <= 5000 && !value.includes("\0") ? value.trim() : "";
}

/** Returns a date as 1984-05-17, or as 2021-06 without a day. The rules reject an incomplete or invalid date. */
function typedDate(form: FormData, name: string, withDay: boolean): string {
  const [year, month, day] = [typedText(form, `${name}Year`), typedText(form, `${name}Month`), withDay ? typedText(form, `${name}Day`) : ""];
  if (!year && !month && !day) return "";
  return [year, month, ...(withDay ? [day && day.padStart(2, "0")] : [])].join("-");
}

export function readStep(step: StepId, form: FormData): Typed {
  const typed: Record<string, string> = {};
  for (const name of STEPS.find((s) => s.id === step)!.fields) if (form.has(name)) typed[name] = typedText(form, name);
  if (step === "you") typed.birthDate = typedDate(form, "birthDate", true);
  // A browser sends nothing for an unchecked box.
  if (step === "owners") typed.noOwners = form.has("noOwners") ? "yes" : "";
  for (const { field } of Object.values(LISTS)) delete typed[field];
  return typed;
}

/** The entry in the inputs, or null if they are empty and the applicant didn't press the add button. */
export function readItem(step: ListStep, form: FormData): Item | null {
  const text = (name: string) => typedText(form, name);
  const adding = form.has("add");
  if (step === "work") {
    const job = { place: text("place"), from: typedDate(form, "from", false), to: form.has("still") ? "present" : typedDate(form, "to", false) };
    return adding || job.place !== "" || job.from !== "" || (job.to !== "" && job.to !== "present") ? job : null;
  }
  const item = step === "sites" ? { name: text("siteName"), city: text("siteCity") } : { name: text("ownerName"), share: text("ownerShare") };
  return adding || Object.values(item).some((value) => value !== "") ? item : null;
}

export const tidyItem = (step: ListStep, item: Item, today: string): Item => withItems(EMPTY, step, [item], today)[LISTS[step].field][0];

/**
 * What is wrong with the current inputs. Jobs that were already added are needed to check whether a gap needs an
 * explanation.
 */
export function problemsTyped(step: StepId, form: FormData, lists: Lists, today: string): Problem[] {
  if (isListStep(step)) {
    const item = readItem(step, form);
    if (item) return itemProblems(step, tidyItem(step, item, today), today).map((p) => ({ field: LISTS[step].field, ...p }));
  }
  return problemsIn(step, tidy({ ...EMPTY, ...lists, ...readStep(step, form) }, today), today);
}

/** A warning about a value that is allowed but may be a mistake. It doesn't stop the applicant. */
export function caution(field: string, value: string): string | null {
  if (field === "npi" || field === "orgNpi") {
    const digits = value.replace(/[\s-]/g, "");
    if (/^\d{10}$/.test(digits) && !couldBeReal(digits)) return "This is not a valid NPI number, because its last digit does not match the others. Check it for a typo. If you made up a number to try the demo, you can continue.";
  }
  if (field === "name" || field === "officer") {
    if (/\d/.test(value)) return "This name has a digit in it. Please check that it is correct.";
    if (value.trim() && !/\s/.test(value.trim())) return "This is only one word. Licensing boards search by first and last name.";
  }
  return null;
}
