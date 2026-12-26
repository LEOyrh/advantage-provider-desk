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

/** What an organization is asked. Medicare asks both of every facility that enrolls (form CMS-855A, section 3). */
export const FACILITY_QUESTIONS = [
  {
    answer: "agencyAction",
    field: "agency_action",
    text: "Has a licensing agency, Medicare, Medicaid or an accreditor ever acted against this organization, for example with a fine, limits on a license, or the end of an agreement?",
  },
  {
    answer: "barred",
    field: "barred_people",
    text: "Has this organization, an owner or someone who runs it ever been convicted of a crime linked to health care, or been barred from a federal health program?",
  },
] as const;

export type FacilityQuestion = (typeof FACILITY_QUESTIONS)[number]["answer"];

/** The question that this value answers, as it is printed on the form. */
export const questionFor = (field: string): string | undefined => [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => q.field === field)?.text;

export interface Job {
  /** Months, as 2021-06. */
  from: string;
  /** A month, or "present". */
  to: string;
  place: string;
}

/** A place where an organization sees members. */
export interface Site {
  name: string;
  city: string;
}

/** Someone who owns part of it. The share is in percent, as typed. */
export interface Owned {
  name: string;
  share: string;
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

export interface FacilityForm {
  name: string;
  npi: string;
  type: string;
  /** Who operates it. Left out where nobody was asked. */
  operatedBy?: string;
  sites: Site[];
  owners: Owned[];
  yes: Partial<Record<FacilityQuestion, string>>;
  /** Who signs, with their title. */
  officer: string;
  statement: string;
  copy?: string;
  signedOn: string | null;
}

const slashed = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;
export const spelledOut = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${date}T00:00:00Z`));

export const jobLine = (job: Job) => `${slashed(job.from)} to ${job.to === "present" ? "present" : slashed(job.to)}   ${job.place.trim()}`;
export const nameLine = (name: string) => `Full legal name: ${name}`;
export const npiLine = (npi: string) => `National Provider Identifier: ${npi}`;
export const dateLine = (signedOn: string) => `Date signed: ${spelledOut(signedOn)}`;
const asked = (questions: readonly { answer: string; text: string }[], question: string, yes: object) => {
  const at = questions.findIndex((q) => q.answer === question);
  return `3.${at + 1} ${questions[at].text}  ${question in yes ? "Yes" : "No"}`;
};
export const answerLine = (question: Question, yes: Form["yes"]) => asked(QUESTIONS, question, yes);

export const legalNameLine = (name: string) => `Legal name of organization: ${name}`;
export const siteLine = (site: Site) => `${site.name}, ${site.city}, Oklahoma`;
export const ownerLine = (owner: Owned) => `${owner.name}, ${owner.share}%`;
export const NOBODY_OWNS = "Nobody owns 5 percent or more.";
export const facilityAnswerLine = (question: FacilityQuestion, yes: FacilityForm["yes"]) => asked(FACILITY_QUESTIONS, question, yes);

export const OPERATED = "Operated by";

const details = (what: string | undefined) => (what ? [`    Details: ${what}`] : []);
/** Every question with its answer, and what the person wrote about a yes. */
export const questionLines = (yes: Form["yes"]) => QUESTIONS.flatMap(({ answer }) => [answerLine(answer, yes), ...details(yes[answer])]);
export const facilityQuestionLines = (yes: FacilityForm["yes"]) => FACILITY_QUESTIONS.flatMap(({ answer }) => [facilityAnswerLine(answer, yes), ...details(yes[answer])]);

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
    ...questionLines(form.yes),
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

export function printFacilityForm(form: FacilityForm): string {
  return [
    "FACILITY APPLICATION AND OWNERSHIP DISCLOSURE",
    form.copy ?? "Made-up data for a prototype.",
    "",
    "SECTION 1. THE ORGANIZATION",
    legalNameLine(form.name),
    npiLine(form.npi),
    `Type of organization: ${form.type}`,
    ...(form.operatedBy === undefined ? [] : [`${OPERATED}: ${form.operatedBy}`]),
    "Locations:",
    ...form.sites.map((site) => `  ${siteLine(site)}`),
    "",
    "SECTION 2. OWNERS",
    "List every person or company that owns 5 percent or more.",
    ...(form.owners.length > 0 ? form.owners.map((owner, i) => `  ${i + 1}. ${ownerLine(owner)}`) : [`  ${NOBODY_OWNS}`]),
    "",
    "SECTION 3. QUESTIONS",
    ...facilityQuestionLines(form.yes),
    "",
    "SECTION 4. STATEMENT",
    form.statement,
    `Authorized officer: ${form.officer}`,
    form.signedOn ? dateLine(form.signedOn) : "Not signed yet.",
  ].join("\n");
}
