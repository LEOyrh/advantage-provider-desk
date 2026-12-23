// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { EMPTY, STEPS, couldBeReal, jobProblems, problemsIn, tidy, type Answers, type Problem, type StepId } from "./application";
import type { Job } from "./form";

/**
 * What stands in the boxes of one part of the application, and what is wrong with it. The browser asks while someone
 * types and the server asks again before it saves, both with these functions, so they can never disagree.
 */

/** The buttons that lead to another part stand outside the form. They find it by this name, with or without JavaScript. */
export const PART = "part";

export type Typed = Partial<Record<Exclude<keyof Answers, "jobs">, string>>;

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
  delete typed.jobs;
  return typed;
}

/** The job in the boxes, or null when nobody has typed one and nobody asked to add it. */
export function readJob(form: FormData): Job | null {
  const job = { place: typedText(form, "place"), from: typedDate(form, "from", false), to: form.has("still") ? "present" : typedDate(form, "to", false) };
  const typed = job.place !== "" || job.from !== "" || (job.to !== "" && job.to !== "present");
  return typed || form.has("add") ? job : null;
}

/** What is wrong with the boxes as they are now. The jobs already added decide whether a gap has to be explained. */
export function problemsTyped(step: StepId, form: FormData, jobs: Job[], today: string): Problem[] {
  const job = step === "work" ? readJob(form) : null;
  if (job) return jobProblems(tidy({ ...EMPTY, jobs: [job] }, today).jobs[0], today).map((p) => ({ field: "jobs", ...p }));
  return problemsIn(step, tidy({ ...EMPTY, jobs, ...readStep(step, form) }, today), today);
}

/** Something that is allowed and still looks like a slip. It is said once and holds nobody up. */
export function caution(field: string, value: string): string | null {
  if (field === "npi") {
    const digits = value.replace(/[\s-]/g, "");
    if (/^\d{10}$/.test(digits) && !couldBeReal(digits)) return "The last digit does not fit the others, so nobody has this number. If it is yours, look for a typo. If you made it up to try this out, go on.";
  }
  if (field === "name") {
    if (/\d/.test(value)) return "There is a digit in this name. Is that right?";
    if (value.trim() && !/\s/.test(value.trim())) return "This is one word. Boards search by first and last name.";
  }
  return null;
}
