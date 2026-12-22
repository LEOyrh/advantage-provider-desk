// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate, monthName } from "./dates";
import { findGap } from "./evaluate";
import { PLAN } from "./policy";
import { hasSsn } from "./ssn";

/**
 * The application as a list of questions: what is asked, what a good answer looks like, and what is still open. The
 * page shows one step at a time, and signing asks the same rules again, so nothing depends on the page having asked.
 */

export type YesNo = "yes" | "no";

export interface Job {
  /** Months, as 2021-06. */
  from: string;
  /** A month, or "present". */
  to: string;
  place: string;
}

export interface Answers {
  npi: string;
  name: string;
  birthDate: string;
  profession: string;
  specialty: string;
  clinic: string;
  city: string;
  employed: string;
  tribal: string;
  jobs: Job[];
  /** Why there is a gap in the jobs, when there is one. */
  gapNote: string;
  boardCertified: string;
  controlledDrugs: string;
  discipline: string;
  disciplineNote: string;
  limits: string;
  limitsNote: string;
}

export const EMPTY: Answers = {
  npi: "",
  name: "",
  birthDate: "",
  profession: "",
  specialty: "",
  clinic: "",
  city: "",
  employed: "",
  tribal: "",
  jobs: [],
  gapNote: "",
  boardCertified: "",
  controlledDrugs: "",
  discipline: "",
  disciplineNote: "",
  limits: "",
  limitsNote: "",
};

export const PROFESSIONS = { MD: "Doctor of medicine (MD)", DO: "Doctor of osteopathic medicine (DO)", NP: "Nurse practitioner (NP)" } as const;

export const STEPS = [
  { id: "npi", title: "Your NPI number", fields: ["npi"] },
  { id: "you", title: "About you", fields: ["name", "birthDate", "profession", "specialty"] },
  { id: "place", title: "Where you see patients", fields: ["clinic", "city", "employed", "tribal"] },
  { id: "work", title: "Work history", fields: ["jobs", "gapNote"] },
  { id: "board", title: "Board certification", fields: ["boardCertified"] },
  { id: "drugs", title: "Controlled drugs", fields: ["controlledDrugs"] },
  { id: "discipline", title: "Discipline", fields: ["discipline", "disciplineNote"] },
  { id: "limits", title: "Doing the work safely", fields: ["limits", "limitsNote"] },
] as const satisfies readonly { id: string; title: string; fields: readonly (keyof Answers)[] }[];

export type StepId = (typeof STEPS)[number]["id"];

export interface Problem {
  field: keyof Answers;
  text: string;
}

export const MOST_JOBS = 20;
const LONGEST = { line: 120, note: 1000 };

/**
 * A number that passes the official check digit (Luhn, with 80840 in front) can belong to a real person. Nothing here
 * may ever be made up about one of those.
 */
export function couldBeReal(npi: string): boolean {
  if (!/^\d{10}$/.test(npi)) return false;
  const digits = `80840${npi}`.split("").map(Number).reverse();
  return digits.reduce((sum, digit, i) => sum + (i % 2 === 0 ? digit : digit * 2 > 9 ? digit * 2 - 9 : digit * 2), 0) % 10 === 0;
}

/** One line of text for a form. A line break in a name could pass itself off as the next line of the form. */
function line(text: string, empty: string): string | null {
  if (!text.trim()) return empty;
  if (/[\p{Cc}\u2028\u2029]/u.test(text)) return "Write this on one line.";
  if (text.length > LONGEST.line) return `Use at most ${LONGEST.line} characters.`;
  return ssn(text);
}

function note(text: string, empty: string): string | null {
  if (text.trim().length < 15) return empty;
  if (text.length > LONGEST.note) return `Use at most ${LONGEST.note} characters.`;
  return ssn(text);
}

const ssn = (text: string) => (hasSsn(text) ? "Leave out the Social Security number. We never need it here." : null);
const yesNo = (value: string) => (value === "yes" || value === "no" ? null : "Choose yes or no.");
const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** As the rules read a job, and as the reading of a typed application stores it. */
export const jobText = (job: Job) => `${job.from} to ${job.to} at ${job.place.trim()}`;

function jobProblem(job: Job, month: string): string | null {
  if (!isMonth(job.from)) return "Choose the month it started.";
  if (job.to !== "present" && !isMonth(job.to)) return "Choose the month it ended, or say you still work there.";
  if (job.from > month || (job.to !== "present" && job.to > month)) return "A job cannot start or end in the future.";
  if (job.to !== "present" && job.to < job.from) return "It ends before it starts.";
  return line(job.place, "Write where you worked.");
}

/** The gap an applicant is asked about, or null. The same rule decides later whether the file has one. */
export function gapIn(jobs: Job[], today: string): { from: string; to: string; months: number } | null {
  const gap = findGap(jobs.map(jobText), today);
  return gap === "unreadable" ? null : gap;
}

function check(field: keyof Answers, a: Answers, today: string): string | null {
  switch (field) {
    case "npi":
      return /^\d{10}$/.test(a.npi) ? null : "An NPI number has 10 digits.";
    case "name":
      return line(a.name, "Write your full legal name.");
    case "birthDate":
      if (!isDate(a.birthDate)) return "Choose your date of birth.";
      return a.birthDate > `${Number(today.slice(0, 4)) - 18}${today.slice(4)}` || a.birthDate < "1900" ? "Check the year." : null;
    case "profession":
      return Object.hasOwn(PROFESSIONS, a.profession) ? null : "Choose your profession.";
    case "specialty":
      return line(a.specialty, "Write your specialty.");
    case "clinic":
      return line(a.clinic, "Write the name of the clinic.");
    case "city":
      return line(a.city, "Write the city.");
    case "jobs": {
      if (a.jobs.length === 0) return `Add at least one job from the last ${PLAN.workHistoryYears} years.`;
      if (a.jobs.length > MOST_JOBS) return `List at most ${MOST_JOBS} jobs.`;
      const wrong = a.jobs.map((job, i) => [i + 1, jobProblem(job, today.slice(0, 7))] as const).find(([, problem]) => problem);
      return wrong ? `Job ${wrong[0]}: ${wrong[1]}` : null;
    }
    case "gapNote": {
      if (a.jobs.length === 0 || check("jobs", a, today)) return null; // one thing at a time
      const gap = gapIn(a.jobs, today);
      return gap ? note(a.gapNote, `Nothing is listed from ${monthName(gap.from)} to ${monthName(gap.to)}. Say in a sentence what you did then.`) : null;
    }
    case "disciplineNote":
      return a.discipline === "yes" ? note(a.disciplineNote, "Say in a sentence what happened, when, and which board it was.") : null;
    case "limitsNote":
      return a.limits === "yes" ? note(a.limitsNote, "Say in a sentence what the limit is, and what you need to work safely.") : null;
    default:
      return yesNo(a[field]);
  }
}

/** What is wrong with the answers of one step. Empty when it is done. */
export const problemsIn = (step: StepId, answers: Answers, today: string): Problem[] =>
  STEPS.find((s) => s.id === step)!.fields.flatMap((field) => {
    const text = check(field, answers, today);
    return text ? [{ field, text }] : [];
  });

export const isDone = (step: StepId, answers: Answers, today: string) => problemsIn(step, answers, today).length === 0;

/** Where to go on, or null when every question that applies has a good answer and the application can be signed. */
export const openStep = (answers: Answers, today: string): StepId | null => STEPS.find((step) => !isDone(step.id, answers, today))?.id ?? null;
