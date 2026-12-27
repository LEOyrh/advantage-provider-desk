// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import {
  EMPTY, LISTS, STEPS, isListStep, itemProblems, problemsIn, tidy, withItems, type Answers, type Item, type ListField, type ListStep,
  type Problem, type StepId,
} from "./application";
import { couldBeReal } from "./npi";

/**
 * What stands in the boxes of one part of the application, and what is wrong with it. The browser asks while someone
 * types and the server asks again before it saves, both with these functions, so they can never disagree.
 */

/** The buttons that lead to another part stand outside the form. They find it by this name, with or without JavaScript. */
export const PART = "part";

/** Not the lists, which only ever get one more or one less, and not who applies, which is chosen before the first part. */
export type Typed = Partial<Record<Exclude<keyof Answers, ListField | "applicant">, string>>;
/** The lists as they are so far. */
export type Lists = Pick<Answers, ListField>;

/** The text of one box. Something no browser sends counts as nothing. */
export function typedText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" && value.length <= 5000 && !value.includes("\0") ? value.trim() : "";
}

/** As 1984-05-17, or 2021-06 without a day. Whatever does not add up to a date is refused by the rules. */
function typedDate(form: FormData, name: string, withDay: boolean): string {
  const [year, month, day] = [typedText(form, `${name}Year`), typedText(form, `${name}Month`), withDay ? typedText(form, `${name}Day`) : ""];
  if (!year && !month && !day) return "";
  return [year, month, ...(withDay ? [day && day.padStart(2, "0")] : [])].join("-");
}

export function readStep(step: StepId, form: FormData): Typed {
  const typed: Record<string, string> = {};
  for (const name of STEPS.find((s) => s.id === step)!.fields) if (form.has(name)) typed[name] = typedText(form, name);
  if (step === "you") typed.birthDate = typedDate(form, "birthDate", true);
  // A box without a tick sends nothing at all.
  if (step === "owners") typed.noOwners = form.has("noOwners") ? "yes" : "";
  for (const { field } of Object.values(LISTS)) delete typed[field];
  return typed;
}

/** The job, place or owner in the boxes, or null when nobody has typed one and nobody asked to add it. */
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

/** One job, place or owner in the form the rules read it. */
export const tidyItem = (step: ListStep, item: Item, today: string): Item => withItems(EMPTY, step, [item], today)[LISTS[step].field][0];

/** What is wrong with the boxes as they are now. The jobs already added decide whether a gap has to be explained. */
export function problemsTyped(step: StepId, form: FormData, lists: Lists, today: string): Problem[] {
  if (isListStep(step)) {
    const item = readItem(step, form);
    if (item) return itemProblems(step, tidyItem(step, item, today), today).map((p) => ({ field: LISTS[step].field, ...p }));
  }
  return problemsIn(step, tidy({ ...EMPTY, ...lists, ...readStep(step, form) }, today), today);
}

/** Something that is allowed and still looks like a slip. It is said once and holds nobody up. */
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
