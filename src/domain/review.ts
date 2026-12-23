// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { EMPTY, PROFESSIONS, STATEMENT, STEPS, facilityFormOf, formOf, note, oneLine, problemsIn, tidy, typedReadings, yesNo, type Answers, type Statement, type StepId } from "./application";
import { addDays, longDate } from "./dates";
import { stateName } from "./describe";
import type { Evaluation } from "./evaluate";
import { NOBODY_OWNS, dateLine, facilityQuestionLines, ownerLine, questionLines } from "./form";
import type { CaseFile, Subject } from "./types";

/**
 * The full review of somebody who is in the network. Federal rules want one at least every three years, with updated
 * information and a new signature (42 CFR 422.204(b)(2)(ii), Medicare Managed Care Manual ch. 6, 60.3). They read what
 * the plan has, say what is out of date and answer the questions again. Training and earlier jobs do not change, so
 * nobody asks for them twice.
 */

/** Days before the last review runs out. A signature counts for 180 days, so an earlier one would have to be given twice. */
export const OPENS = 180;
export const opensOn = (dueOn: string) => addDays(dueOn, -OPENS);

/** Three months are left for the plan's part. When there is not that much time, they still get two weeks. */
export function signBy(today: string, dueOn: string): string {
  const early = addDays(dueOn, -90);
  const soonest = addDays(today, 14);
  return early > soonest ? early : soonest;
}

const FORMS = ["application", "facility_application"];
export const formLine = (state: Evaluation) => state.lines.find((line) => FORMS.includes(line.requirement.id)) ?? null;
/** A review that is open, and that the provider has not signed yet. */
export const waitsForSignature = ({ record, decision }: Pick<CaseFile, "record" | "decision">, state: Evaluation) =>
  record.reason === "recredentialing" && !decision && formLine(state)?.documents.length === 0;

/** What is asked again. The rest they only have to read. */
const AGAIN = {
  practitioner: ["board", "controlled", "discipline", "privileges", "felony", "limits", "drugs"],
  organization: ["officer", "agencies", "barred"],
} as const satisfies Record<Subject["kind"], readonly StepId[]>;
export const askedAgain = (kind: Subject["kind"]) => AGAIN[kind].map((id) => STEPS.find((step) => step.id === id)!);

export type ReviewAnswers = Answers & {
  /** "yes" or "no": is what the plan has still right? */
  stillRight: string;
  changed: string;
};
export const NOTHING_YET: ReviewAnswers = { ...EMPTY, stillRight: "", changed: "" };
/** Every box of the form, for either kind of provider. */
export const BOXES: string[] = ["stillRight", "changed", ...(["practitioner", "organization"] as const).flatMap((kind) => askedAgain(kind).flatMap((step) => [...step.fields]))];

/** What they typed, next to what the plan has. Only the boxes of this form count, whatever else is sent along. */
export function answersOf(subject: Subject, typed: Record<string, string>, today: string): ReviewAnswers {
  const boxes = askedAgain(subject.kind).flatMap((step) => [...step.fields]);
  const known: Partial<Answers> =
    subject.kind === "organization"
      ? { applicant: "organization", orgNpi: subject.npi, orgName: subject.name, orgType: subject.facilityType, owners: subject.owners.map(({ name, share }) => ({ name, share: String(share) })) }
      : { npi: subject.npi, name: subject.name };
  const { stillRight = "", changed = "" } = typed;
  return { ...tidy({ ...EMPTY, ...known, ...Object.fromEntries(boxes.map((box) => [box, typed[box] ?? ""])) }, today), stillRight, changed: stillRight === "no" ? oneLine(changed) : "" };
}

/** Everything that is still missing or wrong. The browser and the server both go by this. */
export function reviewProblems(kind: Subject["kind"], answers: ReviewAnswers, today: string): { field: string; text: string }[] {
  const first = { stillRight: yesNo(answers.stillRight), changed: answers.stillRight === "no" ? note(answers.changed, "Say in a sentence what has changed, and since when.") : null };
  return [...Object.entries(first).flatMap(([field, text]) => (text ? [{ field, text }] : [])), ...askedAgain(kind).flatMap((step) => problemsIn(step.id, answers, today))];
}

/** What the plan has about them. They see these lines on the screen, and the same lines are on what they sign. */
export function profileOf(subject: Subject): [label: string, value: string][] {
  const places = (label: string) => subject.locations.map((l): [string, string] => [label, `${l.name}, ${l.city}, ${stateName(l.state)}`]);
  if (subject.kind === "organization") {
    return [
      ["Legal name of organization", subject.name],
      ["National Provider Identifier", subject.npi],
      ["What it is", subject.facilityType],
      ...places("Where it sees members"),
      ...(subject.owners.length > 0 ? subject.owners.map(({ name, share }): [string, string] => ["Owner", ownerLine({ name, share: String(share) })]) : [["Owners", NOBODY_OWNS] as [string, string]]),
    ];
  }
  return [
    ["Full legal name", subject.name],
    ["National Provider Identifier", subject.npi],
    ...subject.formerNames.map((name): [string, string] => ["Other name used", name]),
    ["Date of birth", longDate(subject.birthDate)],
    ["Profession", PROFESSIONS[subject.profession]],
    ["Specialty", subject.specialty],
    ...places("Where you see patients"),
  ];
}

export const reviewStatement = (organization: boolean): Statement => ({
  version: `${organization ? "organization-" : ""}review-2026-12-23`,
  says: `${organization ? "I may sign for this organization. " : ""}I read what the plan has about ${organization ? "it" : "me"}, and I answered every question again today. Everything here is correct and complete, to the best of my knowledge. I know that leaving something out, or getting it wrong on purpose, can be a reason to end ${organization ? "its" : "my"} place in the network. The plan may ask every source about it again.`,
  agrees: STATEMENT.agrees,
});

const changedLine = (changed: string) => `What has changed: ${changed}`;

/** The review as a printed form, in the words that get signed. */
export function printReview(subject: Subject, a: ReviewAnswers, signedOn: string): string {
  const organization = subject.kind === "organization";
  const { says, agrees } = reviewStatement(organization);
  return [
    "FULL REVIEW OF A PLACE IN THE NETWORK",
    "Filled in on screen. A prototype, not a real plan.",
    "",
    organization ? "SECTION 1. WHAT THE PLAN HAS ABOUT THE ORGANIZATION" : "SECTION 1. WHAT THE PLAN HAS ABOUT YOU",
    ...profileOf(subject).map(([label, value]) => `${label}: ${value}`),
    "",
    "SECTION 2. IS IT STILL RIGHT",
    ...(a.changed ? [changedLine(a.changed)] : ["Yes, all of it."]),
    "",
    "SECTION 3. QUESTIONS",
    ...(organization ? facilityQuestionLines(facilityFormOf(a, null).yes) : questionLines(formOf(a, null).yes)),
    "",
    "SECTION 4. STATEMENT",
    `${says} ${agrees}`,
    organization ? `Authorized officer: ${a.officer}, ${a.officerTitle}` : `Signed: ${subject.name}`,
    dateLine(signedOn),
  ].join("\n");
}

/** Each answer, next to the words on the form that show it. */
export const reviewReadings = (a: ReviewAnswers, signedOn: string) => [
  ...typedReadings(a, signedOn),
  ...(a.changed ? [{ field: "changes", value: a.changed, quote: changedLine(a.changed) }] : []),
];
