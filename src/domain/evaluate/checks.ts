// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { daysBetween } from "../dates";
import { fingerprintOf } from "../hash";
import { normalizePersonName, plain } from "../names";
import type { Requirement } from "../policy";
import type { CaseFile, SourceAnswer, SourceCheck } from "../types";
import { last } from "./last";

/** The answers of the sources and the checks by hand: what a status means, which answer counts, and what was said before it. */

/** Only "Active" passes on its own. Any other word needs a person, including one we have never seen. */
export const ACTIVE = /^active$/i;
/** Still allowed to work, under conditions. The committee can weigh these. Anything else rules out approval. */
const LIMITED = /^(on probation|probation|restricted|conditional)$/i;
export const stopsWork = (status: string) => !ACTIVE.test(status) && !LIMITED.test(status);
/** The license ended, and the state did not take it away. */
export const RAN_OUT = /^(expired|lapsed|inactive)$/i;
/**
 * Does this status rule out approval? A facility with a letter in place of a license does not need one, so a license that
 * ran out does not count against it. One that the state suspended or revoked does (25 U.S.C. 1647a(b)(1)), and so does any
 * status we do not know.
 */
export const rulesOut = (status: string, byLetter: boolean) => stopsWork(status) && !(byLetter && RAN_OUT.test(status));
/** The source has the record, and something is wrong with it. */
export const isWrong = ({ answer }: SourceCheck) => Boolean(answer?.status) && !ACTIVE.test(answer!.status!);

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
export function confirmedFrom(check: SourceCheck, checks: SourceCheck[], agrees = (other: SourceCheck) => differAbout(check.answer!, other.answer!).length === 0): string | null {
  if (check.answer === null) return null;
  if (check.method === "automatic") return check.checkedOn;
  const at = checks.indexOf(check);
  const since = checks.slice(0, at).findLastIndex(itAnswered) + 1;
  const until = checks.findIndex((c, i) => i > at && (itAnswered(c) || (c.method === "by_hand" && c.checkedBy === check.checkedBy)));
  const before = last(byOthers(check, checks.slice(since, at)));
  if (before && agrees(before)) return check.checkedOn;
  return byOthers(check, checks.slice(at + 1, until < 0 ? undefined : until)).find(agrees)?.checkedOn ?? null;
}
export const isConfirmed = (check: SourceCheck, checks: SourceCheck[]) => confirmedFrom(check, checks) !== null;

/**
 * The day from which something is wrong according to the source, or to two people. Two people agree on that even if they
 * wrote down another end date. As with everything else by hand, what somebody wrote before the source answered again, or
 * before they looked once more, confirms nothing.
 */
export const wrongFrom = (check: SourceCheck, checks: SourceCheck[], wrong: (one: SourceCheck) => boolean): string | null =>
  check.answer !== null && wrong(check) ? confirmedFrom(check, checks, wrong) : null;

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
/** Always the same value for the same name on the same line, see `Finding.sameAs`. */
export const nameId = (lineId: string, entry: ListEntry) => fingerprintOf([lineId, "possible_match", entry]);

/** Every name and every action that this answer has or an earlier one had. */
export function collectReported(check: SourceCheck, checks: SourceCheck[], { shape }: Requirement, who: string) {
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

/** The answers on a line, and which of them counts today. `byLetter` is for a letter that takes the place of the license. */
export function answersOn(file: CaseFile, requirement: Requirement, target: string | null, { maxAgeDays, today, byLetter }: { maxAgeDays: number | null; today: string; byLetter: boolean }) {
  const about = file.checks.filter((c) => c.requirementId === requirement.id && c.target === target);
  const checks = about.filter((c) => !c.copyOf);
  // An earlier file ended with a no. What was wrong then is still something to weigh, and it says nothing about today.
  const earlier = about.filter((c) => c.copyOf);
  const everything = [...earlier, ...checks];
  const check = standing(checks, maxAgeDays, today);
  const repeat = check && repeatOf(check, checks, maxAgeDays, today);
  // A decided file was complete under the rules of that day.
  const inDoubt = check?.method === "by_hand" && !file.decision;
  const before = check ? saidBeforeThat(check, everything, requirement) : [];
  // Next to a letter it is fine that a license has ended, so "Inactive" from a second person does not confirm "Revoked".
  const isTakenAway = ({ answer }: SourceCheck) => answer?.status !== undefined && rulesOut(answer.status, byLetter);
  const lastSaid = check && byLetter ? last(everything.slice(0, everything.indexOf(check)).filter((c) => c.answer?.status && !RAN_OUT.test(c.answer.status) && (wrongFrom(c, everything, isTakenAway) !== null || isConfirmed(c, everything)))) : null;
  return {
    checks, earlier, everything, check, repeat, inDoubt, before, lastSaid,
    hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null,
  };
}

/** What two people wrote down differently after looking at the same record. */
export const differAbout = (one: SourceAnswer, other: SourceAnswer) =>
  (["name", "number", "status", "expires"] as const).filter((what) => (what === "name" ? normalizePersonName : plain)(one[what] ?? "") !== (what === "name" ? normalizePersonName : plain)(other[what] ?? "")).map((what) => (what === "expires" ? "end date" : what));
