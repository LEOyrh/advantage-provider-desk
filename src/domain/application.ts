// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths, isDate, monthName } from "./dates";
import { NOBODY } from "./fields";
import { findGaps, type Gap } from "./gaps";
import { normalizePersonName, plain } from "./names";
import {
  FACILITY_QUESTIONS, NOBODY_OWNS, QUESTIONS, answerLine, dateLine, facilityAnswerLine, jobLine, legalNameLine, nameLine, npiLine, ownerLine, printFacilityForm, printForm, siteLine,
  type FacilityForm, type Form, type Job, type Owned, type Site,
} from "./form";
import { npiProblem } from "./npi";
import { FACILITY_TYPES, OPERATED_BY, OPERATORS, PLAN, isOperator } from "./policy";
import { hasSsn } from "./ssn";

/**
 * The application as a list of questions: what is asked, which answers are valid, and what is still missing. The page
 * shows one step at a time. Signing applies the same rules again, so it doesn't rely on what the page checked.
 *
 * A person and an organization answer different questions. Both sets of answers are kept, so an applicant who chose the
 * wrong type can switch without losing anything. Only the answers for the chosen type are checked and sent.
 */

export type YesNo = "yes" | "no";
export type Applicant = "person" | "organization";

export interface Answers {
  applicant: Applicant;
  npi: string;
  name: string;
  /** Another name the applicant has worked under. Licensing boards may still have the old one. */
  otherName: string;
  birthDate: string;
  profession: string;
  specialty: string;
  clinic: string;
  city: string;
  employed: string;
  tribal: string;
  jobs: Job[];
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
  /** "yes" if the applicant confirms that nobody owns enough to be listed. An empty list alone doesn't show that. */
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
 * The application doesn't ask an organization for details that its documents show, such as the license number. Typing
 * them would be extra work and could create differences. The documents are requested after the form is signed.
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

/** Steps whose answer is a list. The applicant adds one entry at a time with these inputs. */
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
  /** The input that the problem is about, for a list entry. */
  part?: Box;
  text: string;
}

/** At 5% each, there can be at most 20 owners. */
export const MOST = 20;
export const OWNER_FROM = 5;
const EARLIEST_JOB = "1950-01";
const LONGEST = { line: 120, note: 1000 };

/**
 * Checks one line of text for the form. Line breaks aren't allowed, because the text after one could look like the next
 * line of the form.
 */
function line(text: string, empty: string): string | null {
  // Text without letters or digits, such as a row of stars, also counts as empty.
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

/** The format in which the rules read a job and in which it is stored. */
export const jobText = (job: Job) => `${job.from} to ${job.to} at ${job.place.trim()}`;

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

/** Checks a share without the 5% minimum. */
export const numberProblem = (share: string, empty: string) => (!/^\d{1,3}(\.\d{1,2})?$/.test(share) ? empty : Number(share) > 100 ? "The share cannot be more than 100%." : null);
const shareProblem = (share: string) => numberProblem(share, "Enter the share as a number, such as 35.") ?? (Number(share) < OWNER_FROM ? `Only list owners with ${OWNER_FROM}% or more.` : null);
/**
 * The total of all shares. It can be more than 100, because a person can own a part through a company that is also
 * listed.
 */
export const sharesOf = (owners: Owned[]) => Math.round(owners.reduce((sum, owner) => sum + Number(owner.share), 0) * 100) / 100;
export const ownerProblems = (owner: Owned) => wrongIn([["ownerName", line(owner.name, "Enter the name of the person or company.")], ["ownerShare", shareProblem(owner.share)]]);

export const itemProblems = (step: ListStep, item: Item, today: string) =>
  step === "work" ? jobProblems(item as Job, today) : step === "sites" ? siteProblems(item as Site) : ownerProblems(item as Owned);

/** A list entry as text. Removing an entry identifies it by this text. */
export const itemText = (step: ListStep, item: Item) => (step === "work" ? jobText(item as Job) : step === "sites" ? siteLine(item as Site) : ownerLine(item as Owned));

export const withItems = (answers: Answers, step: ListStep, items: Item[], today: string): Answers =>
  step === "work" ? withJobs(answers, items as Job[], today) : tidy({ ...answers, [LISTS[step].field]: items }, today);

/** The gaps that the applicant has to explain. The evaluation of the file uses the same rule later. */
export function gapsIn(jobs: Job[], today: string): Gap[] {
  const gaps = jobs.length > 0 ? findGaps(jobs.map(jobText), today) : [];
  return gaps === "unreadable" ? [] : gaps;
}

/** "from March 2020 to May 2021, and from ..." */
export const gapText = (gaps: Gap[]) => gaps.map((gap) => `from ${monthName(gap.from)} to ${monthName(gap.to)}`).join(", and ");

/** Replaces the jobs. The explanation of a gap is removed if the gaps change, because it was about different dates. */
export function withJobs(answers: Answers, jobs: Job[], today: string): Answers {
  const next = tidy({ ...answers, jobs }, today);
  return gapText(gapsIn(next.jobs, today)) === gapText(gapsIn(answers.jobs, today)) ? next : { ...next, gapNote: "" };
}

/**
 * Matches "Reyes, Dana" and "Dana Reyes, MD". With a comma, it isn't clear which part is the last name, and Medicare's
 * directory needs both parts.
 */
const TURNED = /,(?!\s*(?:jr|sr|ii|iii|iv)\.?\s*$)|[;\uFF0C\u060C\u3001]/i;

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
      return null; // checked together with the list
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
      if (a.jobs.length === 0 || check("jobs", a, today)) return null; // the jobs have to be valid first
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

export const problemsIn = (step: StepId, answers: Answers, today: string): Problem[] =>
  STEPS.find((s) => s.id === step)!.fields.flatMap((field) => {
    const text = check(field, answers, today);
    return text ? [{ field, text }] : [];
  });

export const isDone = (step: StepId, answers: Answers, today: string) => problemsIn(step, answers, today).length === 0;

/**
 * The statement the applicant agrees to by signing. Any change to the wording needs a new version. The plan's counsel
 * has the final say on the text.
 */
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
export const ORGANIZATION_STATEMENT: Statement = {
  version: "organization-2026-12-23.2",
  says: "I am authorized to sign for this organization. I attest that the information in this application is correct and complete to the best of my knowledge. I understand that leaving out information or knowingly giving false information can be a reason to decline it. The plan may contact licensing agencies, Medicare, accreditors, insurers and other sources to verify this information, and may check everyone I named against the federal exclusion list.",
  agrees: STATEMENT.agrees,
};
export const statementFor = ({ applicant }: Who): Statement => (applicant === "organization" ? ORGANIZATION_STATEMENT : STATEMENT);

/** Removes invisible characters, because nobody can check or sign what they can't see. */
const visible = (text: string) => text.replace(/[\p{Cf}\p{DI}\u2800]/gu, "");
/**
 * Reduces wide gaps to one space. The form puts two spaces between a question and its answer, so a wide gap in a note
 * could look like an answer.
 */
const spaced = (text: string) => visible(text).replace(/\p{Zs}+/gu, " ").trim();
export const oneLine = (text: string) => spaced(text.replace(/[\p{Cc}\u2028\u2029]+/gu, " "));

/** Finds a name that is listed twice, even with different spelling. The rules compare owners in the same way. */
export function twice(names: string[]): string | null {
  const again = names.find((name, i) => names.slice(0, i).some((before) => plain(before) === plain(name)));
  return again ? `${again} is listed twice.` : null;
}
/** Characters that are common in names. A typed name with any other character has to match the form exactly. */
const NAME = /^[\p{L}\p{M}\p{Pd} .,'\u2018\u2019()]{1,120}$/u;
/** True if the typed signature matches the name on the form. "Dr." and titles such as MD are ignored. */
export const sameName = (typed: string, name: string) => (typed === name || NAME.test(typed)) && normalizePersonName(typed) !== "" && normalizePersonName(typed) === normalizePersonName(name);

/**
 * The answers in the form they are stored: without wide gaps, invisible characters or notes that no longer belong to a
 * question. A note left over from a changed answer would otherwise be stored without being checked.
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

/**
 * The operator as printed on the form. "None of these" is written out, because the form doesn't show the other choices.
 */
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

/** The printed form for a person or an organization, with the exact words that are signed. */
export const printed = (a: Answers, signedOn: string | null): string => (a.applicant === "organization" ? printFacilityForm(facilityFormOf(a, signedOn)) : printForm(formOf(a, signedOn)));

/** The applicant's name and NPI, and the person who has to sign. For a clinician, that is the same person. */
export const aboutWhom = (a: Answers) => (a.applicant === "organization" ? { name: a.orgName, npi: a.orgNpi, signer: a.officer } : { name: a.name, npi: a.npi, signer: a.name });

/** Each typed answer with the words on the form that show it, in the same format as an AI reading. */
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

/**
 * Fictional doctors. Their NPIs fail the check digit, so they can't belong to anyone. There are several, so that one
 * account can send more than one application.
 */
export const SAMPLE_DOCTORS = [
  { npi: "1990000300", name: "Robin Ashby" },
  { npi: "1990000318", name: "Casey Merrill" },
  { npi: "1990000326", name: "Jordan Teague" },
  { npi: "1990000334", name: "Avery Colbert" },
  { npi: "1990000342", name: "Quinn Halloran" },
];

/** A fictional applicant with a gap in the work history, so that the plan has an issue to review. */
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

/** Fictional organizations. The first one has an agency action to review and no owner with 5% or more. */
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

/** The first step that still has a problem, or null when the application can be signed. */
export const openStep = (answers: Answers, today: string): StepId | null => stepsFor(answers).find((step) => !isDone(step.id, answers, today))?.id ?? null;
