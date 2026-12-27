// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import {
  EMPTY,
  MOST,
  OWNER_FROM,
  PROFESSIONS,
  STATEMENT,
  STEPS,
  facilityFormOf,
  formOf,
  note,
  numberProblem,
  oneLine,
  ownerProblems,
  problemsIn,
  tidy,
  typedReadings,
  yesNo,
  type Answers,
  type Statement,
  type StepId,
} from "./application";
import { addDays, longDate } from "./dates";
import type { Evaluation } from "./evaluate/line";
import { FACILITY_QUESTIONS, NOBODY_OWNS, OPERATED, QUESTIONS, dateLine, facilityQuestionLines, ownerLine, questionLines, type Owned } from "./form";
import { stateName } from "./labels";
import { plain } from "./names";
import { OPERATORS } from "./policy";
import type { CaseFile, Location, Organization, Practitioner, Subject } from "./types";

/**
 * The form for a provider the plan already knows, used for recredentialing and for applying again. Federal rules
 * require recredentialing at least every three years, with updated information and a new signature (42 CFR
 * 422.204(b)(2)(ii), Medicare Managed Care Manual ch. 6, 60.3). The provider reviews what the plan has, corrects it and
 * answers the questions again. Training and earlier jobs don't change, so the form doesn't ask for them.
 */

/**
 * Recredentialing opens this many days before it is due. An organization's signature is valid for 180 days and a
 * practitioner's for 120.
 */
export const OPENS = 180;
export const opensOn = (dueOn: string) => addDays(dueOn, -OPENS);

/** The deadline to sign. It leaves the plan 90 days for its own work, but the provider always gets at least 14 days. */
export function signBy(today: string, dueOn: string): string {
  const early = addDays(dueOn, -90);
  const soonest = addDays(today, 14);
  return early > soonest ? early : soonest;
}

const FORMS = ["application", "facility_application"];
export const formLine = (state: Evaluation) => state.lines.find((line) => FORMS.includes(line.requirement.id)) ?? null;
/**
 * The signed form has expired. The provider can sign again and keeps what was entered, because the delay may be the
 * plan's fault.
 */
const hasRunOut = (state: Evaluation) => ["ask_applicant", "with_applicant"].includes(formLine(state)!.state);
/** Recredentialing is open, and the provider hasn't signed yet or has to sign again. */
export const waitsForSignature = ({ record, decision }: Pick<CaseFile, "record" | "decision">, state: Evaluation) =>
  record.reason === "recredentialing" && !decision && (formLine(state)?.documents.length === 0 || (record.dueOn !== undefined && hasRunOut(state)));

/** The questions to answer again. The provider only has to read the rest. */
const AGAIN = {
  practitioner: ["board", "controlled", "discipline", "privileges", "felony", "limits", "drugs"],
  organization: ["officer", "agencies", "barred"],
} as const satisfies Record<Subject["kind"], readonly StepId[]>;
export const askedAgain = (kind: Subject["kind"]) => AGAIN[kind].map((id) => STEPS.find((step) => step.id === id)!);

type Shown = { locations: Pick<Location, "name" | "city" | "state">[] };
/** What the plan knows about a provider before they sign again. All of it is sent to the provider's browser. */
export interface Known {
  subject: (Pick<Practitioner, "kind" | "npi" | "name" | "formerNames" | "birthDate" | "profession" | "specialty"> & Shown) | (Pick<Organization, "kind" | "npi" | "name" | "facilityType" | "operatedBy"> & Shown);
  /**
   * From the last form and the profile. A share of 0 means that the owner has sold it, but nobody has reviewed proof
   * yet.
   */
  owners: Owned[];
  /** Fields answered yes on any form since the last approval. */
  saidYes: string[];
  /** Changes the provider described on forms that didn't lead to an approval. A person still has to handle them. */
  changes: string[];
}

export type ReviewAnswers = Answers & {
  /** "yes" or "no": whether the plan's information is still correct. */
  stillRight: string;
  changed: string;
  /** Changes from an earlier form, see `Known.changes`. */
  changedBefore: string[];
  gone: string[];
  /** Questions that were answered yes before and no today. */
  takenBack: string[];
};

export const shareBox = (i: number) => `owns${i + 1}`;
export const NEW_OWNERS = [1, 2, 3].map((n) => ({ name: `newOwner${n}`, share: `newShare${n}` }));
/** Every input of the form, for both kinds of provider. */
export const BOXES: string[] = [
  "stillRight",
  "changed",
  ...Array.from({ length: 2 * MOST }, (_, i) => shareBox(i)),
  ...NEW_OWNERS.flatMap(({ name, share }) => [name, share]),
  ...(["practitioner", "organization"] as const).flatMap((kind) => askedAgain(kind).flatMap((step) => [...step.fields])),
];

type Typed = Record<string, string | undefined>;
const shareIn = (typed: string | undefined) => oneLine(typed ?? "").replace(/\s*%$/, "");
const asksForOwners = ({ subject }: Known, typed: Typed) => subject.kind === "organization" && typed.stillRight === "no";
const newOnes = (typed: Typed) => NEW_OWNERS.map((box) => ({ box, name: oneLine(typed[box.name] ?? ""), share: shareIn(typed[box.share]) })).filter((one) => one.name || one.share);

function ownersNow(known: Known, typed: Typed): { owners: Owned[]; gone: string[] } {
  const asks = asksForOwners(known, typed);
  const before = known.owners.map(({ name, share }, i) => ({ name, share: asks ? shareIn(typed[shareBox(i)] ?? share) : share }));
  const owns = ({ share }: Owned) => Number(share) >= OWNER_FROM;
  return { owners: [...before.filter(owns), ...(asks ? newOnes(typed).map(({ name, share }) => ({ name, share })) : [])], gone: before.filter((one) => !owns(one)).map((one) => one.name) };
}

const EVERY_QUESTION = [...QUESTIONS, ...FACILITY_QUESTIONS];

/** Combines what the provider typed with what the plan has. Input names that aren't on this form are ignored. */
export function answersOf(known: Known, typed: Typed, today: string): ReviewAnswers {
  const { subject } = known;
  const boxes = askedAgain(subject.kind).flatMap((step) => [...step.fields]);
  const { owners, gone } = ownersNow(known, typed);
  const same: Partial<Answers> =
    subject.kind === "organization"
      ? { applicant: "organization", orgNpi: subject.npi, orgName: subject.name, orgType: subject.facilityType, operatedBy: subject.operatedBy ?? "", owners, noOwners: owners.length === 0 ? "yes" : "" }
      : { npi: subject.npi, name: subject.name };
  const { stillRight = "", changed = "" } = typed;
  const answers = tidy({ ...EMPTY, ...same, ...Object.fromEntries(boxes.map((box) => [box, typed[box] ?? ""])) }, today);
  const takenBack = EVERY_QUESTION.filter(({ answer, field }) => known.saidYes.includes(field) && answers[answer] === "no").map(({ text }) => text);
  return { ...answers, stillRight, changed: stillRight === "no" ? oneLine(changed) : "", changedBefore: known.changes, gone, takenBack };
}

/**
 * Only the answers this form asks for, without what it takes from the profile. A provider who applies again keeps the
 * other answers.
 */
export function askedNow(kind: Subject["kind"], a: ReviewAnswers): Partial<ReviewAnswers> {
  const fields = ["owners", "noOwners", "stillRight", "changed", "changedBefore", "gone", "takenBack", ...askedAgain(kind).flatMap((step) => [...step.fields])];
  return Object.fromEntries(Object.entries(a).filter(([field]) => fields.includes(field)));
}

function ownersWrong(known: Known, typed: Typed): { field: string; text: string }[] {
  if (!asksForOwners(known, typed)) return [];
  const added = newOnes(typed);
  const shares = known.owners.slice(0, 2 * MOST).flatMap((_, i) => {
    const text = numberProblem(shareIn(typed[shareBox(i)]), "Write the share as a number. Use 0 for an owner who has sold their share.");
    return text ? [{ field: shareBox(i), text }] : [];
  });
  const names = added.flatMap(({ box, name, share }, i) => {
    const wrong = ownerProblems({ name, share }).map(({ part, text }) => ({ field: part === "ownerName" ? box.name : box.share, text }));
    const isThere = name && [...known.owners, ...added.slice(0, i)].some((one) => plain(one.name) === plain(name));
    return isThere ? [{ field: box.name, text: `${name} is on the list already.` }] : wrong;
  });
  const { owners } = ownersNow(known, typed);
  const tooMany = owners.length > MOST ? [{ field: (added.at(-1)?.box ?? NEW_OWNERS[0]).name, text: `List at most ${MOST}.` }] : [];
  return [...shares, ...names, ...tooMany];
}

/** Everything that is missing or wrong. The browser and the server both use this function. */
export function reviewProblems(known: Known, typed: Typed, today: string): { field: string; text: string }[] {
  const answers = answersOf(known, typed, today);
  const first = { stillRight: yesNo(answers.stillRight), changed: answers.stillRight === "no" ? note(answers.changed, "Describe in a sentence what has changed and when.") : null };
  return [
    ...Object.entries(first).flatMap(([field, text]) => (text ? [{ field, text }] : [])),
    ...ownersWrong(known, typed),
    ...askedAgain(known.subject.kind).flatMap((step) => problemsIn(step.id, answers, today)),
  ];
}

const WROTE = "What you wrote had changed";

/** What the plan has about the provider. The same lines are shown on the page and printed on the form they sign. */
export function profileOf({ subject, owners, changes }: Known): [label: string, value: string][] {
  const places = (label: string) => subject.locations.map((l): [string, string] => [label, `${l.name}, ${l.city}, ${stateName(l.state)}`]);
  const wrote = changes.map((text): [string, string] => [WROTE, text]);
  if (subject.kind === "organization") {
    return [
      ["Legal name of organization", subject.name],
      ["National Provider Identifier", subject.npi],
      ["Type of organization", subject.facilityType],
      ...(subject.operatedBy ? [[OPERATED, OPERATORS[subject.operatedBy]] as [string, string]] : []),
      ...places("Locations"),
      ...(owners.length > 0 ? owners.map((one): [string, string] => (Number(one.share) > 0 ? ["Owner", ownerLine(one)] : ["No longer an owner", one.name])) : [["Owners", NOBODY_OWNS] as [string, string]]),
      ...wrote,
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
    ...wrote,
  ];
}

/**
 * `onceMore` is for a provider who signs the same review again. The page and the new form both include what was signed
 * before.
 */
export const reviewStatement = (organization: boolean, onceMore: boolean): Statement => ({
  version: `${organization ? "organization-" : ""}review-${onceMore ? "once-more-" : ""}2026-12-23.2`,
  says: `${organization ? "I am authorized to sign for this organization. " : ""}I reviewed the information the plan has about ${organization ? "it" : "me"}${onceMore ? " and what I signed before" : ""}, and I answered every question again today. The information is correct and complete to the best of my knowledge. I understand that leaving out information or knowingly giving false information can be a reason to end ${organization ? "its" : "my"} place in the network. The plan may verify this information with every source again.`,
  agrees: STATEMENT.agrees,
});

/** For a provider who applies again. The earlier form is printed below the new one, so no earlier answer is lost. */
export const againStatement = (organization: boolean): Statement => ({
  version: `${organization ? "organization-" : ""}again-2026-12-23.4`,
  says: `${organization ? "I am authorized to sign for this organization. " : ""}I reviewed the information the plan has about ${organization ? "it" : "me"} and what I signed before, and I answered every question again today. With the changes I entered, the information is correct and complete to the best of my knowledge. I understand that leaving out information or knowingly giving false information can be a reason to decline it. The plan may verify this information with every source again.`,
  agrees: STATEMENT.agrees,
});

const changedLine = (changed: string) => `What has changed: ${changed}`;
const goneLine = (name: string) => `No longer owns ${OWNER_FROM} percent or more: ${name}`;
const takenBackLine = (question: string) => `The answer was yes before: ${question}`;
export const BEFORE = "WHAT YOU SIGNED BEFORE THIS";

/**
 * What is being signed: recredentialing, or an application that is sent again. `before` holds the earlier signed forms,
 * newest first.
 */
export interface Signing {
  again: boolean;
  before: string[];
}

/** The printed form, with the exact words that are signed. */
export function printReview(known: Known, a: ReviewAnswers, signedOn: string, { again, before }: Signing): string {
  const { subject } = known;
  const organization = subject.kind === "organization";
  const { says, agrees } = again ? againStatement(organization) : reviewStatement(organization, before.length > 0);
  const owners = a.owners.length > 0 ? a.owners.map((owner) => `Owner now: ${ownerLine(owner)}`) : [NOBODY_OWNS];
  return [
    again ? "APPLICATION FOR A PLACE IN THE NETWORK, SENT AGAIN" : "RECREDENTIALING FORM",
    "Filled in on screen. A prototype, not a real plan.",
    "",
    organization ? "SECTION 1. OUR INFORMATION ABOUT THE ORGANIZATION" : "SECTION 1. OUR INFORMATION ABOUT YOU",
    ...profileOf(known).map(([label, value]) => `${label}: ${value}`),
    "",
    "SECTION 2. IS THIS INFORMATION STILL CORRECT",
    ...(a.changed ? [changedLine(a.changed)] : ["Yes, everything is correct."]),
    ...(organization ? [...owners, ...a.gone.map(goneLine)] : []),
    "",
    "SECTION 3. QUESTIONS",
    ...(organization ? facilityQuestionLines(facilityFormOf(a, null).yes) : questionLines(formOf(a, null).yes)),
    ...a.takenBack.map(takenBackLine),
    "",
    "SECTION 4. STATEMENT",
    `${says} ${agrees}`,
    organization ? `Authorized officer: ${a.officer}, ${a.officerTitle}` : `Signed: ${subject.name}`,
    dateLine(signedOn),
    ...(before.length === 0 ? [] : ["", BEFORE, "", before.map((form) => form.trim()).join("\n\n")]),
  ].join("\n");
}

/** Each answer with the words on the form that show it. */
export const reviewReadings = (a: ReviewAnswers, signedOn: string) => [
  ...typedReadings(a, signedOn),
  ...a.changedBefore.map((text) => ({ field: "changes", value: text, quote: `${WROTE}: ${text}` })),
  ...(a.changed ? [{ field: "changes", value: a.changed, quote: changedLine(a.changed) }] : []),
  ...a.gone.map((name) => ({ field: "owner_gone", value: name, quote: goneLine(name) })),
  ...a.takenBack.map((question) => ({ field: "taken_back", value: question, quote: takenBackLine(question) })),
];
/** A newer form replaces what older forms said in these fields, even if it leaves them empty. */
export const SAID_ANEW = ["changes", "owner_gone", "taken_back"];
