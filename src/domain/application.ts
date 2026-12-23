// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths, isDate, monthName } from "./dates";
import { findGaps, type Gap } from "./gaps";
import { QUESTIONS, answerLine, dateLine, jobLine, nameLine, npiLine, type Form, type Job } from "./form";
import { PLAN } from "./policy";
import { hasSsn } from "./ssn";

/**
 * The application as a list of questions: what is asked, what a good answer looks like, and what is still open. The
 * page shows one step at a time, and signing asks the same rules again, so nothing depends on the page having asked.
 */

export type YesNo = "yes" | "no";

export interface Answers {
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
}

export const EMPTY: Answers = {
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
};

export const PROFESSIONS = { MD: "Doctor of medicine (MD)", DO: "Doctor of osteopathic medicine (DO)", NP: "Nurse practitioner (NP)" } as const;

export const STEPS = [
  { id: "npi", title: "Your NPI number", fields: ["npi"] },
  { id: "you", title: "About you", fields: ["name", "otherName", "birthDate", "profession", "specialty"] },
  { id: "place", title: "Where you see patients", fields: ["clinic", "city", "employed", "tribal"] },
  { id: "work", title: "Work history", fields: ["jobs", "gapNote"] },
  { id: "board", title: "Board certification", fields: ["boardCertified"] },
  { id: "controlled", title: "Controlled drugs", fields: ["controlledDrugs"] },
  { id: "discipline", title: "Discipline", fields: ["discipline", "disciplineNote"] },
  { id: "privileges", title: "Hospital privileges", fields: ["privileges", "privilegesNote"] },
  { id: "felony", title: "Felony convictions", fields: ["felony", "felonyNote"] },
  { id: "limits", title: "Doing the work safely", fields: ["limits", "limitsNote"] },
  { id: "drugs", title: "Illegal drugs", fields: ["drugs", "drugsNote"] },
] as const satisfies readonly { id: string; title: string; fields: readonly (keyof Answers)[] }[];

/** The parts under the headings people think in. */
export const CHAPTERS = [
  { title: "You", steps: ["npi", "you", "place"] },
  { title: "Your work", steps: ["work", "board", "controlled"] },
  { title: "Your record", steps: ["discipline", "privileges", "felony", "limits", "drugs"] },
] as const satisfies readonly { title: string; steps: readonly StepId[] }[];

export type StepId = (typeof STEPS)[number]["id"];
export const isStep = (id: string): id is StepId => STEPS.some((step) => step.id === id);

export interface Problem {
  field: keyof Answers;
  /** Which box of a job it is about. */
  part?: JobPart;
  text: string;
}
export type JobPart = keyof Job;

export const MOST_JOBS = 20;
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

const ssn = (text: string) => (hasSsn(text) ? "This looks like a Social Security number. We never need one here, so leave it out." : null);
const yesNo = (value: string) => (value === "yes" || value === "no" ? null : "Choose yes or no.");
const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** As the rules read a job, and as the reading of a typed application stores it. */
export const jobText = (job: Job) => `${job.from} to ${job.to} at ${job.place.trim()}`;

/** Everything that is wrong with one job, each with the box it is about. */
export function jobProblems(job: Job, today: string): { part: JobPart; text: string }[] {
  const month = today.slice(0, 7);
  const ended = job.to !== "present";
  const place = line(job.place, "Write where you worked.");
  const from = !isMonth(job.from)
    ? "Choose the month and write the year it started."
    : job.from < EARLIEST_JOB
      ? "Check the year it started."
      : job.from > month
        ? "It cannot start in the future."
        : null;
  const to = !ended
    ? null
    : !isMonth(job.to)
      ? "Choose the month and write the year it ended, or say you still work there."
      : job.to > month
        ? "It cannot end in the future. If you still work there, say so below."
        : isMonth(job.from) && job.to < job.from
          ? "It ends before it starts."
          : null;
  return ([["place", place], ["from", from], ["to", to]] as const).flatMap(([part, text]) => (text ? [{ part, text }] : []));
}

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

function check(field: keyof Answers, a: Answers, today: string): string | null {
  switch (field) {
    case "npi":
      return /^\d{10}$/.test(a.npi) ? null : `An NPI number has 10 digits.${/^\d+$/.test(a.npi) ? ` This has ${a.npi.length}.` : ""}`;
    case "name":
      return line(a.name, "Write your full legal name.");
    case "otherName":
      return a.otherName.trim() ? line(a.otherName, "") : null;
    case "birthDate":
      if (/^\d{4}-\d\d-\d\d$/.test(a.birthDate) && !isDate(a.birthDate)) return "That month does not have such a day.";
      if (!isDate(a.birthDate)) return "Enter your date of birth, with all four digits of the year.";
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
      const wrong = a.jobs.map((job, i) => [i + 1, jobProblems(job, today)[0]] as const).find(([, problem]) => problem);
      return wrong ? `Job ${wrong[0]}: ${wrong[1].text}` : null;
    }
    case "gapNote": {
      if (a.jobs.length === 0 || check("jobs", a, today)) return null; // one thing at a time
      const gaps = gapsIn(a.jobs, today);
      return gaps.length > 0 ? note(a.gapNote, `Nothing is listed ${gapText(gaps)}. Say in a sentence what you did then.`) : null;
    }
    case "disciplineNote":
      return a.discipline === "yes" ? note(a.disciplineNote, "Say in a sentence what happened, when, and which board it was.") : null;
    case "privilegesNote":
      return a.privileges === "yes" ? note(a.privilegesNote, "Say in a sentence what happened, when, and where.") : null;
    case "felonyNote":
      return a.felony === "yes" ? note(a.felonyNote, "Say in a sentence what it was for, when, and in which state.") : null;
    case "drugsNote":
      return a.drugs === "yes" ? note(a.drugsNote, "Say in a sentence what you want the plan to know.") : null;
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

/** What someone agrees to when they sign. Changing a word makes a new version. The plan's counsel has the last say on it. */
export const STATEMENT = {
  version: "2026-12-22",
  says: "I state that everything in this application is correct and complete, to the best of my knowledge. I know that leaving something out, or getting it wrong on purpose, can be a reason to decline it. The plan may ask licensing boards, schools, insurers and other sources about what I wrote.",
  agrees: "I agree to sign on this screen instead of on paper. My typed name counts as my signature.",
} as const;

/** Without the characters that show nothing. Nobody can check or sign what they cannot see. */
const visible = (text: string) => text.replace(/[\p{Cf}\p{DI}\u2800]/gu, "");
/** The form puts two spaces between a question and its answer. A wide gap in a note could pass for that. */
const spaced = (text: string) => visible(text).replace(/\p{Zs}+/gu, " ").trim();
export const oneLine = (text: string) => spaced(text.replace(/[\p{Cc}\u2028\u2029]+/gu, " "));

const TITLE = "(?:m\\.?d|d\\.?o|c?np|aprn|fnp|dnp|ph\\.?d)\\.?";
const TITLES = new RegExp(`,\\s*${TITLE}(?:[\\s,-]+${TITLE})*$`);
/** A title after a comma, accents, case and punctuation do not make it another name. Anything else does. */
const plainName = (name: string) =>
  visible(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(TITLES, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** What people write names with. A name on the form that has something else in it can be typed exactly as it is. */
const NAME = /^[\p{L}\p{M}\p{Pd} .,'\u2018\u2019()]{1,120}$/u;
export const sameName = (typed: string, name: string) => (typed === name || NAME.test(typed)) && plainName(typed) !== "" && plainName(typed) === plainName(name);

/**
 * The answers as they are stored: without wide gaps or characters nobody can see, and without a note that no question
 * asks for any more. A note left behind by a changed answer would be stored without ever being checked.
 */
export function tidy(answers: Answers, today: string): Answers {
  const tidied = { ...answers, jobs: answers.jobs.map((job) => ({ ...job, place: spaced(job.place) })).sort((a, b) => `${b.to}${b.from}`.localeCompare(`${a.to}${a.from}`)) };
  for (const field of ["npi", "name", "otherName", "specialty", "clinic", "city"] as const) tidied[field] = spaced(answers[field]);
  tidied.npi = tidied.npi.replace(/[\s-]/g, "");
  for (const field of ["discipline", "privileges", "felony", "limits", "drugs"] as const) {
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

/** Each typed answer, next to the words on the form that show it. The same shape as what AI copies from a paper. */
export function typedReadings(a: Answers, signedOn: string): { field: string; value: string; quote: string }[] {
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

/** Where to go on, or null when every question that applies has a good answer and the application can be signed. */
export const openStep = (answers: Answers, today: string): StepId | null => STEPS.find((step) => !isDone(step.id, answers, today))?.id ?? null;
