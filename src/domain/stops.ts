// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate } from "./dates";
import { confirmedFrom, nameId, namesIn, rulesOut, stopsWork, wrongFrom, type ListEntry } from "./evaluate/checks";
import type { Line } from "./evaluate/line";
import { fingerprintOf } from "./hash";
import { MUST_BE_IN_EFFECT } from "./policy";
import type { CaseFile, SourceAnswer, SourceCheck, SourceId, Subject } from "./types";

/**
 * What stops a provider from being paid or listed. A check on a file expires after 30 to 180 days, but a stop doesn't.
 * So stops are worked out from what people and sources reported, regardless of the age of the check. Each stop ends
 * with a decision or with a result that shows it is over.
 */

/** A match that a person confirmed by comparing the Social Security number. */
export interface Confirmed {
  requirementId: string;
  /** The owner or staff member it is about. Null for the provider. */
  target: string | null;
  source: SourceId;
  on: string;
  /** The day the plan first saw this exact entry, as opposed to another person with the same name. */
  seenOn: string;
  /** The first day on the list, which can be long before the plan saw it. */
  since: string;
}

const hasNames = ({ answer }: SourceCheck) => answer !== null && (answer.found || (answer.matches?.length ?? 0) > 0);

/**
 * Matches the ID that evaluate/findings.ts gives a possible match: the requirement, the target, and a number if there
 * are several.
 */
const MATCH = /^(\w+)(?::(.+?))?(?:\/(\d+))?\/possible_match$/;

/** Every confirmed match on this file. */
export function confirmedIn({ resolutions, checks }: Pick<CaseFile, "resolutions" | "checks">): Confirmed[] {
  return resolutions.flatMap((r) => {
    const [, requirementId, target = null, nth = "1"] = MATCH.exec(r.findingId) ?? [];
    if (!requirementId || r.outcome !== "same_person") return [];
    const seen = checks.filter((c) => c.requirementId === requirementId && c.target === target && c.checkedOn <= r.resolvedOn && hasNames(c));
    const named = (c: SourceCheck) => c.answer!.matches ?? [];
    // Several people on the list can have the same name, so use the start date of the entry that was compared. Older
    // resolutions don't have `sameAs` and identify the entry by its position in the last result.
    const lineId = r.findingId.split("/")[0];
    const entry = r.sameAs ? seen.flatMap(named).find((one) => nameId(lineId, one) === r.sameAs) : seen.at(-1) && named(seen.at(-1)!)[Number(nth) - 1];
    const having = entry ? seen.filter((c) => named(c).some((one) => fingerprintOf(one) === fingerprintOf(entry))) : seen;
    const seenOn = having[0]?.checkedOn ?? r.resolvedOn;
    return [{ requirementId, target, source: having.at(-1)?.source ?? "oig_exclusions", on: r.resolvedOn, seenOn, since: entry?.since ?? seenOn }];
  });
}

/**
 * The last day on which the person or organization on this item was confirmed to be on the list, on any file. Names
 * ruled out on or before that day no longer count, even after the match has ended. Empty if there was no confirmed
 * match.
 */
export function confirmedOn(files: CaseFile[], subject: Subject, { requirementId, target }: Pick<SourceCheck, "requirementId" | "target">): string {
  const person = requirementId === "exclusion" ? subject.npi : requirementId === "staff_exclusion" ? target : null;
  const isIt = (file: CaseFile, one: Confirmed) => {
    const { id, npi } = file.record.subject;
    if (person === null) return id === subject.id && one.requirementId === requirementId && one.target === target;
    return one.requirementId === "staff_exclusion" ? one.target === person : one.requirementId === "exclusion" && npi === person;
  };
  return files.flatMap((file) => confirmedIn(file).filter((one) => isIt(file, one)).map((one) => one.on)).sort().at(-1) ?? "";
}

/**
 * The names on an item that haven't been compared yet, starting with the first result that had one. Checking the list
 * again doesn't restart the deadline, and earlier results with only other people's names don't count.
 */
export function openNames({ id, findings, tries, atWork }: Pick<Line, "id" | "findings" | "tries" | "atWork">, who: string): { what: ListEntry; on: string }[] {
  const open = new Set(findings.filter((f) => f.kind === "possible_match" && !f.resolution).map((f) => f.sameAs));
  const said = [...tries.flatMap(({ answer, checkedOn: on }) => (answer ? namesIn(answer, who).map((what) => ({ what, on })) : [])), ...atWork];
  return said.filter(({ what }) => open.has(nameId(id, what))).sort((a, b) => a.on.localeCompare(b.on));
}

/** A period in which a license or Medicare agreement was not in effect. */
export interface Lapse {
  /** The first day of the lapse. Null once it is over. */
  since: string | null;
  /**
   * The day the plan learned that it is in effect again. This ends the lapse unless a board had taken the license away.
   */
  back: string | null;
  says: string;
  source: SourceId;
}

const ended = ({ expires }: SourceAnswer, on: string) => expires !== undefined && isDate(expires) && expires < on;

/**
 * Null if it was always in effect. An expired license is back when the source shows it as in effect with a later end
 * date. A license that a board took away needs a decision on the file, even if the board reinstates it. A facility with
 * a letter instead of a license doesn't need one, so only a license that was taken away counts.
 */
export function lapseOf({ requirement, tries, byLetter }: Pick<Line, "requirement" | "tries" | "byLetter">, today: string): Lapse | null {
  if (!MUST_BE_IN_EFFECT.has(requirement.id)) return null;
  const ranOut = (answer: SourceAnswer, on: string) => !byLetter && ended(answer, on);
  // A result without a status or end date is skipped, because "No record" doesn't show when the last license ended. It
  // also doesn't confirm a manual check that recorded "Revoked".
  const notInEffect = ({ answer, checkedOn }: SourceCheck) => (answer!.status !== undefined && rulesOut(answer!.status, byLetter)) || ranOut(answer!, checkedOn);
  const answers = tries.filter((c) => (confirmedFrom(c, tries) !== null || wrongFrom(c, tries, notInEffect) !== null) && (c.answer!.status !== undefined || c.answer!.expires !== undefined));
  let lapse = null as Lapse | null;
  let takenAway = "";
  for (const [i, check] of answers.entries()) {
    const { answer, checkedOn, source } = check;
    const { status, expires } = answer!;
    const stopped = status !== undefined && rulesOut(status, byLetter);
    // Only the last result can have expired since it was checked.
    const over = ranOut(answer!, i === answers.length - 1 ? today : checkedOn);
    if (stopped || over) {
      // A status counts from the day the plan learned of it, or from the second person's manual check. An end date
      // counts from the next day.
      if (stopped) takenAway = status.toLowerCase();
      lapse = { since: lapse?.since ?? (stopped ? wrongFrom(check, tries, notInEffect)! : addDays(expires!, 1)), back: null, says: `${requirement.title}: ${takenAway || "expired"}`, source };
    } else if (lapse && status !== undefined && !stopsWork(status)) {
      lapse = { ...lapse, since: takenAway ? lapse.since : null, back: lapse.back ?? confirmedFrom(check, tries) };
    }
  }
  return lapse;
}
