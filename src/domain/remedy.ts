// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import { canStillDecline } from "./decide";
import { peopleWhoWorkedOn } from "./evaluate";
import type { Finding, Line } from "./evaluate/line";
import { notAsked, readable } from "./evaluate/readings";
import { awaitedOn, hasKind, isAbout, onlyTheirs, wasAskedFor } from "./evaluate/requests";
import { label } from "./fields";
import { questionFor } from "./form";
import { SOURCE_NAMES, TRIES } from "./policy";
import type { ApplicantRequest, CaseDocument, CaseFile, FindingKind, Person, Role } from "./types";

/**
 * The steps to fix an item with a problem, and how a problem was resolved. Both are worked out from the file, so they
 * always match the rules.
 */

export type Way = "read" | "ask_source" | "by_hand" | "repeat" | "ask_applicant" | "settle" | "ask_colleague";

export interface Step {
  way: Way;
  says: string;
  /** Already done, the step to take now, or a step to take later if this doesn't help. */
  stands: "done" | "now" | "next";
  note: string | null;
}

const EXPLAINABLE: FindingKind[] = ["gap", "not_disclosed", "disclosed", "declared", "changed", "taken_back", "owner_gone", "mismatch", "low_cover"];

/**
 * A provider can't open a file from monthly monitoring because they didn't apply, so a request on it would reach
 * nobody.
 */
export const hasPage = (file: CaseFile) => file.record.reason !== "monitoring";

const toExplain = (line: Line) => line.findings.filter((f) => !f.resolution && EXPLAINABLE.includes(f.kind));
/**
 * True if the applicant sent a letter about this issue. A letter from another file doesn't count, because it answered a
 * question there. A letter from before the newest document on the item doesn't count either, because it can't explain
 * that document.
 */
const isExplained = (file: CaseFile, line: Line, f: Finding) => {
  const at = (paper: CaseDocument) => file.documents.findIndex((d) => d.id === paper.id);
  return line.letters.some((letter) => {
    const request = file.requests.find((r) => r.id === letter.requestId);
    return request !== undefined && isAbout(request, f) && line.documents.every((paper) => at(paper) < at(letter));
  });
};

/**
 * The problems that a new request on this item would cover: issues the applicant can explain, a document nobody can
 * read, or something only the applicant can send. A question about a name doesn't cover a missing or unread document on
 * the same item.
 */
export function questionOn(file: CaseFile, line: Line): Finding[] {
  const open = line.findings.filter((f) => !f.resolution);
  if (line.state === "settle") return toExplain(line).filter((f) => !isExplained(file, line, f));
  return line.state === "read" ? open.filter((f) => f.kind === "unreadable") : onlyTheirs(line);
}

/** The applicant was already asked about all of these problems. A new problem can be requested separately. */
export const isWaiting = (file: CaseFile, line: Line) => wasAskedFor(awaitedOn(file, line), questionOn(file, line));

/** A letter helps only when a person is allowed to judge the explanation. It never replaces a document. */
export const canExplain = (line: Line) => !line.requirement.restricted && ["settle", "with_colleague"].includes(line.state) && toExplain(line).length > 0;

/**
 * True if the applicant was asked to explain something. They can answer even while the issue is hidden, for example
 * because a check has expired.
 */
export const takesLetter = ({ about }: ApplicantRequest, line: Line) => (about ? about.some((problem) => EXPLAINABLE.some((kind) => hasKind(problem, kind))) : canExplain(line));

/**
 * True if a coordinator can send the applicant a request about this item. Only one request can be open for the same
 * problems. Data Bank results are never included, because only the reviewers may see them.
 */
export const canRequest = (line: Line, file: CaseFile) =>
  hasPage(file) &&
  !line.requirement.restricted &&
  !isWaiting(file, line) &&
  (line.state === "ask_applicant" ||
    line.state === "read" ||
    (line.state === "settle" && questionOn(file, line).length > 0));

/** A source can only be checked after the documents for the item are in order. */
export const canAsk = (line: Line) => line.source !== null && line.state === "check";
/**
 * A source can be checked again after it returned a problem or after a manual check, because its record may have
 * changed. This includes a file that waits for the committee or for a survey, because a board can reinstate a license
 * and an accreditor can renew.
 */
export const canAskAgain = (line: Line) =>
  line.source !== null &&
  line.check !== null &&
  (["settle", "with_colleague"].includes(line.state) ||
    (line.requirement.shape === "accreditation" && ["ask_applicant", "with_applicant"].includes(line.state)) ||
    (line.state === "barred" ? !line.confirmed : line.check.method === "by_hand"));

/** Any open item, with one open question at a time. */
export const canAskColleague = (line: Line) => !["done", "barred"].includes(line.state) && line.escalation === null;

/** Data Bank results can only be used for the review they were requested for, so only these roles can open them. */
export const REVIEWERS: Role[] = ["coordinator", "medical_director", "committee_chair"];

/**
 * True if this person can read what the source said about this item. For a Data Bank result, a coordinator has to be
 * assigned to the file or have requested the result. The medical directors and the committee chair decide files, so
 * they can read it on every file.
 */
export const mayRead = (person: Person, file: CaseFile, { requirement }: Pick<Line, "requirement">): boolean =>
  !requirement.restricted ||
  (REVIEWERS.includes(person.role) &&
    (person.role !== "coordinator" ||
      file.record.assignedTo === person.id ||
      file.checks.some((check) => check.requirementId === requirement.id && check.checkedBy === person.id)));

/**
 * A question about a Data Bank result goes to a medical director. Compliance can't open the result. The committee chair
 * can't be asked, because the chair makes the decision.
 */
export const canBeAsked = (colleague: Person, asker: Person, line: Line) =>
  colleague.id !== asker.id && (line.requirement.restricted ? ["medical_director"] : ["compliance", "medical_director", "coordinator"]).includes(colleague.role);

/**
 * A colleague who answers a question can no longer decide the file or do the second review of a decline. This is true
 * if asking this colleague would leave too few independent people to decline the file.
 */
export function mustStayIndependent(colleague: Person, file: CaseFile, people: Person[]): boolean {
  const took = new Set([...peopleWhoWorkedOn(file), ...file.escalations.filter((e) => !e.reply).map((e) => e.to)]);
  return !took.has(colleague.id) && !canStillDecline(people, new Set([...took, colleague.id]));
}

const CLINICAL: FindingKind[] = ["board_action", "not_disclosed", "disclosed", "declared", "claims_history", "gap", "low_cover"];
/** The role most likely to know the answer. The coordinator can choose someone else. */
export const bestToAsk = (line: Line): Role => (line.requirement.restricted || line.findings.some((f) => CLINICAL.includes(f.kind)) ? "medical_director" : "compliance");

export function canActOn(person: Person, line: Line): boolean {
  if (line.escalation?.to === person.id) return true;
  if (person.role !== "coordinator" || ["done", "barred", "with_applicant", "with_colleague"].includes(line.state)) return false;
  return line.state !== "confirm" || line.repeat !== null || line.check!.checkedBy !== person.id;
}

/**
 * Of the people who can take the next step, true for the assigned coordinator, for a colleague who was asked, or for
 * another coordinator if the assigned one can't do it, such as a second manual check.
 */
export function isResponsibleFor(person: Person, file: CaseFile, line: Line, people: Person[]): boolean {
  if (!canActOn(person, line)) return false;
  const owner = people.find((p) => p.id === file.record.assignedTo);
  return line.escalation?.to === person.id || owner?.id === person.id || !owner || !canActOn(owner, line);
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export const missingQuestions = (line: Line) => line.documents.flatMap((doc) => notAsked(line, doc).map((field) => questionFor(field)!));

/** Every way to fix a problem on this item, in the order to try them. Empty when there is no open problem. */
export function resolutionSteps(file: CaseFile, line: Line, name: (id: string) => string): Step[] {
  const open = line.findings.filter((f) => !f.resolution);
  if (["done", "barred"].includes(line.state) || (open.length === 0 && !line.escalation)) return [];
  const steps: Omit<Step, "stands">[] = [];
  const done = new Set<Way>();
  const add = (way: Way, says: string, note: string | null = null, isDone = false) => {
    steps.push({ way, says, note });
    if (isDone) done.add(way);
  };
  const source = line.source && SOURCE_NAMES[line.source];
  const request = isWaiting(file, line) ? awaitedOn(file, line) : null;
  const waits = request && `Requested. A response is due by ${longDate(request.dueOn)}.`;

  if (open.some((f) => f.kind === "unreadable")) {
    // Lists and unusable dates can't be corrected manually.
    if (line.documents.some((doc) => readable(line, doc).length > 0)) add("read", "Read it manually");
    if (canRequest(line, file) || request) add("ask_applicant", `Ask the applicant for a ${missingQuestions(line).length > 0 ? "complete form" : "clear copy"}`, waits);
  } else if (line.state === "ask_applicant" || line.state === "with_applicant") {
    add("ask_applicant", "Request it from the applicant", waits);
  } else if (line.state === "check" || line.state === "confirm") {
    // Only count attempts since the last response. An expired check isn't one of them.
    const silent = line.tries.slice(line.tries.findLastIndex((c) => c.outcome === "answered") + 1).length;
    const first = line.state === "confirm" ? (line.repeat ?? line.check!) : null;
    add("ask_source", `Check the ${source} again`, silent > 0 ? `We checked ${times(silent)} and got no response.` : null, silent >= TRIES || first !== null);
    if (line.requirement.shape === "credential") {
      add("by_hand", "Verify it manually by phone or on the source's website, and record the result", first && `${name(first.checkedBy!)} did this on ${longDate(first.checkedOn)}.`, first !== null);
      add("repeat", open.some((f) => f.kind === "hands_differ") ? "Check again, because the two manual checks differ" : "Have a second person verify it without knowing what the first one found");
    }
  } else if (open.length > 0) {
    const told = !request && toExplain(line).every((f) => isExplained(file, line, f));
    if (hasPage(file) && canExplain(line)) add("ask_applicant", "Ask the applicant to explain", told ? "The applicant sent a letter." : waits, told);
    const nobodyIsAsked = hasPage(file) ? null : "The provider cannot see this file online. Contact them by phone or mail if you need an explanation.";
    add("settle", open.some((f) => f.kind === "possible_match") ? "Compare the Social Security number and record the result" : "Resolve the issue or refer it to the committee, and record the reason", nobodyIsAsked);
    const latest = line.tries.at(-1);
    if (line.source) add("ask_source", `Check the ${source} again if the record may have changed`, latest?.outcome === "down" ? `It did not respond on ${longDate(latest.checkedOn)}. The result from ${longDate(line.check!.checkedOn)} is still valid.` : null);
  }
  const { escalation } = line;
  add("ask_colleague", "Ask a colleague", escalation && `${name(escalation.to)} was asked on ${longDate(escalation.askedOn)} and has until ${longDate(escalation.dueOn)}.`);

  const now = line.state === "with_colleague" ? "ask_colleague" : line.state === "with_applicant" ? "ask_applicant" : steps.find((step) => !done.has(step.way))!.way;
  return steps.map((step) => ({ ...step, stands: done.has(step.way) ? "done" : step.way === now ? "now" : "next" }));
}

/** A short summary of how problems on this item were resolved. Empty if there never was one. */
export function describeHowResolved(file: CaseFile, line: Line, name: (id: string) => string): string[] {
  const says: string[] = [];
  const source = line.source && SOURCE_NAMES[line.source];
  // Attempts after the current result don't count, because the item already had its result.
  const silent = line.tries.slice(0, line.tries.findIndex((c) => c.id === line.check?.id) + 1).filter((c) => c.outcome === "down").length;
  if (silent > 0) says.push(`The ${source} was checked ${times(silent)} and did not respond.`);
  if (line.check?.method === "by_hand") says.push(line.repeat ? `${name(line.repeat.checkedBy!)} and ${name(line.check.checkedBy!)} each verified it manually and recorded the same result.` : `${name(line.check.checkedBy!)} verified it manually.`);
  else if (silent > 0 && line.check?.outcome === "answered") says.push("A later check succeeded.");
  for (const document of [...line.documents, ...line.letters]) {
    if (document.requestId) says.push(`The applicant sent "${document.title}".`);
    const byHand = line.readings.filter((r) => r.documentId === document.id && r.readBy === "person" && r.reader !== file.record.id);
    if (byHand.length > 0) says.push(`${name(byHand[0].reader)} read the ${byHand.map((r) => label(r.field)).join(" and the ")} manually.`);
  }
  for (const { reply, to, lineId } of file.escalations) if (lineId === line.id && reply?.kind === "answered") says.push(`${name(to)} answered a question about it.`);
  for (const { title, resolution } of line.findings) if (resolution) says.push(`${title}: resolved by ${name(resolution.resolvedBy)}.`);
  return says;
}

export interface Logged {
  seq: number;
  at: string;
  actor: string;
  action: string;
  summary: string;
  detail: unknown;
}

export interface HistoryEntry {
  /** A timestamp, or only a date for events from before the log. */
  at: string;
  who: string;
  says: string;
  went: "wrong" | "right" | null;
}

/**
 * Everything that was tried on one item, oldest first. The time comes from the log, and the outcome from the checks.
 */
export function lineHistory(line: Line, events: Logged[]): HistoryEntry[] {
  const inside = (event: Logged) => JSON.stringify(event.detail ?? null);
  const source = line.source && SOURCE_NAMES[line.source];
  const tries = line.tries.map((check, i) => {
    const event = events.find((e) => inside(e).includes(`"${check.id}"`));
    const says = check.method === "by_hand" ? (line.hidden ? "Verified manually. The method is hidden until a second person has done the same check." : `Verified manually. Method: ${check.reference}`) : check.outcome === "down" ? `The ${source} did not respond.` : `The ${source} returned a result.`;
    return { seq: event?.seq ?? i - line.tries.length, at: event?.at ?? check.checkedOn, who: check.checkedBy ?? "system", says, went: check.outcome === "down" ? ("wrong" as const) : null };
  });
  const earlier = line.earlier.map((check, i) => ({ seq: i - line.earlier.length - line.tries.length, at: check.checkedOn, who: check.checkedBy ?? "system", says: "There was an issue here on an earlier file that was declined.", went: "wrong" as const }));
  const papers = [...line.documents, ...line.letters].map((d) => `"${d.id}"`);
  const about = (event: Logged) => {
    const detail = inside(event);
    if (["checked", "checked_by_hand", "opened_restricted"].includes(event.action)) return false;
    return detail.includes(`"${line.id}"`) || detail.includes(`"${line.id}/`) || papers.some((id) => detail.includes(id));
  };
  const rest = events.filter(about).map((e) => ({ seq: e.seq, at: e.at, who: e.actor, says: e.summary, went: ["reviewed", "settled"].includes(e.action) ? ("right" as const) : null }));
  return [...earlier, ...tries, ...rest].sort((a, b) => a.seq - b.seq).map(({ at, who, says, went }) => ({ at, who, says, went }));
}
