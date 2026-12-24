// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths, isDate, monthName } from "./dates";
import { NOBODY } from "./fields";
import { findGaps, type Gap } from "./gaps";
import { person, plain } from "./names";
import {
  FACILITY_QUESTIONS, NOBODY_OWNS, QUESTIONS, answerLine, dateLine, facilityAnswerLine, jobLine, legalNameLine, nameLine, npiLine, ownerLine, printFacilityForm, printForm, siteLine,
  type FacilityForm, type Form, type Job, type Owned, type Site,
} from "./form";
import { FACILITY_TYPES, OPERATED_BY, OPERATORS, PLAN, isOperator } from "./policy";
import { hasSsn } from "./ssn";

/**
 * The application as a list of questions: what is asked, what a good answer looks like, and what is still open. The
 * page shows one step at a time, and signing asks the same rules again, so nothing depends on the page having asked.
 *
 * One clinician and one organization fill in different parts. Both sets of answers are kept, so somebody who picked the
 * wrong one can go back without losing anything. Only the answers of the one who applies are checked and sent.
 */

export type YesNo = "yes" | "no";
export type Applicant = "person" | "organization";

export interface Answers {
  applicant: Applicant;
  npi: string;
  name: string;
  /** Another name they have worked under. Boards keep the old one. */
  otherName: string;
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
  privileges: string;
  privilegesNote: string;
  felony: string;
  felonyNote: string;
  limits: string;
  limitsNote: string;
  drugs: string;
  drugsNote: string;
  orgNpi: string;
  orgName: string;
  orgType: string;
  /** One of `OPERATED_BY`. */
  operatedBy: string;
  sites: Site[];
  owners: Owned[];
  /** "yes" once somebody says so. Leaving the list empty says nothing. */
  noOwners: string;
  officer: string;
  officerTitle: string;
  agencyAction: string;
  agencyActionNote: string;
  barred: string;
  barredNote: string;
}

export const EMPTY: Answers = {
  applicant: "person",
  npi: "",
  name: "",
  otherName: "",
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
  privileges: "",
  privilegesNote: "",
  felony: "",
  felonyNote: "",
  limits: "",
  limitsNote: "",
  drugs: "",
  drugsNote: "",
  orgNpi: "",
  orgName: "",
  orgType: "",
  operatedBy: "",
  sites: [],
  owners: [],
  noOwners: "",
  officer: "",
  officerTitle: "",
  agencyAction: "",
  agencyActionNote: "",
  barred: "",
  barredNote: "",
};

export const PROFESSIONS = { MD: "Doctor of medicine (MD)", DO: "Doctor of osteopathic medicine (DO)", NP: "Nurse practitioner (NP)" } as const;

interface Step {
  id: string;
  title: string;
  fields: readonly (keyof Answers)[];
}

export const PERSON_STEPS = [
  { id: "npi", title: "Your NPI number", fields: ["npi"] },
  { id: "you", title: "About you", fields: ["name", "otherName", "birthDate", "profession", "specialty"] },
  { id: "place", title: "Where you see patients", fields: ["clinic", "city", "employed", "tribal"] },
  { id: "work", title: "Work history", fields: ["jobs", "gapNote"] },
  { id: "board", title: "Board certification", fields: ["boardCertified"] },
  { id: "controlled", title: "Controlled drugs", fields: ["controlledDrugs"] },
  { id: "discipline", title: "Discipline", fields: ["discipline", "disciplineNote"] },
  { id: "privileges", title: "Hospital privileges", fields: ["privileges", "privilegesNote"] },
  { id: "felony", title: "Felony convictions", fields: ["felony", "felonyNote"] },
  { id: "limits", title: "Ability to work safely", fields: ["limits", "limitsNote"] },
  { id: "drugs", title: "Illegal drug use", fields: ["drugs", "drugsNote"] },
] as const satisfies readonly Step[];

/**
 * An organization is not asked what its papers show, such as the number of its license or who accredited it. It would
 * be one more thing to type and one more thing that can differ. The papers are asked for once the form is in.
 */
export const ORGANIZATION_STEPS = [
  { id: "number", title: "NPI number", fields: ["orgNpi"] },
  { id: "organization", title: "Type of organization", fields: ["orgName", "orgType", "operatedBy"] },
  { id: "sites", title: "Locations", fields: ["sites"] },
  { id: "owners", title: "Owners", fields: ["owners", "noOwners"] },
  { id: "officer", title: "Authorized signer", fields: ["officer", "officerTitle"] },
  { id: "agencies", title: "Agency and accreditor actions", fields: ["agencyAction", "agencyActionNote"] },
  { id: "barred", title: "Convictions and exclusions", fields: ["barred", "barredNote"] },
] as const satisfies readonly Step[];

export const STEPS = [...PERSON_STEPS, ...ORGANIZATION_STEPS];

/** The parts under the headings people think in. */
const CHAPTERS = {
  person: [
    { title: "You", steps: ["npi", "you", "place"] },
    { title: "Your work", steps: ["work", "board", "controlled"] },
    { title: "Professional history", steps: ["discipline", "privileges", "felony", "limits", "drugs"] },
  ],
  organization: [
    { title: "The organization", steps: ["number", "organization", "sites"] },
    { title: "Owners and signer", steps: ["owners", "officer"] },
    { title: "Compliance history", steps: ["agencies", "barred"] },
  ],
} as const satisfies Record<Applicant, readonly { title: string; steps: readonly StepId[] }[]>;

export type StepId = (typeof STEPS)[number]["id"];
export const isStep = (id: string): id is StepId => STEPS.some((step) => step.id === id);

type Who = Pick<Answers, "applicant">;
export const stepsFor = ({ applicant }: Who) => (applicant === "organization" ? ORGANIZATION_STEPS : PERSON_STEPS);
export const chaptersFor = ({ applicant }: Who) => CHAPTERS[applicant];

/** The answers that are a list. Something is added to one at a time, and these are the boxes for it. */
export const LISTS = {
  work: { field: "jobs", boxes: ["place", "from", "to"] },
  sites: { field: "sites", boxes: ["siteName", "siteCity"] },
  owners: { field: "owners", boxes: ["ownerName", "ownerShare"] },
} as const;
export type ListStep = keyof typeof LISTS;
export type ListField = (typeof LISTS)[ListStep]["field"];
export type Box = (typeof LISTS)[ListStep]["boxes"][number];
export type Item = Job | Site | Owned;
export const isListStep = (step: string): step is ListStep => Object.hasOwn(LISTS, step);

export interface Problem {
  field: keyof Answers;
  /** Which box it is about, for something that is added to a list. */
  part?: Box;
  text: string;
}

/** Twenty owners of 5% are all there can be. */
export const MOST = 20;
export const OWNER_FROM = 5;
const EARLIEST_JOB = "1950-01";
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
  // A row of stars is no name either. Nothing could be looked up with it, and nobody could sign it.
  if (plain(text) === "") return empty;
  if (/[\p{Cc}\u2028\u2029]/u.test(text)) return "Enter this on one line.";
  if (text.length > LONGEST.line) return `Use at most ${LONGEST.line} characters.`;
  return ssn(text);
}

export function note(text: string, empty: string): string | null {
  if (text.trim().length < 15) return empty;
  if (text.length > LONGEST.note) return `Use at most ${LONGEST.note} characters.`;
  return ssn(text);
}

const ssn = (text: string) => (hasSsn(text) ? "This looks like a Social Security number. We do not need it, so please leave it out." : null);
export const yesNo = (value: string) => (value === "yes" || value === "no" ? null : "Choose yes or no.");
const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** As the rules read a job, and as the reading of a typed application stores it. */
export const jobText = (job: Job) => `${job.from} to ${job.to} at ${job.place.trim()}`;

/** Everything that is wrong with one job, each with the box it is about. */
export function jobProblems(job: Job, today: string): { part: Box; text: string }[] {
  const month = today.slice(0, 7);
  const ended = job.to !== "present";
  const place = line(job.place, "Enter where you worked.");
  const from = !isMonth(job.from)
    ? "Choose the month and enter the year it started."
    : job.from < EARLIEST_JOB
      ? "Check the year it started."
      : job.from > month
        ? "The start date cannot be in the future."
        : null;
  const to = !ended
    ? null
    : !isMonth(job.to)
      ? "Choose the month and enter the year it ended, or check the box that says you still work there."
      : job.to > month
        ? "The end date cannot be in the future. If you still work there, check the box below."
        : isMonth(job.from) && job.to < job.from
          ? "The end date is before the start date."
          : null;
  return wrongIn([["place", place], ["from", from], ["to", to]]);
}

const wrongIn = (boxes: [part: Box, text: string | null][]) => boxes.flatMap(([part, text]) => (text ? [{ part, text }] : []));

const siteProblems = (site: Site) => wrongIn([["siteName", line(site.name, "Enter the name of this location.")], ["siteCity", line(site.city, "Enter the city.")]]);

/** What is wrong with a share, whoever has it and however small it is. */
export const numberProblem = (share: string, empty: string) => (!/^\d{1,3}(\.\d{1,2})?$/.test(share) ? empty : Number(share) > 100 ? "The share cannot be more than 100%." : null);
const shareProblem = (share: string) => numberProblem(share, "Enter the share as a number, such as 35.") ?? (Number(share) < OWNER_FROM ? `Only list owners with ${OWNER_FROM}% or more.` : null);
/** What the owners have together. Someone can own part of it through a company that is on the list too, so it can be more than 100. */
export const sharesOf = (owners: Owned[]) => Math.round(owners.reduce((sum, owner) => sum + Number(owner.share), 0) * 100) / 100;
export const ownerProblems = (owner: Owned) => wrongIn([["ownerName", line(owner.name, "Enter the name of the person or company.")], ["ownerShare", shareProblem(owner.share)]]);

/** Everything that is wrong with one thing before it goes on its list. */
export const itemProblems = (step: ListStep, item: Item, today: string) =>
  step === "work" ? jobProblems(item as Job, today) : step === "sites" ? siteProblems(item as Site) : ownerProblems(item as Owned);

/** One thing on a list in words. Taking it off again goes by these. */
export const itemText = (step: ListStep, item: Item) => (step === "work" ? jobText(item as Job) : step === "sites" ? siteLine(item as Site) : ownerLine(item as Owned));

/** The same answers with another list. */
export const withItems = (answers: Answers, step: ListStep, items: Item[], today: string): Answers =>
  step === "work" ? withJobs(answers, items as Job[], today) : tidy({ ...answers, [LISTS[step].field]: items }, today);

/** The gaps an applicant is asked about. The same rule decides later whether the file has any. */
export function gapsIn(jobs: Job[], today: string): Gap[] {
  const gaps = jobs.length > 0 ? findGaps(jobs.map(jobText), today) : [];
  return gaps === "unreadable" ? [] : gaps;
}

/** "from March 2020 to May 2021, and from ..." */
export const gapText = (gaps: Gap[]) => gaps.map((gap) => `from ${monthName(gap.from)} to ${monthName(gap.to)}`).join(", and ");

/** The same answers with another list of jobs. What someone wrote about a gap is not an answer about a different one. */
export function withJobs(answers: Answers, jobs: Job[], today: string): Answers {
  const next = tidy({ ...answers, jobs }, today);
  return gapText(gapsIn(next.jobs, today)) === gapText(gapsIn(answers.jobs, today)) ? next : { ...next, gapNote: "" };
}

/** "Reyes, Dana" or "Dana Reyes, MD". Nobody could tell later which part is the last name, and Medicare asks for each. */
const TURNED = /,(?!\s*(?:jr|sr|ii|iii|iv)\.?\s*$)|[;\uFF0C\u060C\u3001]/i;
const npiProblem = (npi: string) => (/^\d{10}$/.test(npi) ? null : `An NPI number has 10 digits.${/^\d+$/.test(npi) ? ` This one has ${npi.length}.` : ""}`);

/** What is wrong with a whole list, one thing at a time. */
function listProblem(step: ListStep, a: Answers, today: string, what: string, empty: string): string | null {
  const items: Item[] = a[LISTS[step].field];
  if (items.length === 0) return empty;
  if (items.length > MOST) return `List at most ${MOST}.`;
  const wrong = items.map((item, i) => [i + 1, itemProblems(step, item, today)[0]] as const).find(([, problem]) => problem);
  return wrong ? `${what} ${wrong[0]}: ${wrong[1].text}` : null;
}

function check(field: keyof Answers, a: Answers, today: string): string | null {
  switch (field) {
    case "applicant":
      return null;
    case "npi":
    case "orgNpi":
      return npiProblem(a[field]);
    case "orgName":
      return line(a.orgName, "Enter the legal name as it appears on the license.");
    case "orgType":
      return Object.hasOwn(FACILITY_TYPES, a.orgType) ? null : "Choose the type of organization.";
    case "operatedBy":
      return Object.hasOwn(OPERATED_BY, a.operatedBy) ? null : "Choose who operates the organization.";
    case "sites":
      return listProblem("sites", a, today, "Place", "Add at least one location where members are seen.") ?? twice(a.sites.map(siteLine));
    case "owners":
      if (a.owners.length === 0 && a.noOwners === "yes") return null;
      return listProblem("owners", a, today, "Owner", `Add everyone who owns ${OWNER_FROM}% or more, or check the box that says nobody does.`) ?? twice(a.owners.map((owner) => owner.name));
    case "noOwners":
      return null; // asked together with the list
    case "officer":
      return line(a.officer, "Enter the name of the person who will sign.");
    case "officerTitle":
      return line(a.officerTitle, "Enter their title, such as administrator.");
    case "agencyActionNote":
      return a.agencyAction === "yes" ? note(a.agencyActionNote, "Describe in a sentence what happened, when, and which agency was involved.") : null;
    case "barredNote":
      return a.barred === "yes" ? note(a.barredNote, "Describe in a sentence who it was, what it was for, and when.") : null;
    case "name":
      return line(a.name, "Enter your full legal name.") ?? (TURNED.test(a.name) ? "Enter your first name first, without a comma or titles such as MD." : null);
    case "otherName":
      return a.otherName.trim() ? line(a.otherName, "") : null;
    case "birthDate":
      if (/^\d{4}-\d\d-\d\d$/.test(a.birthDate) && !isDate(a.birthDate)) return "That date does not exist. Check the day and month.";
      if (!isDate(a.birthDate)) return "Enter your date of birth with a four-digit year.";
      return a.birthDate > `${Number(today.slice(0, 4)) - 18}${today.slice(4)}` || a.birthDate < "1900" ? "Check the year." : null;
    case "profession":
      return Object.hasOwn(PROFESSIONS, a.profession) ? null : "Choose your profession.";
    case "specialty":
      return line(a.specialty, "Enter your specialty.");
    case "clinic":
      return line(a.clinic, "Enter the name of the clinic.");
    case "city":
      return line(a.city, "Enter the city.");
    case "jobs":
      return listProblem("work", a, today, "Job", `Add at least one job from the last ${PLAN.workHistoryYears} years.`);
    case "gapNote": {
      if (a.jobs.length === 0 || check("jobs", a, today)) return null; // one thing at a time
      const gaps = gapsIn(a.jobs, today);
      return gaps.length > 0 ? note(a.gapNote, `No job is listed ${gapText(gaps)}. Describe in a sentence what you did during that time.`) : null;
    }
    case "disciplineNote":
      return a.discipline === "yes" ? note(a.disciplineNote, "Describe in a sentence what happened, when, and which board was involved.") : null;
    case "privilegesNote":
      return a.privileges === "yes" ? note(a.privilegesNote, "Describe in a sentence what happened, when, and where.") : null;
    case "felonyNote":
      return a.felony === "yes" ? note(a.felonyNote, "Describe in a sentence what it was for, when, and in which state.") : null;
    case "drugsNote":
      return a.drugs === "yes" ? note(a.drugsNote, "Describe in a sentence what the plan should know.") : null;
    case "limitsNote":
      return a.limits === "yes" ? note(a.limitsNote, "Describe in a sentence what the limit is and what you need to work safely.") : null;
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

/** What someone agrees to when they sign. Changing a word makes a new version. The plan's counsel has the last say on it. */
export interface Statement {
  version: string;
  says: string;
  agrees: string;
}
export const STATEMENT: Statement = {
  version: "2026-12-23",
  says: "I attest that the information in this application is correct and complete to the best of my knowledge. I understand that leaving out information or knowingly giving false information can be a reason to decline it. The plan may contact licensing boards, schools, insurers and other sources to verify this information.",
  agrees: "I agree to sign this form electronically. My typed name is my signature.",
};
/** For someone who signs for an organization. */
export const ORGANIZATION_STATEMENT: Statement = {
  version: "organization-2026-12-23.2",
  says: "I am authorized to sign for this organization. I attest that the information in this application is correct and complete to the best of my knowledge. I understand that leaving out information or knowingly giving false information can be a reason to decline it. The plan may contact licensing agencies, Medicare, accreditors, insurers and other sources to verify this information, and may check everyone I named against the federal exclusion list.",
  agrees: STATEMENT.agrees,
};
export const statementFor = ({ applicant }: Who): Statement => (applicant === "organization" ? ORGANIZATION_STATEMENT : STATEMENT);

/** Without the characters that show nothing. Nobody can check or sign what they cannot see. */
const visible = (text: string) => text.replace(/[\p{Cf}\p{DI}\u2800]/gu, "");
/** The form puts two spaces between a question and its answer. A wide gap in a note could pass for that. */
const spaced = (text: string) => visible(text).replace(/\p{Zs}+/gu, " ").trim();
export const oneLine = (text: string) => spaced(text.replace(/[\p{Cc}\u2028\u2029]+/gu, " "));

/** The first name that is there twice, in any spelling. The rules compare owners in the same way. */
export function twice(names: string[]): string | null {
  const again = names.find((name, i) => names.slice(0, i).some((before) => plain(before) === plain(name)));
  return again ? `${again} is listed twice.` : null;
}
/** What people write names with. A name on the form that has something else in it can be typed exactly as it is. */
const NAME = /^[\p{L}\p{M}\p{Pd} .,'\u2018\u2019()]{1,120}$/u;
/** Doctors write their name with "Dr." in front or a title behind it, and without. All of it is their name. */
export const sameName = (typed: string, name: string) => (typed === name || NAME.test(typed)) && person(typed) !== "" && person(typed) === person(name);

/**
 * The answers as they are stored: without wide gaps or characters nobody can see, and without a note that no question
 * asks for any more. A note left behind by a changed answer would be stored without ever being checked.
 */
export function tidy(answers: Answers, today: string): Answers {
  const tidied = { ...answers, jobs: answers.jobs.map((job) => ({ ...job, place: spaced(job.place) })).sort((a, b) => `${b.to}${b.from}`.localeCompare(`${a.to}${a.from}`)) };
  for (const field of ["npi", "name", "otherName", "specialty", "clinic", "city", "orgNpi", "orgName", "officer", "officerTitle"] as const) tidied[field] = spaced(answers[field]);
  for (const field of ["npi", "orgNpi"] as const) tidied[field] = tidied[field].replace(/[\s-]/g, "");
  tidied.sites = answers.sites.map((site) => ({ name: spaced(site.name), city: spaced(site.city) }));
  tidied.owners = answers.owners.map((owner) => ({ name: spaced(owner.name), share: spaced(owner.share).replace(/\s*%$/, "") }));
  tidied.noOwners = tidied.owners.length === 0 && answers.noOwners === "yes" ? "yes" : "";
  for (const field of ["discipline", "privileges", "felony", "limits", "drugs", "agencyAction", "barred"] as const) {
    tidied[`${field}Note`] = answers[field] === "yes" ? oneLine(answers[`${field}Note`]) : "";
  }
  tidied.gapNote = check("jobs", tidied, today) === null && gapsIn(tidied.jobs, today).length > 0 ? oneLine(answers.gapNote) : "";
  return tidied;
}

/** The answers as the printed form. */
export function formOf(a: Answers, signedOn: string | null): Form {
  const yes: Form["yes"] = {};
  for (const { answer } of QUESTIONS) if (a[answer] === "yes") yes[answer] = answer === "boardCertified" || answer === "controlledDrugs" ? "" : a[`${answer}Note`];
  const said = (value: string) => (value === "yes" ? "Yes" : value === "no" ? "No" : "");
  return {
    name: a.name,
    npi: a.npi,
    about: [
      ...(a.otherName ? [["Other name used", a.otherName] as [string, string]] : []),
      ["Date of birth", a.birthDate],
      ["Profession", (PROFESSIONS as Record<string, string>)[a.profession] ?? ""],
      ["Specialty", a.specialty],
      ["Where you see patients", [a.clinic, a.city && `${a.city}, Oklahoma`].filter(Boolean).join(", ")],
      ["Are you employed there", said(a.employed)],
      ["Is it run by a tribal health program", said(a.tribal)],
    ],
    jobs: a.jobs,
    yes,
    comments: a.gapNote ? `About the time with no job listed: ${a.gapNote}` : undefined,
    statement: `${STATEMENT.says} ${STATEMENT.agrees}`,
    copy: "Filled in on screen. A prototype, not a real plan.",
    signedOn,
  };
}

/** The answer about who operates it, in words that say enough without the other choices next to them. */
export const operatorText = (operatedBy: string) => (isOperator(operatedBy) ? OPERATORS[operatedBy] : operatedBy === "other" ? "Someone other than the Indian Health Service, a tribe or tribal organization, or an urban Indian organization" : "");

export function facilityFormOf(a: Answers, signedOn: string | null): FacilityForm {
  const yes: FacilityForm["yes"] = {};
  for (const { answer } of FACILITY_QUESTIONS) if (a[answer] === "yes") yes[answer] = a[`${answer}Note`];
  return {
    name: a.orgName,
    npi: a.orgNpi,
    type: FACILITY_TYPES[a.orgType] ?? "",
    operatedBy: operatorText(a.operatedBy),
    sites: a.sites,
    owners: a.owners,
    yes,
    officer: [a.officer, a.officerTitle].filter(Boolean).join(", "),
    statement: `${ORGANIZATION_STATEMENT.says} ${ORGANIZATION_STATEMENT.agrees}`,
    copy: "Filled in on screen. A prototype, not a real plan.",
    signedOn,
  };
}

/** The form of whoever applies, in the words that get signed. */
export const printed = (a: Answers, signedOn: string | null): string => (a.applicant === "organization" ? printFacilityForm(facilityFormOf(a, signedOn)) : printForm(formOf(a, signedOn)));

/** Who applies, under which number, and whose name has to be under it. For a clinician all of that is one person. */
export const aboutWhom = (a: Answers) => (a.applicant === "organization" ? { name: a.orgName, npi: a.orgNpi, signer: a.officer } : { name: a.name, npi: a.npi, signer: a.name });

/** Each typed answer, next to the words on the form that show it. The same shape as what AI copies from a paper. */
export function typedReadings(a: Answers, signedOn: string): { field: string; value: string; quote: string }[] {
  if (a.applicant === "organization") {
    const { yes } = facilityFormOf(a, signedOn);
    return [
      { field: "legal_name", value: a.orgName, quote: legalNameLine(a.orgName) },
      { field: "npi", value: a.orgNpi, quote: npiLine(a.orgNpi) },
      { field: "attestation_date", value: signedOn, quote: dateLine(signedOn) },
      ...FACILITY_QUESTIONS.map(({ answer, field }) => ({ field, value: a[answer], quote: facilityAnswerLine(answer, yes) })),
      ...(a.owners.length > 0 ? a.owners.map((owner) => ({ field: "owner", value: ownerLine(owner), quote: ownerLine(owner) })) : [{ field: "owner", value: NOBODY, quote: NOBODY_OWNS }]),
    ];
  }
  const { yes } = formOf(a, signedOn);
  return [
    { field: "full_name", value: a.name, quote: nameLine(a.name) },
    { field: "npi", value: a.npi, quote: npiLine(a.npi) },
    { field: "attestation_date", value: signedOn, quote: dateLine(signedOn) },
    ...QUESTIONS.map(({ answer, field }) => ({ field, value: a[answer], quote: answerLine(answer, yes) })),
    ...a.jobs.map((job) => ({ field: "job", value: jobText(job), quote: jobLine(job) })),
  ];
}

/** Nobody has these numbers: they fail the check digit. Several, so that one account can send more than one. */
export const SAMPLE_DOCTORS = [
  { npi: "1990000300", name: "Robin Ashby" },
  { npi: "1990000318", name: "Casey Merrill" },
  { npi: "1990000326", name: "Jordan Teague" },
  { npi: "1990000334", name: "Avery Colbert" },
  { npi: "1990000342", name: "Quinn Halloran" },
];

/** Someone who does not exist, with a gap in the work history so the plan has something to look at. */
export function sampleAnswers(today: string, doctor = SAMPLE_DOCTORS[0]): Answers {
  const monthsAgo = (months: number) => addMonths(`${today.slice(0, 7)}-01`, -months).slice(0, 7);
  return {
    ...EMPTY,
    ...doctor,
    birthDate: "1986-03-09",
    profession: "MD",
    specialty: "Family medicine",
    clinic: "Cottonwood Family Clinic",
    city: "Muskogee",
    employed: "yes",
    tribal: "no",
    jobs: [
      { from: monthsAgo(20), to: "present", place: "Cottonwood Family Clinic, Muskogee" },
      { from: monthsAgo(86), to: monthsAgo(29), place: "Sandstone Urgent Care, Tulsa" },
    ],
    gapNote: "I took leave to care for a parent.",
    boardCertified: "yes",
    controlledDrugs: "yes",
    discipline: "no",
    privileges: "no",
    felony: "no",
    limits: "no",
    drugs: "no",
  };
}

/** Two that do not exist. The first has something in its record for the plan to look at, and no single owner. */
export const SAMPLE_ORGANIZATIONS: Partial<Answers>[] = [
  {
    orgNpi: "1990000359",
    orgName: "Wren Hollow Community Hospital",
    orgType: "Hospital",
    operatedBy: "other",
    sites: [{ name: "Wren Hollow main hospital", city: "Shawnee" }, { name: "Wren Hollow outpatient surgery", city: "Tecumseh" }],
    noOwners: "yes",
    officer: "Marian Oakes",
    officerTitle: "Chief Executive Officer",
    agencyAction: "yes",
    agencyActionNote: "In March 2024 the State Department of Health fined us $1,500 for late fire drills. We passed the next inspection in June 2024.",
    barred: "no",
  },
  {
    orgNpi: "1990000367",
    orgName: "Ashgrove Home Health",
    orgType: "Home health agency",
    operatedBy: "other",
    sites: [{ name: "Ashgrove Home Health", city: "Ponca City" }],
    owners: [{ name: "Delia Farrow", share: "60" }, { name: "Prairie Lantern Holdings LLC", share: "40" }],
    officer: "Delia Farrow",
    officerTitle: "Administrator",
    agencyAction: "no",
    barred: "no",
  },
];
export const sampleOrganization = (which = SAMPLE_ORGANIZATIONS[0]): Answers => ({ ...EMPTY, ...which, applicant: "organization" });

/** Where to go on, or null when every question that applies has a good answer and the application can be signed. */
export const openStep = (answers: Answers, today: string): StepId | null => stepsFor(answers).find((step) => !isDone(step.id, answers, today))?.id ?? null;
