// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, addMonths, daysBetween, isDate, longDate, monthName } from "./dates";
import { stateName } from "./describe";
import { isList, isNotAsked, label, money, readOwner, usable } from "./fields";
import { questionFor } from "./form";
import { findGaps } from "./gaps";
import { fingerprintOf } from "./hash";
import { person, plain } from "./names";
import { CLOCK, DECLARED, DECLARED_BY_ORGANIZATION, LETTER_FOR_LICENSE, LETTER_FOR_POLICY, MUST_BE_IN_EFFECT, NEEDS_COMMITTEE, OPERATORS, PLAN, REQUIREMENTS, SETTLED_BY, SOURCE_NAMES, isFor, type Requirement } from "./policy";
import type {
  ApplicantRequest,
  CaseDocument,
  CaseFile,
  Decision,
  Elsewhere,
  Escalation,
  FindingKind,
  LineReview,
  Location,
  Outcome,
  Owner,
  Reading,
  Resolution,
  SourceAnswer,
  SourceCheck,
  Staff,
  SourceId,
} from "./types";

/**
 * Reads the evidence on a file and says what is true about it today. No AI, no database, no clock of its own:
 * the same file and the same date always give the same answer.
 */

export interface Finding {
  id: string;
  lineId: string;
  kind: FindingKind;
  title: string;
  detail: string;
  /** The title it is stored under, see `Text`. */
  storedAs: string;
  /** Ways a person may settle it. Empty means only new evidence can fix it. */
  settledBy: Outcome[];
  fingerprint: string;
  /** The same problem on another file of this provider gives the same value, so it can be recognized next month. */
  sameAs: string;
  resolution: Resolution | null;
  /** The form it goes by, if they have signed more than one on this file. */
  form?: string;
}

export type LineState = "ask_applicant" | "with_applicant" | "read" | "check" | "confirm" | "settle" | "with_colleague" | "review" | "done" | "barred";

export interface Line {
  id: string;
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  /** About someone who does not work there any more. */
  gone: boolean;
  /** False if they say that they do without it. Then it is only here because of what a source said about it. */
  needed: boolean;
  documents: CaseDocument[];
  /** A letter takes the place of the state license here, so the state does not have to have a record. */
  byLetter: boolean;
  /** Letters in which the applicant explains something on this line. */
  letters: CaseDocument[];
  readings: Reading[];
  source: SourceId | null;
  /** The answer that counts. */
  check: SourceCheck | null;
  /** The same check by hand, done by someone else. */
  repeat: SourceCheck | null;
  /** Every time this was asked or checked, oldest first. */
  tries: SourceCheck[];
  /** What was wrong on earlier files that ended with a no. Somebody still has to weigh it, and it is no answer for today. */
  earlier: SourceCheck[];
  /** For the exclusion list: the names it had when it was asked for a place where they work, and nobody has ruled out there. */
  atWork: { what: ListEntry; on: string; place: string }[];
  /** Somebody checked by hand and nobody has repeated it yet, so what they wrote down is shown to no one. */
  hidden: boolean;
  /** A question to a colleague that has no answer yet. */
  escalation: Escalation | null;
  findings: Finding[];
  fingerprint: string;
  review: LineReview | null;
  state: LineState;
  /** The day this proof becomes too old to decide on. */
  goodUntil: string | null;
  /** Somebody compared the number here, and it is them. No later answer opens this file again: it is declined, and they apply anew. */
  confirmed: boolean;
  /** Somebody confirmed it on another file. Only what is said and compared after that day counts here. */
  elsewhere: Elsewhere | null;
  /** The answer that counts, and with it every action an earlier answer had and this one does not. */
  said: SourceAnswer | null;
}

export interface Clock {
  label: string;
  dueOn: string;
  daysLeft: number;
}

export type Stage = "with_applicant" | "working" | "ready" | "decided";

export interface Evaluation {
  lines: Line[];
  findings: Finding[];
  stage: Stage;
  barred: string[];
  route: "medical_director" | "committee";
  routeReasons: string[];
  /** The committee has voted to decline this file before. It is not evidence, so it has no part in the route that people sign. */
  voted: boolean;
  /** Open questions to a colleague about an item that is not on the file any more, as when a newer form took it off. */
  leftover: Escalation[];
  clock: Clock | null;
  goodUntil: { on: string; line: string } | null;
  progress: { done: number; total: number };
  /** The last full review has run out, and something they were asked for in time never came. */
  unfinished: boolean;
  decision: Decision | null;
}

/** A medical director cannot undo a vote of the committee alone, also when the decline was sent back, withdrawn or canceled. */
export const needsCommittee = (state: Evaluation) => state.route === "committee" || state.voted;

/** The questions to a colleague that nobody has answered or withdrawn. */
export const openQuestions = (state: Evaluation): Escalation[] => [...state.lines.flatMap((line) => line.escalation ?? []), ...state.leftover];

const same = (a: string, b: string) => plain(a) === plain(b) && plain(a) !== "";
const last = <T>(items: T[]): T | null => items[items.length - 1] ?? null;
/** Only "Active" passes on its own. Any other word needs a person, including one we have never seen. */
const ACTIVE = /^active$/i;
/** Still allowed to work, with strings attached. The committee can weigh these. Anything else rules out approval. */
const LIMITED = /^(on probation|probation|restricted|conditional)$/i;
export const stopsWork = (status: string) => !ACTIVE.test(status) && !LIMITED.test(status);
/** The license ended, and the state did not take it away. */
const RAN_OUT = /^(expired|lapsed|inactive)$/i;
/**
 * Does this status rule out approval? A facility with a letter in place of a license does not need one, so a license that
 * ran out does not count against it. One that the state suspended or revoked does (25 U.S.C. 1647a(b)(1)), and so does any
 * status we do not know.
 */
export const rulesOut = (status: string, byLetter: boolean) => stopsWork(status) && !(byLetter && RAN_OUT.test(status));
/** The source has the record, and something is wrong with it. */
const isWrong = ({ answer }: SourceCheck) => Boolean(answer?.status) && !ACTIVE.test(answer!.status!);

/** `ageless` is for what follows from a file outside of it. Nobody may decide on a proof that is too old, but what it said has not gone away. */
export function evaluate(file: CaseFile, asOf: string, { ageless = false } = {}): Evaluation {
  // A signed file always reads the way it did on the day it was signed.
  const today = file.decision?.decidedOn ?? asOf;
  const lines = targetsFor(file, today).map((target) => evaluateLine(file, target, today, ageless));
  const findings = lines.flatMap((line) => line.findings);

  const barred = lines
    .filter((line) => line.state === "barred")
    .map((line) => {
      const source = SOURCE_NAMES[line.check!.source];
      const notInEffect = line.findings.find((f) => f.kind === "not_in_effect");
      return notInEffect
        ? `${notInEffect.title}, according to the ${source}.`
        : `${line.requirement.per === "owner" || line.requirement.per === "staff" ? line.targetName : file.record.subject.name} is on the ${source}, confirmed by Social Security number.`;
    });
  // Confirmed on another file. It counts at every place where they work, whatever anybody settles on this file.
  const alreadyHere = new Set(lines.filter((line) => line.state === "barred").map((line) => line.target));
  barred.push(...staffOf(file).filter((s) => s.excluded && !hasLeft(s, today) && !alreadyHere.has(s.id)).map((s) => `${s.name} is on the ${SOURCE_NAMES.oig_exclusions}. This was confirmed on another file.`));
  // Who has sold has no line. A provider without one was not asked about yet, and neither was an owner this file does not name.
  const elsewhere = confirmedElsewhere(file).flatMap((one) => {
    const line = lines.find((l) => l.id === one.line);
    const [, owner] = one.line.split(":");
    if (!line && owner && sawSale(file, owner)) return [];
    return [{ ...one, here: line, source: SOURCE_NAMES[listOf(one, file)], name: line?.targetName ?? (owner ? "An owner" : file.record.subject.name) }];
  });
  barred.push(...elsewhere.filter(({ on, here }) => here?.state !== "barred" && !isOver(on, here)).map((one) => `${one.name} is on the ${one.source}. This was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`));

  const routeReasons = [
    ...(file.record.subject.kind === "organization" ? ["The committee decides on every facility."] : []),
    // If a source was only down last month and is clean today, there is nothing for a committee to weigh.
    ...(file.record.reason === "monitoring" && findings.length > 0 ? ["The committee decides on new findings about approved providers."] : []),
    ...elsewhere.map((one) => `A match on the ${one.source} was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`),
    ...findings
      .filter((f) => NEEDS_COMMITTEE[f.kind] || f.resolution?.outcome === "for_committee" || f.resolution?.outcome === "same_person")
      .map((f) => `${f.title}.`),
  ];

  const done = lines.filter((line) => line.state === "done" || line.state === "barred").length;
  const leftover = file.escalations.filter((e) => !e.reply && !lines.some((line) => line.id === e.lineId));
  const asked = leftover.length > 0 || lines.some((line) => line.escalation);
  const stage: Stage = file.decision
    ? "decided"
    : !asked && (barred.length > 0 || done === lines.length)
      ? "ready"
      : asked || lines.some((line) => !["done", "barred", "with_applicant"].includes(line.state))
        ? "working"
        : "with_applicant";

  const aging = lines
    .filter((line) => line.goodUntil)
    .map((line) => ({ on: line.goodUntil!, line: line.requirement.title }))
    .sort((a, b) => a.on.localeCompare(b.on));

  return {
    lines,
    findings,
    stage,
    barred,
    route: routeReasons.length > 0 ? "committee" : "medical_director",
    routeReasons,
    voted: file.proposedDeclines.length > 0,
    leftover,
    clock: file.decision ? null : clockFor(file, lines, today),
    goodUntil: aging[0] ?? null,
    progress: { done, total: lines.length },
    unfinished: stage !== "decided" && stage !== "ready" && isUnfinished(file, lines, today),
    decision: file.decision,
  };
}

interface Target {
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  location: Location | null;
  /** They do not work there any more. */
  gone?: boolean;
  needed?: boolean;
}

/** Other files go on changing after this one is signed, so a signed file goes by what was known that day. */
const subjectOf = (file: CaseFile) => (file.decision ? file.decision.evidence.record : file.record)?.subject;

function staffOf(file: CaseFile): Staff[] {
  const subject = subjectOf(file);
  // Files signed before version 0.14 have no staff.
  return subject?.kind === "organization" ? (subject.staff ?? []) : [];
}

const confirmedHere = (file: CaseFile, lineId: string, since = "") => file.resolutions.some((r) => r.findingId.startsWith(`${lineId}/`) && r.outcome === "same_person" && r.resolvedOn > since);
/** What was confirmed about this line on another file, or on any file if it is over. */
const confirmedBefore = (file: CaseFile, lineId: string): Elsewhere | null =>
  subjectOf(file)?.confirmed?.find((one) => one.line === lineId && (one.over !== null || one.place !== null || !confirmedHere(file, lineId))) ?? null;
/** What was confirmed on other files, and is not over. */
const confirmedElsewhere = (file: CaseFile): Elsewhere[] => (subjectOf(file)?.confirmed ?? []).filter((one) => one.over === null && confirmedBefore(file, one.line) === one);
/**
 * Does it say anything new after that? Whoever confirmed it has answered for every name until then, and so has whoever let
 * them back in. On the day they are back somebody can have heard one after the decision, so that day counts.
 */
const isNewAfter = (one: Elsewhere | null | undefined, on: string) => !one || (one.over === null ? on > one.on : on >= one.over);
/**
 * Does it still count that somebody said "that is someone else"? Not if it was confirmed since then that it is them. After
 * that it counts for good, also when they are back. The file and the monthly check both go by this, or one of them holds a
 * name that the other one never shows to anybody.
 */
export const stillRuledOut = (ruledOn: string, confirmedOn: string | null | undefined) => !confirmedOn || ruledOn > confirmedOn;

/**
 * The names the list had when it was asked for the places where somebody works, newest first, and nobody has answered for.
 * One can be ruled out there or on a file of their own. A file goes on showing the ones that somebody has settled on it.
 */
export function namedAtWork(subject: Subject | undefined, file: CaseFile | null = null): Line["atWork"] {
  if (subject?.kind !== "practitioner") return [];
  const before = file ? confirmedBefore(file, "exclusion") : subject.confirmed?.find((one) => one.line === "exclusion");
  const isSettledHere = (what: ListEntry) => file !== null && file.resolutions.some((r) => r.sameAs === nameId("exclusion", what));
  const said = (subject.namedAtWork ?? []).filter((one) => isNewAfter(before, one.on));
  const ruledOut = new Set(said.flatMap((one) => one.ruledOut.filter((r) => stillRuledOut(r.on, before?.on)).map((r) => r.sameAs)));
  return said
    .flatMap(({ place, on, answer }) => namesIn(answer, subject.name).map((what) => ({ what, on, place })))
    .filter(({ what }) => isSettledHere(what) || ![`staff_exclusion:${subject.npi}`, "exclusion"].some((line) => ruledOut.has(nameId(line, what))))
    .reverse();
}
const whichFile = ({ place }: Elsewhere) => (place === null ? "an earlier file for the same provider" : `the file of ${place}`);
const listOf = ({ line }: Elsewhere, file: CaseFile) => REQUIREMENTS.find((r) => r.id === line.split(":")[0])!.source!(file.record.subject, "OK");

/** Only a look at the list from a later day says that this is over. It has nothing on them, or somebody has compared every name on it since and they are other people. */
function isOver(on: string, line: Line | undefined): boolean {
  if (!line?.check?.answer || line.check.checkedOn <= on) return false;
  const names = line.findings.filter((f) => f.kind === "possible_match");
  return names.length > 0 ? names.every((f) => f.resolution?.outcome === "not_the_same_person") : line.check.answer.found === false;
}

const hasLeft = (person: Staff, today: string) => person.leftOn !== null && person.leftOn <= today;

/** Which requirements apply, once for the subject or once for each location, owner or person on the roster. */
function targetsFor(file: CaseFile, today: string): Target[] {
  const { subject, reason } = file.record;
  // Only a clear "no" on the form takes a requirement away. An answer nobody could read does not.
  const saysNo = (field: string) => onForm(file, field).some((r) => r.value.toLowerCase() === "no");
  const doesWithout = ({ id }: Requirement) => (id === "board_certification" ? saysNo("board_certified") : ["dea", "state_drug_registration"].includes(id) && saysNo("prescribes_controlled"));

  const applies = (requirement: Requirement) => {
    if (!isFor(requirement, subject)) return false;
    if (requirement.only && requirement.only !== reason) return false;
    // A file about something else can still not be approved over a name that nobody has compared.
    if (reason === "monitoring") return file.checks.some((check) => check.requirementId === requirement.id) || (requirement.id === "exclusion" && namedAtWork(subjectOf(file), file).length > 0);
    // Whoever lost a registration can say that they do without it now. What the source said about it stays.
    return !doesWithout(requirement) || file.checks.some((check) => check.requirementId === requirement.id && isWrong(check));
  };
  const inScope = (requirement: Requirement, target: string) =>
    reason !== "monitoring" || file.checks.some((c) => c.requirementId === requirement.id && c.target === target);

  return REQUIREMENTS.filter(applies).flatMap((requirement): Target[] => {
    if (requirement.per === "location") {
      return subject.locations
        .filter((l) => inScope(requirement, l.id))
        .map((location) => ({ requirement, target: location.id, targetName: location.name, location }));
    }
    if (requirement.per === "owner" && subject.kind === "organization") {
      return ownersOf(file)
        .filter((o) => inScope(requirement, o.id))
        .map((owner) => ({ requirement, target: owner.id, targetName: owner.name, location: null }));
    }
    if (requirement.per === "staff" && subject.kind === "organization") {
      // What was asked stays on the file after someone has left.
      const asked = (id: string) => file.checks.some((c) => !c.copyOf && c.requirementId === requirement.id && c.target === id);
      return staffOf(file)
        .filter((s) => asked(s.id) || (reason !== "monitoring" && !s.own && s.leftOn === null))
        .map((s) => {
          const gone = hasLeft(s, today);
          return { requirement, target: s.id, targetName: gone ? `${s.name}, who left on ${longDate(s.leftOn!)}` : s.name, location: null, gone };
        });
    }
    return [{ requirement, target: null, targetName: null, location: null, needed: !doesWithout(requirement) }];
  });
}

const formFor = (file: CaseFile) => REQUIREMENTS.find((r) => r.track === file.record.subject.kind && r.shape === "statement")!;
/** Every form that was signed on this file, oldest first. When the plan is slow, a review is signed more than once. */
export const formsOn = (file: CaseFile): CaseDocument[] => file.documents.filter((doc) => formFor(file).documents.includes(doc.kind)).sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
const newestForm = (file: CaseFile) => formsOn(file).slice(-1);

/** What the signed form says for one field. Nothing counts unless the words are on the page and can be used. */
const onForm = (file: CaseFile, field: string, forms = newestForm(file)): Reading[] =>
  forms.flatMap((doc) => latestReadings(file, doc, formFor(file))).filter((r) => r.field === field && usable(r));

/** Values that most forms do not have. So nobody is asked to read them. */
const alsoSaid = (file: CaseFile, documents: CaseDocument[], field: string) => file.readings.filter((r) => r.field === field && usable(r) && documents.some((doc) => doc.id === r.documentId));

const FACILITY_FORM = REQUIREMENTS.find((r) => r.track === "organization" && r.shape === "statement")!;
/** Whoever the form says does not own a part any more. */
const formerOwners = (file: CaseFile) => alsoSaid(file, newestForm(file), "owner_gone").map((r) => r.value);
const listedOwners = (file: CaseFile) => onForm(file, "owner").flatMap((r) => readOwner(r.value) ?? []);

/**
 * Each sale is a question of its own, so the database can tell whose it was and which form has it. Somebody can sell, buy
 * back and sell again before a review is over, and the proof of the first sale says nothing about the second. See saw_sale in 016.
 */
const saleOf = (file: CaseFile, ownerId: string) => `${FACILITY_FORM.id}/${ownerId}/owner_gone/${newestForm(file)[0]?.id}`;
/** Somebody has seen proof that this owner has sold their part, since the newest form was signed. */
export const sawSale = (file: CaseFile, ownerId: string) => last(file.resolutions.filter((r) => r.findingId === saleOf(file, ownerId)))?.outcome === "explained";

/** The owners in the profile, and anyone else the signed form names, also whoever it says has sold. */
function everyOwner(file: CaseFile): Owner[] {
  const { subject } = file.record;
  if (subject.kind !== "organization") return [];
  const named = [...formerOwners(file).map((name) => ({ name, share: 0 })), ...listedOwners(file)];
  const added = named.filter((o) => !subject.owners.some((known) => same(known.name, o.name))).map((o) => ({ id: plain(o.name).replace(/ /g, "-"), ...o }));
  return [...subject.owners, ...new Map(added.map((o) => [o.id, o])).values()];
}

/** The person or the place that an item is about, also when a newer form or a newer list has taken it off the file. */
export function targetNameOf(file: CaseFile, lineId: string): string | null {
  const target = lineId.slice(lineId.indexOf(":") + 1);
  return [...everyOwner(file), ...staffOf(file), ...file.record.subject.locations].find(({ id }) => id === target)?.name ?? null;
}

/** All of them are checked. Somebody who has sold their part is too, until a person has seen proof of it. */
export function ownersOf(file: CaseFile): Owner[] {
  const former = formerOwners(file);
  return everyOwner(file).filter(({ id, name }) => !(former.some((one) => same(one, name)) && sawSale(file, id)));
}

/** With the share that the signed form gives them. It is 0 for somebody who says that they have sold theirs. */
function sharesOn(file: CaseFile, owners: Owner[]): Owner[] {
  const former = formerOwners(file);
  const listed = listedOwners(file);
  return owners.map((o) => ({ ...o, share: former.some((name) => same(name, o.name)) ? 0 : (listed.find((one) => same(one.name, o.name))?.share ?? o.share) }));
}
/** An approval takes these over into the profile. Whoever has sold without proof stays there with nothing, so the monthly check goes on. */
export const ownership = (file: CaseFile) => sharesOn(file, ownersOf(file));
/** The next form starts from these. Somebody saw proof of a sale on this file only, so the next one has to ask about it again. */
export const ownersSaid = (file: CaseFile) => sharesOn(file, everyOwner(file));

/**
 * What the applicant has answered with yes, of the questions that a committee reads, on any form of this file. A no on the
 * second one does not take back what is on the first. Whoever approved the file has read all of them, and the last one is
 * what they said yes to.
 */
export function saidYes(file: CaseFile): string[] {
  const forms = file.decision?.outcome === "approved" ? newestForm(file) : formsOn(file);
  return Object.keys({ ...DECLARED, ...DECLARED_BY_ORGANIZATION }).filter((field) => onForm(file, field, forms).some((r) => r.value.toLowerCase() === "yes"));
}
/** Everything they wrote about what has changed. A new form has what was on the one before it. */
export const saidChanged = (file: CaseFile): string[] => alsoSaid(file, newestForm(file), "changes").map((r) => r.value);

function evaluateLine(file: CaseFile, { requirement, target, targetName, location, gone = false, needed = true }: Target, today: string, ageless: boolean): Line {
  const id = target ? `${requirement.id}:${target}` : requirement.id;
  const maxAgeDays = ageless ? null : requirement.maxAgeDays;
  const documents = documentsFor(file, requirement, target, location);
  const readings = documents.flatMap((doc) => latestReadings(file, doc, requirement));
  const value = (field: string) => readings.find((r) => r.field === field && usable(r))?.value ?? null;

  const byLetter = documents.at(-1)?.kind === "license_letter" && mayUseLetter(file.record.subject, LETTER_FOR_LICENSE);
  const about = file.checks.filter((c) => c.requirementId === requirement.id && c.target === target);
  const checks = about.filter((c) => !c.copyOf);
  // An earlier file ended with a no. What was wrong then is still something to weigh, and it says nothing about today.
  const earlier = about.filter((c) => c.copyOf);
  const everything = [...earlier, ...checks];
  // Without a document that says the state, whoever was asked the last time is the one to ask. A tribal clinic's doctor can
  // have a license from another state, and what one board said is not for another board to take back.
  const licenseState = value("license_state");
  const source = (licenseState === null && last(checks)?.source) || (requirement.source?.(file.record.subject, licenseState ?? location?.state ?? "OK") ?? null);
  const check = standing(checks, maxAgeDays, today);
  const repeat = check && repeatOf(check, checks, maxAgeDays, today);
  // A decided file was complete under the rules of that day.
  const inDoubt = check?.method === "by_hand" && !file.decision;
  const before = check ? saidBeforeThat(check, everything, requirement) : [];
  const confirmedOnce = confirmedBefore(file, id);
  const elsewhere = confirmedOnce?.over === null ? confirmedOnce : null;
  const who = targetName ?? file.record.subject.name;
  // Someone on a roster who was confirmed once, and for whom that is over.
  const onRoster = requirement.per === "staff" ? staffOf(file).find((s) => s.id === target) : undefined;
  const cleared = onRoster?.clearedOn ?? null;
  const isNew = (on: string) => (cleared !== null ? on > cleared : isNewAfter(confirmedOnce, on));
  const over = cleared ?? confirmedOnce?.over ?? null;
  const isOld = over !== null && check?.answer != null && !isNew(check.checkedOn) && namesIn(check.answer, who).length > 0;
  const heard = check?.answer ? everHeard(check, everything.filter((c) => (c === check && !isOld) || isNew(c.checkedOn)), requirement, who) : null;
  const atWork = requirement.id === "exclusion" ? namedAtWork(subjectOf(file), file) : [];
  for (const { what, on, place } of atWork) if (heard && !heard.names.some((one) => fingerprintOf(one.what) === fingerprintOf(what))) heard.names.push({ what, lastOn: on, place });

  const letters = file.documents.filter((doc) => doc.kind === "explanation" && doc.target === id);

  const needsDocument = needed && requirement.documents.length > 0 && file.record.reason !== "monitoring";
  const evidence = {
    documents: [...documents, ...letters].map((d) => d.id),
    readings: readings.map((r) => [r.id, r.field, r.value]),
    answer: check ? [check.outcome, check.answer] : null,
  };
  const problems: { kind: FindingKind; title: string; detail: string; storedAs: string; stored: string; about: unknown; ownId?: string }[] = [];
  const add: Add = (kind, title, detail, about = stored(detail), ownId) => problems.push({ kind, title: shown(title), detail: shown(detail), storedAs: stored(title), stored: stored(detail), about, ownId });

  if (needsDocument && documents.length === 0) {
    add("missing", `${requirement.title} is missing`, `We do not have this yet. ${requirement.asks}`);
  } else {
    if (needsDocument) checkReadings(requirement, documents, readings, add);
    if (problems.length === 0) {
      checkDocument({ file, requirement, documents, value, readings, location, today }, add);
    }
  }
  const documentIsGood = !problems.some((p) => !SETTLED_BY[p.kind]);
  // The plan pays somebody in the network while their review goes on. What a source says about them counts before their
  // papers are in, and outside of this file it always does.
  const countsAlone = file.record.reason === "recredentialing" || ageless;
  if (source && check && (documentIsGood || countsAlone)) {
    const copy = documentIsGood ? { value, documents } : { value: () => null, documents: [] };
    // Next to a letter it is fine that a license has ended, so "Inactive" from a second person does not confirm "Revoked".
    const isTakenAway = ({ answer }: SourceCheck) => answer?.status !== undefined && rulesOut(answer.status, byLetter);
    const lastSaid = byLetter ? last(everything.slice(0, everything.indexOf(check)).filter((c) => c.answer?.status && !RAN_OUT.test(c.answer.status) && (wrongFrom(c, everything, isTakenAway) !== null || itCounts(c, everything)))) : null;
    checkAnswer({ file, requirement, needed, maxAgeDays, check, before, heard, repeat, inDoubt, targetName, today, byLetter, lastSaid, ...copy }, add);
  }
  const confirmed = confirmedHere(file, id, cleared ?? "");
  if (elsewhere && check?.answer && check.checkedOn <= elsewhere.on && !confirmed) {
    add("out_of_date", `${requirement.title}: confirmed on another file`, `A match on this list was confirmed on ${longDate(elsewhere.on)} on ${whichFile(elsewhere)}. This result is from ${longDate(check.checkedOn)}. A later check with no match is needed.`);
  }

  if (isOld && !confirmed) {
    add("out_of_date", `${requirement.title}: a new check is needed`, `An earlier match on this list ended on ${longDate(over)}. This result is from ${longDate(check!.checkedOn)}, so it does not cover the time after that date. Check the list again.`);
  }

  const toFinding = ({ about, ownId, stored, ...p }: (typeof problems)[number], i: number): Finding => {
    // Two problems of the same kind on one line are settled one by one, so each has its own id.
    const nth = problems.slice(0, i).filter((other) => other.kind === p.kind).length + 1;
    const findingId = ownId ?? (nth === 1 ? `${id}/${p.kind}` : `${id}/${nth}/${p.kind}`);
    // The quote is the question with its yes or no, so it is the same whatever they report. On a form they signed since, it can be something else.
    const form = FROM_THE_FORM.includes(p.kind) ? formsOn(file).slice(1).at(-1)?.id : undefined;
    const fingerprint = fingerprintOf([evidence, p.kind, stored, ...(form ? [form] : [])]);
    const sameAs = fingerprintOf([id, p.kind, about]);
    // A name or an action is the same whatever else changes on the file, so nobody has to say twice what it was.
    const isAbout = (r: Resolution) => (r.sameAs && STAYS.includes(p.kind) ? r.sameAs === sameAs : r.findingId === findingId && r.fingerprint === fingerprint);
    // Somebody has found out since that it is them after all, or it is over and the list has the name again.
    const stillCounts = (r: Resolution) =>
      p.kind !== "possible_match" ||
      (r.outcome === "not_the_same_person" ? stillRuledOut(r.resolvedOn, cleared ? onRoster!.confirmedOn : confirmedOnce?.on) : elsewhere !== null || isNew(r.resolvedOn));
    return {
      ...p,
      id: findingId,
      lineId: id,
      settledBy: SETTLED_BY[p.kind] ?? [],
      fingerprint,
      sameAs,
      resolution: last(file.resolutions.filter((r) => isAbout(r) && stillCounts(r))),
      ...(form && { form }),
    };
  };
  const findings = problems.map(toFinding);

  const fingerprint = fingerprintOf([evidence, check?.id ?? null]);
  const review = last(file.reviews.filter((r) => r.lineId === id && r.fingerprint === fingerprint));
  const line: Line = {
    id,
    requirement,
    target,
    targetName,
    gone,
    needed,
    documents,
    byLetter,
    letters,
    readings,
    source,
    check,
    repeat,
    tries: checks,
    earlier,
    atWork,
    hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null,
    escalation: last(file.escalations.filter((e) => e.lineId === id && !e.reply)),
    findings,
    fingerprint,
    review,
    state: "done",
    goodUntil: goodUntil(requirement, check, value("attestation_date"), today),
    confirmed,
    elsewhere,
    said: check?.answer && heard ? { ...check.answer, ...(check.answer.actions && { actions: heard.actions.map((one) => one.what) }) } : null,
  };
  line.state = stateOf(line, openRequest(file, requirement.id, target));
  if (line.state !== "done") line.goodUntil = null;
  return line;
}

const inTime = (check: SourceCheck, maxAgeDays: number | null, on: string) => maxAgeDays === null || daysBetween(check.checkedOn, on) <= maxAgeDays;
const itAnswered = (check: SourceCheck) => check.method === "automatic" && check.outcome === "answered";
/** What the source said itself, the last time it said anything. */
const lastAnswered = (checks: SourceCheck[]) => last(checks.filter(itAnswered));

const byOthers = (check: SourceCheck, checks: SourceCheck[]) => checks.filter((other) => other.method === "by_hand" && other.checkedBy !== check.checkedBy && other.answer !== null);

/**
 * The first day a look counts. What the source says itself counts at once. What one person wrote down by hand counts from
 * the day somebody else has written down the same. Null if it does not count. Once the source has answered again, or one of
 * the two has seen something else, what they wrote down before confirms nothing any more.
 */
export function countsFrom(check: SourceCheck, checks: SourceCheck[], agrees = (other: SourceCheck) => differAbout(check.answer!, other.answer!).length === 0): string | null {
  if (check.answer === null) return null;
  if (check.method === "automatic") return check.checkedOn;
  const at = checks.indexOf(check);
  const since = checks.slice(0, at).findLastIndex(itAnswered) + 1;
  const until = checks.findIndex((c, i) => i > at && (itAnswered(c) || (c.method === "by_hand" && c.checkedBy === check.checkedBy)));
  const before = last(byOthers(check, checks.slice(since, at)));
  if (before && agrees(before)) return check.checkedOn;
  return byOthers(check, checks.slice(at + 1, until < 0 ? undefined : until)).find(agrees)?.checkedOn ?? null;
}
export const itCounts = (check: SourceCheck, checks: SourceCheck[]) => countsFrom(check, checks) !== null;

/**
 * The day from which something is wrong according to the source, or to two people. Two people agree on that even if they
 * wrote down another end date. As with everything else by hand, what somebody wrote before the source answered again, or
 * before they looked once more, confirms nothing.
 */
export const wrongFrom = (check: SourceCheck, checks: SourceCheck[], wrong: (one: SourceCheck) => boolean): string | null =>
  check.answer !== null && wrong(check) ? countsFrom(check, checks, wrong) : null;

/**
 * Everything that was wrong before this, and the last time of each. A license that is active again was still suspended, and
 * somebody has to weigh that. It does not matter how often it was fine since, who looked, or what else was wrong later.
 */
function saidBeforeThat(check: SourceCheck, checks: SourceCheck[], { shape }: Requirement): SourceCheck[] {
  // An accreditation can lapse, and a survey stands in for it. The Data Bank says for itself what it still has.
  if (!["credential", "identity", "discipline"].includes(shape)) return [];
  const before = checks.slice(0, checks.indexOf(check)).filter((c) => wrongFrom(c, checks, isWrong) !== null);
  return [...new Map(before.map((c) => [plain(c.answer!.status!), c])).values()];
}

/** What a board says next to what the form says. These lines have no paper of their own, but they do go by the form. */
const FROM_THE_FORM: FindingKind[] = ["disclosed", "not_disclosed"];

/** What only a person can answer. It stays on the file until somebody has, whatever a later answer says or leaves out. */
const STAYS: FindingKind[] = ["possible_match", "board_action", "claims_history", "changed", "taken_back", "owner_gone"];

export type ListEntry = NonNullable<SourceAnswer["matches"]>[number];
type Action = NonNullable<SourceAnswer["actions"]>[number];
/** One thing a source said. `lastOn` is the day of the last answer that had it, if the one that counts does not. */
interface Heard<T> {
  what: T;
  lastOn: string | null;
  /** The place it was asked for, if that was not for this file. */
  place?: string;
}

/** Everybody on a list with this name. If it only says that there is somebody, that is one without a name of their own. */
export const namesIn = ({ found, matches }: SourceAnswer, who: string): ListEntry[] => (matches?.length ? matches : found ? [{ name: who, text: "" }] : []);
/** The same name on the same line is always this, see `Finding.sameAs`. */
export const nameId = (lineId: string, entry: ListEntry) => fingerprintOf([lineId, "possible_match", entry]);

/** Every name and every action that this answer has or an earlier one had. */
function everHeard(check: SourceCheck, checks: SourceCheck[], { shape }: Requirement, who: string) {
  const all = <T>(read: (answer: SourceAnswer) => T[]): Heard<T>[] => {
    const found = new Map<string, Heard<T>>();
    for (const c of checks.slice(0, checks.indexOf(check) + 1).reverse())
      for (const what of c.answer ? read(c.answer) : []) {
        const id = fingerprintOf(what);
        if (!found.has(id)) found.set(id, { what, lastOn: c === check ? null : c.checkedOn });
      }
    return [...found.values()];
  };
  return { names: all((answer) => (shape === "list" ? namesIn(answer, who) : [])), actions: all((answer): Action[] => answer.actions ?? []) };
}

const sinceItAnswered = (checks: SourceCheck[]) => checks.slice(checks.map(itAnswered).lastIndexOf(true) + 1);

/**
 * What a source says itself beats what people wrote down before it. A source that does not answer the next time takes
 * nothing back: not what it said before, until that is too old, and not what people have checked by hand since.
 */
function standing(checks: SourceCheck[], maxAgeDays: number | null, today: string): SourceCheck | null {
  const said = lastAnswered(checks);
  return last(sinceItAnswered(checks).filter((c) => c.method === "by_hand")) ?? (said && inTime(said, maxAgeDays, today) ? said : last(checks));
}

const repeatOf = (check: SourceCheck, checks: SourceCheck[], maxAgeDays: number | null, today: string) =>
  check.method === "automatic" ? null : last(sinceItAnswered(checks).filter((c) => c.method === "by_hand" && c.checkedBy !== check.checkedBy && inTime(c, maxAgeDays, today)));

/** What two people wrote down differently after looking at the same record. */
export const differAbout = (one: SourceAnswer, other: SourceAnswer) =>
  (["name", "number", "status", "expires"] as const).filter((what) => (what === "name" ? person : plain)(one[what] ?? "") !== (what === "name" ? person : plain)(other[what] ?? "")).map((what) => (what === "expires" ? "end date" : what));

/**
 * Which problem this is, for a request that has to find it again months later. The number in an id says where a problem
 * stands, and that changes when another one comes or goes. What only new evidence can fix is there once on a line, so there
 * the id is right. The rest goes by its title: a name that differs, cover that is too low or a gap is the same question
 * whatever name, amount or month comes next. A yes about discipline on a newer form can be about something else.
 */
export const problemOf = (f: Finding) => (f.settledBy.length > 0 ? `${f.lineId}/${f.kind}/${SEVERAL.includes(f.kind) ? f.sameAs : f.storedAs}${f.form ? `/${f.form}` : ""}` : f.id);
/** More than one of these can have the same title, and each is a question of its own. */
const SEVERAL: FindingKind[] = ["changed", "taken_back", "owner_gone"];
export const isAbout = (request: ApplicantRequest, finding: Finding) => !request.about || request.about.includes(problemOf(finding));
/** Were they asked for all of this, or did some of it go wrong after that? */
export const wasAskedFor = (request: ApplicantRequest | null, findings: Finding[]) => request !== null && findings.every((f) => isAbout(request, f));

export const hasKind = (problem: string, kind: FindingKind) => problem.split("/").includes(kind);

/**
 * Is anything open that this request was about? A problem can be there without showing: while an answer is too old, nobody
 * says whose name is in it. So one that does not show is open for as long as something may hide it. Nothing hides a paper
 * that nobody can read.
 */
function stillOpen(request: ApplicantRequest, { findings }: Pick<Line, "findings">): boolean {
  const open = findings.filter((f) => !f.resolution);
  if (!request.about) return open.length > 0;
  return request.about.some((problem) => {
    const shown = findings.filter((f) => problemOf(f) === problem);
    if (shown.length > 0) return shown.some((f) => !f.resolution);
    return !hasKind(problem, "unreadable") && open.some((f) => f.settledBy.length === 0);
  });
}

/** The request on a line that still waits for an answer. There is none once what it was about is settled, as after a source has said that all is fine. */
export function awaitedOn(file: CaseFile, line: Pick<Line, "requirement" | "target" | "findings">): ApplicantRequest | null {
  const request = openRequest(file, line.requirement.id, line.target);
  return request && stillOpen(request, line) ? request : null;
}

/** What the applicant still has to send, of everything they were asked for. */
export const awaited = (file: CaseFile, { lines }: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const waiting = lines.map((line) => awaitedOn(file, line)?.id);
  return file.requests.filter((r) => waiting.includes(r.id));
};

/** The requests that are over now, and that nobody has written an end to yet. */
export const overNow = (file: CaseFile, state: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const still = awaited(file, state);
  return file.requests.filter((r) => !r.endedOn && unanswered(file, r.requirementId, r.target).includes(r) && !still.includes(r));
};

/** A request the applicant has not answered yet, and that was not over at any time since. */
export const openRequest = (file: CaseFile, requirementId: string, target: string | null) => last(unanswered(file, requirementId, target).filter((r) => !r.endedOn));

const unanswered = (file: CaseFile, requirementId: string, target: string | null) =>
  file.requests.filter((r) => r.requirementId === requirementId && r.target === target && !file.documents.some((d) => d.requestId === r.id));

/** What a paper that comes in now is an answer to. Somebody can still have the page open when a colleague settles the question without them. */
export const requestFor = (file: CaseFile, requirementId: string, target: string | null) => openRequest(file, requirementId, target) ?? last(unanswered(file, requirementId, target));

/** What nobody but the applicant can send. */
export const onlyTheirs = ({ findings, source }: Pick<Line, "findings" | "source">) =>
  findings.filter((f) => !f.resolution && (f.kind === "missing" || (!source && (f.kind === "expired" || f.kind === "out_of_date"))));

function stateOf(line: Line, request: ApplicantRequest | null): LineState {
  const own = stateWithoutColleague(line, request);
  // Whoever asked a colleague wants to hear the answer before signing. Work that is still missing can go on.
  return line.escalation && ["settle", "review", "done"].includes(own) ? "with_colleague" : own;
}

function stateWithoutColleague(line: Line, request: ApplicantRequest | null): LineState {
  const open = line.findings.filter((f) => !f.resolution);
  // An excluded person rules out the place they work at for as long as they work there.
  if (!line.gone && line.confirmed) return "barred";
  // A license that is not in effect rules out approval once a person has looked at it, whoever is deciding. If the
  // record may belong to someone else, that has to be answered first.
  if (line.findings.some((f) => f.kind === "not_in_effect" && f.resolution) && !open.some((f) => f.kind === "mismatch")) return "barred";
  // Something a source says about somebody in the network does not wait for their papers.
  if (line.check && open.some((f) => f.kind === "unreadable" || f.kind === "missing") && open.some((f) => f.settledBy.length > 0)) return "settle";
  const unreadable = open.filter((f) => f.kind === "unreadable");
  if (unreadable.length > 0) return wasAskedFor(request, unreadable) ? "with_applicant" : "read";
  // Whoever was asked about something else on this line has not been asked for it.
  const theirs = onlyTheirs(line);
  if (theirs.length > 0) return wasAskedFor(request, theirs) ? "with_applicant" : "ask_applicant";
  if (line.source && !line.check) return "check";
  if (open.some((f) => f.kind === "second_look" || f.kind === "hands_differ")) return "confirm";
  if (open.some((f) => ["source_down", "out_of_date", "not_found", "unclear", "expired"].includes(f.kind))) return "check";
  if (open.length > 0) return "settle";
  // By now every problem is settled. Settling one means the person had the evidence in front of them, so it counts as
  // reviewing the line.
  return line.review || line.findings.length > 0 ? "done" : "review";
}

/** The documents that speak to this line. One about this exact location beats a general one. */
function documentsFor(file: CaseFile, requirement: Requirement, target: string | null, location: Location | null) {
  const candidates = file.documents.filter(
    (doc) => requirement.documents.includes(doc.kind) && (doc.target === null || doc.target === target),
  );
  const byDay = [...candidates].sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  // A certificate and a survey stand side by side. A newer copy replaces only its own kind.
  if (requirement.shape === "accreditation") return requirement.documents.flatMap((kind) => byDay.filter((doc) => doc.kind === kind).slice(-1));
  const stateOf = (doc: CaseDocument) => last(file.readings.filter((r) => r.documentId === doc.id && r.field === "license_state"))?.value;
  // Nobody knows yet which state a new copy is for. Until somebody has read it, it can be this one.
  const rank = (doc: CaseDocument) =>
    (location && requirement.id === "license" && (stateOf(doc) ?? location.state) === location.state ? 4 : 0) + (doc.target !== null ? 2 : 0);
  return byDay.sort((a, b) => rank(a) - rank(b)).slice(-1);
}

/** A correction is a new row, so the last reading of a field wins. Jobs and owners repeat, so all of them count. */
function latestReadings(file: CaseFile, doc: CaseDocument, requirement: Requirement): Reading[] {
  const wanted = file.readings.filter((r) => r.documentId === doc.id && wantedFields(requirement, doc).includes(r.field));
  const repeated = wanted.filter((r) => isList(r.field));
  const single = new Map(wanted.filter((r) => !repeated.includes(r)).map((r) => [r.field, r]));
  return [...single.values(), ...repeated];
}

export function wantedFields(requirement: Requirement, doc: Pick<CaseDocument, "kind">): string[] {
  if (doc.kind === "survey_report") return ["survey_date", "survey_result"];
  if (doc.kind === "federal_tort_letter") return ["covered_employer", "coverage_basis"];
  if (doc.kind === "license_letter") return ["facility_name", "operator", "meets_standards"];
  return requirement.fields;
}

/**
 * What people settled, and what they asked an applicant, is stored under the words a problem had that day. So when it gets
 * better words, the ones it is stored under stay here in `was`. Without them, a new version would forget both.
 */
type Text = string | { now: string; was: string };
const shown = (text: Text) => (typeof text === "string" ? text : text.now);
const stored = (text: Text) => (typeof text === "string" ? text : text.was);

/** `about` is what the problem is about, when that is more than its text says. `ownId` is for one that has to be found by its id. */
type Add = (kind: FindingKind, title: Text, detail: Text, about?: unknown, ownId?: string) => void;
type Value = (field: string) => string | null;

const LIMITS = /n't\b|\b(not|no|never|none|cannot|fails?|failed|except(ion|ions|ing)?|excluding|other than|apart from|aside from|besides|but|unless|until|once|if|pending|some|most|nearly|almost|doubt|doubtful)\b/i;
/**
 * Does the letter say that the facility meets all of the state's standards? A sentence with "not", "except" and the like can
 * mean something else, so it does not count as a yes. Then the facility sends a clearer letter, or its license. The names in
 * it are left out, because a hospital can be called "Not-for-Profit".
 */
const saysItMeetsAll = (sentence: string, names: string[]) => {
  const says = names.reduce((text, name) => text.replaceAll(name, ""), sentence).replaceAll("’", "'");
  return /\bmeets\b.*\b(all\b.*\bstandards|every\b.*\bstandard)\b/i.test(says) && !LIMITS.test(says);
};

/** What a person still has to read in this document. */
export const unread = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) =>
  wantedFields(line.requirement, doc).filter((field) => {
    const found = line.readings.filter((r) => r.documentId === doc.id && r.field === field);
    return found.length === 0 || !found.every(usable);
  });

/** The questions that are not in this document. Nobody can read an answer to them, so the applicant has to send a complete form. */
export const notAsked = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) => unread(line, doc).filter((field) => isNotAsked(field, doc.body));

/** What a person can enter after looking at the document. A list has to be sent again. */
export const readable = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) => unread(line, doc).filter((field) => !isList(field) && !isNotAsked(field, doc.body));

/** The line cannot go on until every value is read, so the first problem is enough here. The screen lists them all. */
function checkReadings(requirement: Requirement, documents: CaseDocument[], readings: Reading[], add: Add) {
  for (const doc of documents) {
    const [field] = unread({ requirement, readings }, doc);
    if (!field) continue;
    const bad = readings.find((r) => r.documentId === doc.id && r.field === field && !usable(r));
    const [title, detail] =
      !bad ? ["could not be read", `The ${label(field)} was not found in "${doc.title}". A person needs to read it.`]
      : !bad.grounded ? ["AI reading not confirmed", `The text the AI quoted from "${doc.title}" does not contain the ${label(field)}. A person needs to read it.`]
      : ["value is not valid", `The ${label(field)} was read as "${bad.value}" from the text "${bad.quote}", which is not a valid value. A person needs to read it.`];
    const questions = isNotAsked(field, doc.body) ? notAsked({ requirement, readings }, doc).map((one) => `"${questionFor(one)}"`) : [];
    const [nowTitle, nowDetail] =
      questions.length > 1 ? [`${questions.length} questions are missing`, `The form they sent does not contain ${questions.length} of our questions, so there are no answers to read. Ask the applicant for a complete form. The missing questions are: ${questions.join(" and ")}`]
      : questions.length === 1 ? ["a question is missing", `The form they sent does not contain one of our questions, so there is no answer to read. Ask the applicant for a complete form. The missing question is: ${questions[0]}`]
      : !bad ? [`${label(field)} not found`, `No ${label(field)} has been read from "${doc.title}". Look for it in the document. If it is missing or you cannot read it, ask the applicant for a clear copy.`]
      : [title, detail];
    add("unreadable", { now: `${requirement.title}: ${nowTitle}`, was: `${requirement.title}: ${title}` }, { now: nowDetail, was: detail });
    return;
  }
}

/** Is the facility operated by somebody for whom the law lets a letter take the place of the usual document? */
const mayUseLetter = (subject: Subject, operators: ReadonlySet<string>) => subject.kind === "organization" && operators.has(subject.operatedBy ?? "");

interface DocumentContext {
  file: CaseFile;
  requirement: Requirement;
  documents: CaseDocument[];
  value: Value;
  readings: Reading[];
  location: Location | null;
  today: string;
}

function checkDocument({ file, requirement, documents, value, readings, location, today }: DocumentContext, add: Add) {
  switch (requirement.shape) {
    case "statement": {
      const { subject } = file.record;
      const signed = value("attestation_date")!;
      if (signed > today) {
        add("missing", `${requirement.title}: the signature date is in the future`, `It is dated ${longDate(signed)}. Request a newly signed form with the correct date.`);
      } else if (daysBetween(signed, today) > requirement.maxAgeDays!) {
        add("out_of_date", `${requirement.title} needs a new signature`, `Signed ${longDate(signed)}, more than ${requirement.maxAgeDays} days ago.`);
      }
      checkName(value(subject.kind === "practitioner" ? "full_name" : "legal_name")!, subject, "application", add);
      for (const [field, what] of Object.entries({ ...DECLARED, ...DECLARED_BY_ORGANIZATION })) {
        const said = readings.find((r) => r.field === field && r.value.toLowerCase() === "yes");
        const was = field === "work_limits" ? "a limit on doing the work" : what;
        if (said) add("declared", { now: `The applicant reports ${what}`, was: `The applicant reports ${was}` }, { now: `The application says: "${said.quote}" The applicant's explanation is on the form.`, was: `The application says: "${said.quote}" What they wrote about it is on the form.` });
      }
      // Most forms have nothing here, so it is not one of the values that have to be read.
      for (const { value: changes } of alsoSaid(file, documents, "changes")) add("changed", "The provider reported a change", `The provider wrote: "${changes}" Record how this was handled.`, changes);
      for (const { value: question } of alsoSaid(file, documents, "taken_back")) {
        // With the yes it would be for the committee, so nobody can settle it alone because it is a no today.
        add("taken_back", "An answer changed from yes to no", `The answer was yes on an earlier signed form and is no on this one: "${question}" The committee reviews both.`, question);
      }
      if (subject.kind === "organization") {
        const former = formerOwners(file);
        for (const name of former) {
          const { id } = everyOwner(file).find((o) => same(o.name, name))!;
          add("owner_gone", `${name} is no longer an owner`, `The form says that ${name} no longer owns 5% or more. Review proof of the sale, such as the signed agreement. Until then we keep checking them as an owner.`, saleOf(file, id), saleOf(file, id));
        }
        const named = readings.filter((r) => r.field === "owner");
        const listed = listedOwners(file);
        const differences: Text[] = [
          ...(listed.length > 0 && listed.length < named.length ? [{ now: "The form lists owners but also says that nobody owns 5% or more.", was: "The form names owners, and also says that nobody owns 5% or more." }] : []),
          ...listed.filter((o) => !subject.owners.some((known) => same(known.name, o.name))).map((o) => ({ now: `${o.name} is on the form with ${o.share}% but is not in the profile.`, was: `${o.name} is on the form with ${o.share}%, and not in the profile.` })),
          ...subject.owners.flatMap((known): Text[] => {
            const form = listed.find((o) => same(o.name, known.name));
            if (former.some((name) => same(name, known.name))) return [];
            if (!form) return [{ now: `${known.name} is in the profile but is not on the form.`, was: `${known.name} is in the profile and not on the form.` }];
            return form.share === known.share ? [] : [`${known.name} has ${form.share}% on the form and ${known.share}% in the profile.`];
          }),
        ];
        if (differences.length > 0) add("mismatch", "Owners differ", { now: `${differences.map(shown).join(" ")} We check everyone on both lists against the exclusion list.`, was: `${differences.map(stored).join(" ")} Everyone on either list is checked against the exclusion list.` });
      }
      return;
    }
    case "work_history": {
      const gaps = findGaps(readings.filter((r) => r.field === "job").map((r) => r.value), file.record.receivedOn);
      if (gaps === "unreadable") add("unreadable", "Work history: missing dates", "One of the jobs has no clear start or end month. A person needs to read it.");
      else for (const gap of gaps) add("gap", "Gap in work history", { now: `No job is listed from ${monthName(gap.from)} to ${monthName(gap.to)}, which is ${gap.months} months.`, was: `Nothing listed from ${monthName(gap.from)} to ${monthName(gap.to)}, ${gap.months} months.` });
      return;
    }
    case "cover": {
      if (documents[0]?.kind === "federal_tort_letter") {
        const employer = value("covered_employer")!;
        const { subject } = file.record;
        if (subject.kind === "organization") {
          if (!mayUseLetter(subject, LETTER_FOR_POLICY)) {
            const why =
              subject.operatedBy === "urban"
                ? "The law that covers tribes and tribal organizations does not name urban Indian organizations. They can be covered under a different law, but the app has no rule for that yet."
                : `Nothing on file says that ${subject.name} is operated by the Indian Health Service, a tribe or a tribal organization.`;
            add("missing", `No liability policy for ${subject.name}`, `The organization sent a letter about federal tort coverage, but it cannot replace the policy here. ${why} Request the liability policy.`);
            return;
          }
          if (!same(employer, subject.name)) add("mismatch", "The letter is about another organization", `It covers work at ${employer}. This file is for ${subject.name}.`);
          add("tort_cover", { now: "Federal tort coverage instead of a policy", was: "Federal tort cover instead of a policy" }, `Decide whether the plan accepts this letter instead of a liability policy. The letter says that the Federal Tort Claims Act covers the care at ${subject.name}. For a tribe or tribal organization, the Act covers only work under its federal contract. Operator on the application: ${OPERATORS[subject.operatedBy!]}.`);
          return;
        }
        if (location && !same(employer, location.name)) {
          add("mismatch", "The letter is from another employer", { now: `It covers work at ${employer}. This item is for ${location.name}.`, was: `It covers work at ${employer}. This line is about ${location.name}.` });
        }
        const who = location?.name ?? "This employer";
        add(
          "tort_cover",
          { now: "Federal tort coverage instead of a policy", was: "Federal tort cover instead of a policy" },
          {
            now: `${who} relies on the Federal Tort Claims Act, which covers employees for work under the program's federal contract. The plan has to accept it in place of a policy.`,
            was: `${who} relies on the Federal Tort Claims Act. It covers employees for work inside the program's federal contract. The plan has to accept it in place of a policy.`,
          },
        );
        return;
      }
      const expires = value("policy_expires")!;
      if (expires < today) add("expired", `${requirement.title} has ended`, `The document shows an end date of ${longDate(expires)}.`);
      if (money(value("per_claim")!) < PLAN.minimumCover.perClaim || money(value("aggregate")!) < PLAN.minimumCover.aggregate) {
        add("low_cover", { now: `${requirement.title} is below the plan's minimum`, was: `${requirement.title.replace("coverage", "cover")} is below the plan's minimum` }, `The document shows ${value("per_claim")} per claim and ${value("aggregate")} a year.`);
      }
      checkName(value("insured_name")!, file.record.subject, "certificate", add);
      return;
    }
    case "credential": {
      if (documents[0]?.kind === "license_letter") {
        // On a file of the monthly check the letter only says why the state does not have to have a record. The committee has weighed it.
        if (file.record.reason === "monitoring") return;
        const { subject } = file.record;
        const place = location?.name ?? subject.name;
        if (subject.kind !== "organization" || !mayUseLetter(subject, LETTER_FOR_LICENSE)) {
          add("missing", `No state license for ${place}`, "The organization sent a letter instead of a license. Nothing on file says that this facility is operated by the Indian Health Service, a tribe, a tribal organization or an urban Indian organization, so the letter cannot replace the license.");
          return;
        }
        const named = value("facility_name")!;
        if (!same(named, place)) add("mismatch", "The letter is about another facility", `It is about ${named}. This item is for ${place}.`);
        if (!saysItMeetsAll(value("meets_standards")!, [place, subject.name, named])) {
          add("missing", "The letter does not confirm that the standards are met", `The letter has to say clearly that ${place} meets all of the state's standards for a license. It says: "${value("meets_standards")}" Request a new letter or the license.`);
          return;
        }
        add("facility_exemption", "Letter instead of a state license", `Confirm who operates this facility and that it meets the state's standards. The operator is "${OPERATORS[subject.operatedBy!]}" on the application and "${value("operator")}" in the letter. The letter also says: "${value("meets_standards")}" Under federal law, a facility like this can count as licensed even if the state has no license on record. It still cannot be approved if the state has suspended or revoked its license.`);
        return;
      }
      const state = value("license_state");
      if (requirement.id !== "license" || !location || !state || state === location.state) return;
      if (location.tribalProgram && location.employed) {
        add("license_exemption", `Licensed in ${stateName(state)}, working in ${stateName(location.state)}`, `${location.name} is run by a tribal health program and employs this practitioner. Federal law lets such a program employ someone licensed in any state, for work under its federal contract. Confirm both facts.`);
      } else {
        add("missing", `No ${stateName(location.state)} license for ${location.name}`, `The license on file is from ${stateName(state)}. ${location.name} is not a tribal health program, so the exemption does not apply.`);
      }
      return;
    }
  }
}

interface AnswerContext {
  file: CaseFile;
  requirement: Requirement;
  needed: boolean;
  /** Null when the age does not matter. */
  maxAgeDays: number | null;
  check: SourceCheck;
  /** What was wrong before, see `saidBeforeThat`. */
  before: SourceCheck[];
  heard: ReturnType<typeof everHeard> | null;
  repeat: SourceCheck | null;
  /** Someone did this by hand, so a second person has to do the same. */
  inDoubt: boolean;
  value: Value;
  documents: CaseDocument[];
  targetName: string | null;
  today: string;
  /** See `Line.byLetter`. */
  byLetter: boolean;
  /** With a letter: the last answer before this one that said more than that the license ended. */
  lastSaid: SourceCheck | null;
}

/** Goes through the whole answer and raises everything, so that settling one problem can never hide another. */
function checkAnswer({ file, requirement, needed, maxAgeDays, check, before, heard, repeat, inDoubt, value, documents, targetName, today, byLetter, lastSaid }: AnswerContext, add: Add) {
  const source = SOURCE_NAMES[check.source];
  const next = requirement.shape === "credential" ? "Check again, or verify it manually and record the method." : "Check again.";
  if (check.outcome === "down" || !check.answer) {
    add("source_down", `${source} did not respond`, `We checked on ${longDate(check.checkedOn)}. This item stays open because the source did not respond. ${next}`);
    return;
  }
  const age = daysBetween(check.checkedOn, today);
  if (maxAgeDays !== null && age > maxAgeDays) {
    add("out_of_date", `${requirement.title}: check has expired`, `The last check was on ${longDate(check.checkedOn)}, ${age} days ago. The limit is ${maxAgeDays} days.`);
    return;
  }

  const { answer } = check;
  const { subject } = file.record;
  const { names, actions } = heard!;
  const gone = (lastOn: string | null) => (lastOn ? ` The result from ${longDate(lastOn)} included this and the result from ${longDate(check.checkedOn)} does not.` : "");
  // What only a person can answer comes first. It is open whatever is missing in the newest answer.
  if (requirement.shape === "list") {
    for (const { what: match, lastOn, place } of names) {
      const isReplaced = !place && lastOn !== null && names.some((one) => one.lastOn === null && person(one.what.name) === person(match.name));
      const heardAt = isReplaced ? ` This entry was in the result from ${longDate(lastOn!)}. The newest result has a different entry for the same name, and the two can be about different people.` : place ? ` This came up on ${longDate(lastOn!)} during a check for ${place}.` : gone(lastOn);
      const now = `The list ${lastOn ? "had" : "has"} ${match.name}. ${match.text}${heardAt} A matching name does not confirm identity, so a person has to compare the Social Security number${isReplaced ? " for each entry" : ""}.`;
      const was = `The list has ${match.name}. ${match.text} A name is not proof. Someone has to compare the Social Security number.`;
      add("possible_match", `Possible match on the ${source}`, { now: now.replace(/\s+/g, " "), was: was.replace(/\s+/g, " ") }, match);
    }
  }
  if (requirement.shape === "discipline") {
    for (const { what: action, lastOn } of actions) add("board_action", { now: "Board action against a license", was: "A board has acted on a license" }, `${longDate(action.on)}: ${action.text}${gone(lastOn)}`, action);
  }
  if (requirement.shape === "claims" && actions.length > 0) {
    const reports = actions.length;
    // The content stays inside the result, where every opening is logged. A finding is copied into the log, so it only says there is something.
    add("claims_history", reports === 1 ? { now: "Data Bank report", was: "Report in the Data Bank" } : { now: `${reports} Data Bank reports`, was: `${reports} reports in the Data Bank` }, { now: `Open the result to read the details.${actions.some((one) => one.lastOn) ? " Some of it is missing from the latest result." : ""}`, was: "Open the result to read what it says." }, actions.map((one) => fingerprintOf(one.what)).sort());
  }

  if (inDoubt) {
    // Nothing about the answer is said here. The second person has to look without knowing what the first one saw.
    if (!repeat) return add("second_look", `${requirement.title}: second manual check needed`, `One person verified this manually on ${longDate(check.checkedOn)}. It counts after a second person records the same result.`);
    const differ = differAbout(answer, repeat.answer!);
    if (differ.length > 0) return add("hands_differ", `${requirement.title}: the two manual checks differ`, `They have different values for the ${differ.join(" or the ")}. One of the two people has to check again.`);
  }
  // The state took the license away, and now it has no record, or one that says the license ended. Neither gives it back.
  const saysNothingNew = answer.found === false || RAN_OUT.test(answer.status ?? "");
  const takenAway = lastSaid && saysNothingNew && rulesOut(lastSaid.answer!.status!, byLetter) ? lastSaid : null;
  if (takenAway) {
    const status = takenAway.answer!.status!;
    add("not_in_effect", `${requirement.title}: ${status.toLowerCase()}`, `The ${source} showed "${status}" on ${longDate(takenAway.checkedOn)} and ${answer.status ? `"${answer.status}"` : "had no record"} on ${longDate(check.checkedOn)}. The facility cannot be approved with a letter until the state shows the license as active again.`, [status, takenAway.checkedOn]);
  }
  // While it is not in effect, that is all there is to say. An answer without a status says nothing about that.
  for (const earlier of answer.status && rulesOut(answer.status, byLetter) ? [] : before) {
    const status = earlier.answer!.status!;
    if (plain(status) === plain(answer.status ?? "") || earlier === takenAway) continue;
    const then = `${earlier.method === "by_hand" ? "Two manual checks recorded" : `The ${source} showed`} "${status}" on ${longDate(earlier.checkedOn)}.`;
    const on = longDate(check.checkedOn);
    const now = !answer.status ? `The result from ${on} does not show a status.` : check.method === "by_hand" ? `The manual checks from ${on} show "${answer.status}".` : `On ${on} it shows "${answer.status}"${ACTIVE.test(answer.status) ? " again" : ""}.`;
    add("board_action", `${requirement.title}: ${status.toLowerCase()} before`, `${then} ${now}`, [status, earlier.checkedOn]);
  }
  const notActive = (kind: FindingKind) => add(kind, `${requirement.title}: ${answer.status!.toLowerCase()}`, answer.detail ?? `According to the ${source}.`, [answer.status, answer.detail]);
  // They do without it, so it can be over or gone. Only what was wrong with it still has to be weighed.
  if (!needed) return void (isWrong(check) && notActive("board_action"));
  const who = targetName && (requirement.per === "owner" || requirement.per === "staff") ? targetName : subject.name;
  const unclear = (what: string) => add("unclear", `${source}: incomplete result`, `${what} ${next}`);

  if (typeof answer.found !== "boolean") {
    unclear(`The result does not show whether there is a record for ${who}.`);
    return;
  }
  if (requirement.shape === "list") return;
  if (requirement.shape === "accreditation") {
    checkAccreditation(answer, { source, value, today, unclear, add });
    if (answer.found) checkWhose(answer, { requirement, subject, source, unclear, add });
    return;
  }
  if (!answer.found) {
    if (byLetter) return;
    add("not_found", `${source} has no record`, `No record was found for ${who}.${answer.detail ? ` ${answer.detail}` : ""} Confirm the name and number first. ${next}`);
    return;
  }

  // Is it in effect? A board can also put a status on a discipline record.
  const inEffect = MUST_BE_IN_EFFECT.has(requirement.id);
  if (isWrong(check)) {
    notActive(inEffect && rulesOut(answer.status!, byLetter) ? "not_in_effect" : "board_action");
  } else if (!answer.status && (requirement.shape === "credential" || requirement.shape === "identity")) {
    unclear("There is a record, but it does not show a status.");
  }
  if (answer.expires && !isDate(answer.expires)) {
    unclear(`The end date is "${answer.expires}", which is not a valid date.`);
  } else if (answer.expires && answer.expires < today && !(byLetter && isWrong(check))) {
    add(byLetter ? "board_action" : inEffect ? "not_in_effect" : "expired", `${requirement.title} has expired`, { now: `The ${source} shows an end date of ${longDate(answer.expires)}. If it was renewed, check again.`, was: `The ${source} shows it ended ${longDate(answer.expires)}. If it was renewed, ask again.` });
  }
  const copyEnds = value(requirement.fields.find((f) => f.endsWith("_expires")) ?? "");
  if (!answer.expires && copyEnds && copyEnds < today) unclear(`The result has no end date, and the copy on file ended ${longDate(copyEnds)}.`);

  if (requirement.shape === "discipline") {
    if (!answer.actions) unclear("The result does not show whether any board has taken action.");
    if (file.record.reason !== "monitoring") compareDisclosure(file, actions.length > 0, source, add);
  }
  if (requirement.shape === "claims" && !answer.actions) unclear("The result does not show whether there are any reports.");
  // Nothing in the plan's own record is right or wrong by rule. A person reads it, so there has to be something to read.
  if (requirement.shape === "performance" && !answer.detail) unclear("The record is empty.");

  const given = documents.length > 0 ? value(requirement.fields.find((f) => /number|npi|ccn/.test(f)) ?? "") : null;
  if (given && !answer.number) unclear("The result has no number, so it cannot be matched to the document.");
  else if (given && !same(given, answer.number!)) add("mismatch", `${requirement.title}: numbers differ`, { now: `The document shows ${given}. The ${source} shows ${answer.number}.`, was: `The document says ${given}. The ${source} says ${answer.number}.` });
  checkWhose(answer, { requirement, subject, source, unclear, add });
}

type Subject = CaseFile["record"]["subject"];

function checkAccreditation(answer: SourceAnswer, { source, value, today, unclear, add }: { source: string; value: Value; today: string; unclear: (what: string) => void; add: Add }) {
  if (answer.found && /^(active|accredited)$/i.test(answer.status ?? "")) {
    if (!answer.expires || !isDate(answer.expires)) return unclear("The result has no valid end date.");
    if (answer.expires >= today) return;
  }
  const title = !answer.status || /^(active|accredited|lapsed|expired)$/i.test(answer.status) ? "Accreditation has lapsed" : `Accreditation: ${answer.status.toLowerCase()}`;
  const says = answer.detail ?? (answer.found ? "It is not current." : `The ${source} has no record.`);
  const surveyed = value("survey_date");
  if (surveyed && surveyed <= today && addMonths(surveyed, PLAN.surveyAcceptedForMonths) >= today) {
    const limit = `${PLAN.surveyAcceptedForMonths}-month limit`;
    add("accreditation_lapsed", title, {
      now: `${says} A government survey was completed on ${longDate(surveyed)}, which is within the ${limit}. The result was: "${value("survey_result")}."`,
      was: `${says} A government survey finished ${longDate(surveyed)}, inside the ${limit}. It says: "${value("survey_result")}."`,
    });
  } else {
    add("missing", `${title}, and there is no recent survey`, `${says} Request a government survey report from the last ${PLAN.surveyAcceptedForMonths} months.`);
  }
}

/** What the applicant told us about discipline, next to what the boards show. Both directions matter. */
function compareDisclosure(file: CaseFile, shown: boolean, source: string, add: Add) {
  // Nobody has left anything out of a form that they have not signed yet.
  if (file.record.reason === "recredentialing" && !file.documents.some((doc) => doc.kind === "application")) return;
  const told = last(onForm(file, "discipline_disclosed"));
  const saidYes = told?.value.toLowerCase() === "yes";
  const says = `The application says: "${told?.quote ?? "nothing"}" The ${source}`;
  if (shown && !saidYes) add("not_disclosed", { now: "Discipline not reported on the application", was: "The application says there was no discipline" }, { now: `${says} shows a record of discipline.`, was: `${says} shows otherwise.` });
  if (!shown && saidYes)
    add("disclosed", { now: "Reported discipline not found", was: "The applicant reports discipline that no board shows" }, { now: `${says} has no record of it. Ask the applicant what happened and where.`, was: `${says} has nothing. Ask what happened, and where.` });
}

/** Is this record about the person or facility on this file? */
function checkWhose(answer: SourceAnswer, { requirement, subject, source, unclear, add }: { requirement: Requirement; subject: Subject; source: string; unclear: (what: string) => void; add: Add }) {
  if (!answer.name) unclear("The result does not show whose record it is.");
  else if (requirement.restricted) {
    // The name is part of a restricted result, so it stays there too.
    if (!knownAs(answer.name, subject)) add("mismatch", "Names differ", { now: `The ${source} shows a different name. Open the result to compare it with ${subject.name}.`, was: `The ${source} has another name. Open the result to compare it with ${subject.name}.` }, answer.name);
  } else checkName(answer.name, subject, source, add);
}

const knownAs = (name: string, subject: Subject) => [subject.name, ...(subject.kind === "practitioner" ? subject.formerNames : [])].some((known) => person(known) === person(name) && person(name) !== "");

function checkName(name: string, subject: Subject, source: string, add: Add) {
  if (!knownAs(name, subject)) add("mismatch", "Names differ", { now: `The ${source} shows ${name}. This file is for ${subject.name}. Confirm that they are the same provider.`, was: `The ${source} has ${name}. This file is for ${subject.name}. Confirm they are the same.` });
}

function goodUntil(requirement: Requirement, check: SourceCheck | null, signedOn: string | null, today: string): string | null {
  if (requirement.maxAgeDays === null) return null;
  const from = requirement.source ? check?.checkedOn : signedOn;
  if (!from || !isDate(from)) return null;
  const until = addDays(from, requirement.maxAgeDays);
  return until >= today ? until : null;
}

/** Only what they were asked for counts, and only once the day to send it has passed. A slow plan is not their fault. */
const isUnfinished = (file: CaseFile, lines: Line[], today: string) =>
  file.record.dueOn !== undefined &&
  file.record.dueOn <= today &&
  lines.some((line) => line.state === "with_applicant" && openRequest(file, line.requirement.id, line.target)!.dueOn < today);

function clockFor(file: CaseFile, lines: Line[], today: string): Clock | null {
  if (file.record.reason === "monitoring") return null;
  const { receivedOn, dueOn: endsOn } = file.record;
  const clock = (label: string, dueOn: string): Clock => ({ label, dueOn, daysLeft: daysBetween(today, dueOn) });
  const whole = endsOn ? clock("Complete recredentialing", endsOn) : clock("Complete the file", addDays(receivedOn, CLOCK.whole));

  if (!endsOn && lines.some((line) => line.state === "ask_applicant")) return clock("Notify the applicant of missing items", addDays(receivedOn, CLOCK.tellApplicant));
  if (lines.some((line) => line.state === "with_applicant" || line.state === "ask_applicant")) return whole;

  const completeOn = file.documents.map((d) => d.receivedOn).sort().at(-1) ?? receivedOn;
  if (lines.some((line) => line.source && !line.check)) return sooner(clock("Start all source checks", addDays(completeOn, CLOCK.startChecks)), whole);

  // The first answer on each line. Asking a source again must not buy anyone more time.
  const answeredOn = lines.flatMap((line) => line.tries.find((c) => c.outcome === "answered")?.checkedOn ?? []).sort().at(-1);
  return sooner(clock("Make a decision", addDays(answeredOn ?? completeOn, CLOCK.decideClean)), whole);
}
const sooner = (a: Clock, b: Clock) => (a.dueOn < b.dueOn ? a : b);

/** Everyone who had a hand in the file. None of them may decide it. */
export function peopleWhoWorkedOn(file: CaseFile): Set<string> {
  return new Set(
    [
      ...file.reviews.map((r) => r.reviewedBy),
      ...file.resolutions.map((r) => r.resolvedBy),
      ...file.checks.map((c) => c.checkedBy),
      ...file.requests.map((r) => r.sentBy),
      ...file.escalations.flatMap((e) => [e.askedBy, e.reply?.by ?? null]),
      ...file.readings.filter((r) => r.readBy === "person").map((r) => r.reader),
    ].filter((id): id is string => id !== null),
  );
}
