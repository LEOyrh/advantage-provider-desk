// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { daysBetween } from "../dates";
import { fingerprintOf } from "../hash";
import { normalizePersonName, plain } from "../names";
import type { Requirement } from "../policy";
import type { CaseFile, SourceAnswer, SourceCheck } from "../types";
import { last } from "./last";

/** Source results and manual checks: what each status means, which result counts, and what was reported before it. */

/** Only "Active" passes automatically. A person has to review any other status, including an unknown one. */
export const ACTIVE = /^active$/i;
/** The license is active with restrictions, and the committee can decide. Any other status rules out approval. */
const LIMITED = /^(on probation|probation|restricted|conditional)$/i;
export const stopsWork = (status: string) => !ACTIVE.test(status) && !LIMITED.test(status);
/** The license ended, but the state didn't suspend or revoke it. */
export const RAN_OUT = /^(expired|lapsed|inactive)$/i;
/**
 * True if this status rules out approval. A facility with a letter instead of a license doesn't need one, so an expired
 * license doesn't count against it. A suspended or revoked license does (25 U.S.C. 1647a(b)(1)), and so does an unknown
 * status.
 */
export const rulesOut = (status: string, byLetter: boolean) => stopsWork(status) && !(byLetter && RAN_OUT.test(status));
/** The source has a record, and its status isn't "Active". */
export const isWrong = ({ answer }: SourceCheck) => Boolean(answer?.status) && !ACTIVE.test(answer!.status!);

const inTime = (check: SourceCheck, maxAgeDays: number | null, on: string) => maxAgeDays === null || daysBetween(check.checkedOn, on) <= maxAgeDays;
const itAnswered = (check: SourceCheck) => check.method === "automatic" && check.outcome === "answered";
/** The last result that came from the source itself. */
const lastAnswered = (checks: SourceCheck[]) => last(checks.filter(itAnswered));

const byOthers = (check: SourceCheck, checks: SourceCheck[]) => checks.filter((other) => other.method === "by_hand" && other.checkedBy !== check.checkedBy && other.answer !== null);

/**
 * The first day a check counts, or null if it doesn't count. A result from the source counts immediately. A manual
 * check counts from the day a second person records the same result. It can no longer be confirmed after the source has
 * responded, or after the same person has checked again.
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
 * The first day on which the source, or two people, reported a problem. Two people agree on the problem even if they
 * recorded different end dates. As in `confirmedFrom`, a manual check can't be confirmed after the source has responded
 * or the same person has checked again.
 */
export const wrongFrom = (check: SourceCheck, checks: SourceCheck[], wrong: (one: SourceCheck) => boolean): string | null =>
  check.answer !== null && wrong(check) ? confirmedFrom(check, checks, wrong) : null;

/**
 * Every problem reported before this check, with the last time each one was reported. A license that is active again
 * was still suspended, so a person has to review that. Later results don't remove it.
 */
function saidBeforeThat(check: SourceCheck, checks: SourceCheck[], { shape }: Requirement): SourceCheck[] {
  // A lapsed accreditation is left out because a survey can replace it. The Data Bank is left out because it always
  // returns its full record.
  if (!["credential", "identity", "discipline"].includes(shape)) return [];
  const before = checks.slice(0, checks.indexOf(check)).filter((c) => wrongFrom(c, checks, isWrong) !== null);
  return [...new Map(before.map((c) => [plain(c.answer!.status!), c])).values()];
}

export type ListEntry = NonNullable<SourceAnswer["matches"]>[number];
type Action = NonNullable<SourceAnswer["actions"]>[number];
/**
 * One name or action from a source. `lastOn` is the date of the last result that included it, or null if the current
 * result does.
 */
interface Heard<T> {
  what: T;
  lastOn: string | null;
  /** The place that was being checked, if the name didn't come from a check on this file. */
  place?: string;
}

/**
 * Every entry on a list with this name. If the source only reports a match without details, the name itself is the
 * entry.
 */
export const namesIn = ({ found, matches }: SourceAnswer, who: string): ListEntry[] => (matches?.length ? matches : found ? [{ name: who, text: "" }] : []);
/** The same name on the same item always gives the same value, see `Finding.sameAs`. */
export const nameId = (lineId: string, entry: ListEntry) => fingerprintOf([lineId, "possible_match", entry]);

/** Every name and action from this result and the earlier ones. */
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
 * The check that counts today. A result from the source replaces earlier manual checks. If the source later doesn't
 * respond, its last result still counts until it expires, and so do manual checks made since then.
 */
function standing(checks: SourceCheck[], maxAgeDays: number | null, today: string): SourceCheck | null {
  const said = lastAnswered(checks);
  return last(sinceItAnswered(checks).filter((c) => c.method === "by_hand")) ?? (said && inTime(said, maxAgeDays, today) ? said : last(checks));
}

const repeatOf = (check: SourceCheck, checks: SourceCheck[], maxAgeDays: number | null, today: string) =>
  check.method === "automatic" ? null : last(sinceItAnswered(checks).filter((c) => c.method === "by_hand" && c.checkedBy !== check.checkedBy && inTime(c, maxAgeDays, today)));

/** The checks on an item, and which of them counts today. `byLetter` means that a letter replaces the license. */
export function answersOn(file: CaseFile, requirement: Requirement, target: string | null, { maxAgeDays, today, byLetter }: { maxAgeDays: number | null; today: string; byLetter: boolean }) {
  const about = file.checks.filter((c) => c.requirementId === requirement.id && c.target === target);
  const checks = about.filter((c) => !c.copyOf);
  // Copied from an earlier file that was declined. A person still has to review these problems, but they aren't results
  // for today.
  const earlier = about.filter((c) => c.copyOf);
  const everything = [...earlier, ...checks];
  const check = standing(checks, maxAgeDays, today);
  const repeat = check && repeatOf(check, checks, maxAgeDays, today);
  // A decided file was complete under the rules of that day, so its manual checks aren't questioned again.
  const inDoubt = check?.method === "by_hand" && !file.decision;
  const before = check ? saidBeforeThat(check, everything, requirement) : [];
  // With a letter, an ended license is acceptable. So "Inactive" from a second person doesn't confirm "Revoked" from
  // the first.
  const isTakenAway = ({ answer }: SourceCheck) => answer?.status !== undefined && rulesOut(answer.status, byLetter);
  const lastSaid = check && byLetter ? last(everything.slice(0, everything.indexOf(check)).filter((c) => c.answer?.status && !RAN_OUT.test(c.answer.status) && (wrongFrom(c, everything, isTakenAway) !== null || isConfirmed(c, everything)))) : null;
  return {
    checks, earlier, everything, check, repeat, inDoubt, before, lastSaid,
    hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null,
  };
}

/** The values that two people recorded differently for the same record. */
export const differAbout = (one: SourceAnswer, other: SourceAnswer) =>
  (["name", "number", "status", "expires"] as const).filter((what) => (what === "name" ? normalizePersonName : plain)(one[what] ?? "") !== (what === "name" ? normalizePersonName : plain)(other[what] ?? "")).map((what) => (what === "expires" ? "end date" : what));
