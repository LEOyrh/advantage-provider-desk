// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * The application as a printed form. The sample files, the guided application and the rules all take the questions from
 * here, so the words on the screen are the words that get signed.
 */

/**
 * The first two decide which papers are needed. CMS wants a statement about the other five, apart from the last, which
 * comes from NCQA (Medicare Managed Care Manual ch. 6, 60.3, and NCQA CR 3).
 */
export const QUESTIONS = [
  { answer: "boardCertified", field: "board_certified", text: "Are you certified by a specialty board?" },
  { answer: "controlledDrugs", field: "prescribes_controlled", text: "Do you prescribe controlled drugs?" },
  {
    answer: "discipline",
    field: "discipline_disclosed",
    text: "Has any licensing board, in any state, ever taken action against your license, including a reprimand, fine, probation or loss of the license?",
  },
  { answer: "privileges", field: "privileges_lost", text: "Has a hospital or clinic ever ended, limited or refused to renew your privileges?" },
  { answer: "felony", field: "felony", text: "Have you ever been convicted of a felony?" },
  { answer: "limits", field: "work_limits", text: "Is there anything that limits your ability to do this work safely, with or without accommodation?" },
  { answer: "drugs", field: "illegal_drugs", text: "Do you use illegal drugs now?" },
] as const;

export type Question = (typeof QUESTIONS)[number]["answer"];

export interface Job {
  /** Months, as 2021-06. */
  from: string;
  /** A month, or "present". */
  to: string;
  place: string;
}

export interface Form {
  name: string;
  npi: string;
  /** Anything else about the person, as a label and what they wrote. */
  about?: [label: string, value: string][];
  jobs: Job[];
  /** The questions answered with yes, with what the person wrote about it. Every other answer is no. */
  yes: Partial<Record<Question, string>>;
  comments?: string;
  statement: string;
  /** The line under the title. */
  copy?: string;
  /** Null until it is signed. */
  signedOn: string | null;
}

const slashed = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;
export const spelledOut = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${date}T00:00:00Z`));

export const jobLine = (job: Job) => `${slashed(job.from)} to ${job.to === "present" ? "present" : slashed(job.to)}   ${job.place.trim()}`;
export const nameLine = (name: string) => `Full legal name: ${name}`;
export const npiLine = (npi: string) => `National Provider Identifier: ${npi}`;
export const dateLine = (signedOn: string) => `Date signed: ${spelledOut(signedOn)}`;
export const answerLine = (question: Question, yes: Form["yes"]) => {
  const at = QUESTIONS.findIndex((q) => q.answer === question);
  return `3.${at + 1} ${QUESTIONS[at].text}  ${question in yes ? "Yes" : "No"}`;
};

export function printForm(form: Form): string {
  return [
    "APPLICATION FOR NETWORK PARTICIPATION",
    form.copy ?? "Practitioner copy. Made-up data for a prototype.",
    "",
    "SECTION 1. ABOUT YOU",
    nameLine(form.name),
    npiLine(form.npi),
    ...(form.about ?? []).map(([label, value]) => `${label}: ${value}`),
    "",
    "SECTION 2. WORK HISTORY (most recent first, at least five years)",
    ...form.jobs.map(jobLine),
    "",
    "SECTION 3. QUESTIONS",
    ...QUESTIONS.flatMap(({ answer }) => [answerLine(answer, form.yes), ...(form.yes[answer] ? [`    Details: ${form.yes[answer]}`] : [])]),
    "",
    "SECTION 4. COMMENTS",
    form.comments || "None.",
    "",
    "SECTION 5. STATEMENT",
    form.statement,
    form.signedOn ? `Signed: ${form.name}` : "Not signed yet.",
    ...(form.signedOn ? [dateLine(form.signedOn)] : []),
  ].join("\n");
}
