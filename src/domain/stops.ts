// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate } from "./dates";
import { confirmedFrom, nameId, namesIn, rulesOut, stopsWork, wrongFrom, type ListEntry } from "./evaluate/checks";
import type { Line } from "./evaluate/line";
import { fingerprintOf } from "./hash";
import { MUST_BE_IN_EFFECT } from "./policy";
import type { CaseFile, SourceAnswer, SourceCheck, SourceId, Subject } from "./types";

/**
 * What keeps a provider from being paid or found. A proof on a file gets too old to decide on after a month or four, and
 * then it is asked for again. A stop does not get old. So it is read here from what people and sources have said, whatever
 * became of the proof since. And every stop has an end: somebody decides, or a source shows that it is over.
 */

/** Somebody compared the number, and it is them. */
export interface Confirmed {
  requirementId: string;
  /** An owner, or someone on a roster. Null when it is about the provider. */
  target: string | null;
  source: SourceId;
  /** The day somebody confirmed it. */
  on: string;
  /** The day the plan first saw this very name there, and not only a namesake. */
  seenOn: string;
  /** The first day on the list, which can be long before that. */
  since: string;
}

const hasNames = ({ answer }: SourceCheck) => answer !== null && (answer.found || (answer.matches?.length ?? 0) > 0);

/** The way evaluate/findings.ts writes the id of a match: the requirement, whom it is about, and which one if there are several. */
const MATCH = /^(\w+)(?::(.+?))?(?:\/(\d+))?\/possible_match$/;

/** Everybody who was compared with somebody on a list and turned out to be them. */
export function confirmedIn({ resolutions, checks }: Pick<CaseFile, "resolutions" | "checks">): Confirmed[] {
  return resolutions.flatMap((r) => {
    const [, requirementId, target = null, nth = "1"] = MATCH.exec(r.findingId) ?? [];
    if (!requirementId || r.outcome !== "same_person") return [];
    const seen = checks.filter((c) => c.requirementId === requirementId && c.target === target && c.checkedOn <= r.resolvedOn && hasNames(c));
    const named = (c: SourceCheck) => c.answer!.matches ?? [];
    // Several people on the list can have the name. Only the one who was compared says since when. Older rows say which one
    // it was by its place in the last answer.
    const lineId = r.findingId.split("/")[0];
    const entry = r.sameAs ? seen.flatMap(named).find((one) => nameId(lineId, one) === r.sameAs) : seen.at(-1) && named(seen.at(-1)!)[Number(nth) - 1];
    const having = entry ? seen.filter((c) => named(c).some((one) => fingerprintOf(one) === fingerprintOf(entry))) : seen;
    const seenOn = having[0]?.checkedOn ?? r.resolvedOn;
    return [{ requirementId, target, source: having.at(-1)?.source ?? "oig_exclusions", on: r.resolvedOn, seenOn, since: entry?.since ?? seenOn }];
  });
}

/**
 * The last day on which somebody confirmed on any file that whoever this line is about is on the list. What anybody had
 * compared until then does not count any more, not even once it is over. Empty if it never happened.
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
 * The names on a line that nobody has compared yet, starting with the first answer that had one. Checking the list again
 * does not restart the time, and days with only somebody else's name do not count.
 */
export function openNames({ id, findings, tries, atWork }: Pick<Line, "id" | "findings" | "tries" | "atWork">, who: string): { what: ListEntry; on: string }[] {
  const open = new Set(findings.filter((f) => f.kind === "possible_match" && !f.resolution).map((f) => f.sameAs));
  const said = [...tries.flatMap(({ answer, checkedOn: on }) => (answer ? namesIn(answer, who).map((what) => ({ what, on })) : [])), ...atWork];
  return said.filter(({ what }) => open.has(nameId(id, what))).sort((a, b) => a.on.localeCompare(b.on));
}

/** A license or an agreement that was not in effect at some time. */
export interface Lapse {
  /** Since when. Null once it is over. */
  since: string | null;
  /** The day we heard that it is in effect again. That ends a lapse only if no board had taken it away. */
  back: string | null;
  says: string;
  source: SourceId;
}

const ended = ({ expires }: SourceAnswer, on: string) => expires !== undefined && isDate(expires) && expires < on;

/**
 * Null if it always was in effect. One that ran out is back when the source shows a later end. One that a board took away
 * stays away until somebody has decided the file, even if the board gives it back. A facility with a letter in place of a
 * license does without one, so only a license that was taken away counts there.
 */
export function lapseOf({ requirement, tries, byLetter }: Pick<Line, "requirement" | "tries" | "byLetter">, today: string): Lapse | null {
  if (!MUST_BE_IN_EFFECT.has(requirement.id)) return null;
  const ranOut = (answer: SourceAnswer, on: string) => !byLetter && ended(answer, on);
  // "No record" says nothing about how long the last license was good for, and it confirms nobody who wrote down "Revoked".
  const notInEffect = ({ answer, checkedOn }: SourceCheck) => (answer!.status !== undefined && rulesOut(answer!.status, byLetter)) || ranOut(answer!, checkedOn);
  const answers = tries.filter((c) => (confirmedFrom(c, tries) !== null || wrongFrom(c, tries, notInEffect) !== null) && (c.answer!.status !== undefined || c.answer!.expires !== undefined));
  let lapse = null as Lapse | null;
  let takenAway = "";
  for (const [i, check] of answers.entries()) {
    const { answer, checkedOn, source } = check;
    const { status, expires } = answer!;
    const stopped = status !== undefined && rulesOut(status, byLetter);
    // The last answer is the only one that can have run out since.
    const over = ranOut(answer!, i === answers.length - 1 ? today : checkedOn);
    if (stopped || over) {
      // A status counts from the day we heard of it, or from the second of two people, and an end date from the day after.
      if (stopped) takenAway = status.toLowerCase();
      lapse = { since: lapse?.since ?? (stopped ? wrongFrom(check, tries, notInEffect)! : addDays(expires!, 1)), back: null, says: `${requirement.title}: ${takenAway || "expired"}`, source };
    } else if (lapse && status !== undefined && !stopsWork(status)) {
      lapse = { ...lapse, since: takenAway ? lapse.since : null, back: lapse.back ?? confirmedFrom(check, tries) };
    }
  }
  return lapse;
}
