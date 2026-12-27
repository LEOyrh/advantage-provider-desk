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
 * What to do when a line fails, one step after the other, and how a line that failed got fixed. Everything is worked
 * out from the file, so the steps can never say something the rules do not.
 */

export type Way = "read" | "ask_source" | "by_hand" | "repeat" | "ask_applicant" | "settle" | "ask_colleague";

export interface Step {
  way: Way;
  says: string;
  /** Done already, the one to take now, or what is left if that does not help. */
  stands: "done" | "now" | "next";
  note: string | null;
}

const EXPLAINABLE: FindingKind[] = ["gap", "not_disclosed", "disclosed", "declared", "changed", "taken_back", "owner_gone", "mismatch", "low_cover"];

/** The monthly check opens a file about somebody who has not applied for anything. It has no page for them, so a question on it would reach nobody. */
export const hasPage = (file: CaseFile) => file.record.reason !== "monitoring";

const toExplain = (line: Line) => line.findings.filter((f) => !f.resolution && EXPLAINABLE.includes(f.kind));
/**
 * They wrote a letter about this. One from another file answered a question on that file. And one from before the last
 * paper on the line says nothing about that paper, as when they sign once more and report something else.
 */
const isExplained = (file: CaseFile, line: Line, f: Finding) => {
  const at = (paper: CaseDocument) => file.documents.findIndex((d) => d.id === paper.id);
  return line.letters.some((letter) => {
    const request = file.requests.find((r) => r.id === letter.requestId);
    return request !== undefined && isAbout(request, f) && line.documents.every((paper) => at(paper) < at(letter));
  });
};

/**
 * What a request on this line is about if it is sent now: what they can explain, a copy nobody can read, or what only they
 * can send. A question about a name is not one about the paper next to it, which the plan may have and not have read.
 */
export function questionOn(file: CaseFile, line: Line): Finding[] {
  const open = line.findings.filter((f) => !f.resolution);
  if (line.state === "settle") return toExplain(line).filter((f) => !isExplained(file, line, f));
  return line.state === "read" ? open.filter((f) => f.kind === "unreadable") : onlyTheirs(line);
}

/** They were asked for all of this already. Once something else goes wrong, they can be asked again. */
export const isWaiting = (file: CaseFile, line: Line) => wasAskedFor(awaitedOn(file, line), questionOn(file, line));

/** A letter helps where the rules let a person weigh what it says. It never takes the place of a document. */
export const canExplain = (line: Line) => !line.requirement.restricted && ["settle", "with_colleague"].includes(line.state) && toExplain(line).length > 0;

/** They were asked to explain something. They can also do that on a day on which it does not show, as when an answer is too old. */
export const takesLetter = ({ about }: ApplicantRequest, line: Line) => (about ? about.some((problem) => EXPLAINABLE.some((kind) => hasKind(problem, kind))) : canExplain(line));

/**
 * Missing papers, papers nobody can read, and problems the applicant can explain and has not explained yet. One request at
 * a time for each line: if a paper they send is not enough, ask again. Never a Data Bank result, which stays with the
 * reviewers.
 */
export const canRequest = (line: Line, file: CaseFile) =>
  hasPage(file) &&
  !line.requirement.restricted &&
  !isWaiting(file, line) &&
  (line.state === "ask_applicant" ||
    line.state === "read" ||
    (line.state === "settle" && questionOn(file, line).length > 0));

/** Lines a source can be asked about now. Nothing is asked until the document side is in order. */
export const canAsk = (line: Line) => line.source !== null && line.state === "check";
/**
 * The source answered and something is wrong with it. It may have changed since, so a person can ask again. A check by
 * hand is a stand-in, so the source can always be asked for its own answer. A board can give a license back while the file
 * waits for the committee, and an accreditor while the plan waits for a survey.
 */
export const canAskAgain = (line: Line) =>
  line.source !== null &&
  line.check !== null &&
  (["settle", "with_colleague"].includes(line.state) ||
    (line.requirement.shape === "accreditation" && ["ask_applicant", "with_applicant"].includes(line.state)) ||
    (line.state === "barred" ? !line.confirmed : line.check.method === "by_hand"));

/** Any open line, one question at a time. */
export const canAskColleague = (line: Line) => !["done", "barred"].includes(line.state) && line.escalation === null;

/** Data Bank results may be used only for the review they were requested for, so only the people who do that review see them. */
export const REVIEWERS: Role[] = ["coordinator", "medical_director", "committee_chair"];

/** A question about a Data Bank result goes to a medical director, because the others may not open it. The chair is never asked: they decide. */
export const canBeAsked = (colleague: Person, asker: Person, line: Line) =>
  colleague.id !== asker.id && (line.requirement.restricted ? ["medical_director"] : ["compliance", "medical_director", "coordinator"]).includes(colleague.role);

/**
 * Whoever answers cannot decide the file any more, and cannot check a decline either. So one medical director always
 * stays out of it, or a file that has to be declined could never be closed.
 */
export function mustStayIndependent(colleague: Person, file: CaseFile, people: Person[]): boolean {
  const took = new Set([...peopleWhoWorkedOn(file), ...file.escalations.filter((e) => !e.reply).map((e) => e.to)]);
  return !took.has(colleague.id) && !canStillDecline(people, new Set([...took, colleague.id]));
}

const CLINICAL: FindingKind[] = ["board_action", "not_disclosed", "disclosed", "declared", "claims_history", "gap", "low_cover"];
/** Who most likely knows. The person asking can choose someone else. */
export const bestToAsk = (line: Line): Role => (line.requirement.restricted || line.findings.some((f) => CLINICAL.includes(f.kind)) ? "medical_director" : "compliance");

/** Is this person the one who can take the next step? */
export function canActOn(person: Person, line: Line): boolean {
  if (line.escalation?.to === person.id) return true;
  if (person.role !== "coordinator" || ["done", "barred", "with_applicant", "with_colleague"].includes(line.state)) return false;
  return line.state !== "confirm" || line.repeat !== null || line.check!.checkedBy !== person.id;
}

/** Of the ones who could: the coordinator whose file it is, a colleague who was asked, or the other one when a check has to be repeated. */
export function isResponsibleFor(person: Person, file: CaseFile, line: Line, people: Person[]): boolean {
  if (!canActOn(person, line)) return false;
  const owner = people.find((p) => p.id === file.record.assignedTo);
  return line.escalation?.to === person.id || owner?.id === person.id || !owner || !canActOn(owner, line);
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** The questions that are missing from the form they sent, in full. */
export const missingQuestions = (line: Line) => line.documents.flatMap((doc) => notAsked(line, doc).map((field) => questionFor(field)!));

/** Every way out of a failed line, in the order to try them. Empty when nothing on the line has failed. */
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
    // Lists are not corrected by hand, and neither is a date nobody can make sense of.
    if (line.documents.some((doc) => readable(line, doc).length > 0)) add("read", "Read it manually");
    if (canRequest(line, file) || request) add("ask_applicant", `Ask the applicant for a ${missingQuestions(line).length > 0 ? "complete form" : "clear copy"}`, waits);
  } else if (line.state === "ask_applicant" || line.state === "with_applicant") {
    add("ask_applicant", "Request it from the applicant", waits);
  } else if (line.state === "check" || line.state === "confirm") {
    // Only what was tried since the last answer counts. An old check that ran out is no step on the way to a new one.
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

/** How a line that failed was put right, in a few words. Empty when nothing ever went wrong on it. */
export function describeHowResolved(file: CaseFile, line: Line, name: (id: string) => string): string[] {
  const says: string[] = [];
  const source = line.source && SOURCE_NAMES[line.source];
  // What it was asked after the answer that counts did not go wrong for this line.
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

/** One line of the log, as far as it matters here. */
export interface Logged {
  seq: number;
  at: string;
  actor: string;
  action: string;
  summary: string;
  detail: unknown;
}

export interface HistoryEntry {
  /** When it happened: a time, or only a day for what came before the log. */
  at: string;
  who: string;
  says: string;
  went: "wrong" | "right" | null;
}

/** Everything that was tried on one line, oldest first. The log says when, and the checks say how each one went. */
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
