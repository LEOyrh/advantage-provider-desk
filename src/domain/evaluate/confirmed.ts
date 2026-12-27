// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fingerprintOf } from "../hash";
import { REQUIREMENTS, type Requirement } from "../policy";
import type { CaseFile, Elsewhere, Staff, Subject } from "../types";
import { collectReported, nameId, namesIn, type ListEntry, type answersOn } from "./checks";
import type { Line } from "./line";

/** Matches on an exclusion list that a person has confirmed or ruled out, on this file or another one. */

/** A signed file uses the record stored with its decision, because other files can change after the signature. */
export const subjectOf = (file: CaseFile) => (file.decision ? file.decision.evidence.record : file.record)?.subject;

export function staffOf(file: CaseFile): Staff[] {
  const subject = subjectOf(file);
  // Files signed before version 0.14 have no staff.
  return subject?.kind === "organization" ? (subject.staff ?? []) : [];
}

export const confirmedHere = (file: CaseFile, lineId: string, since = "") => file.resolutions.some((r) => r.findingId.startsWith(`${lineId}/`) && r.outcome === "same_person" && r.resolvedOn > since);
/**
 * The match confirmed for this item on another file. A match that has ended is returned for any file, including this
 * one.
 */
const confirmedBefore = (file: CaseFile, lineId: string): Elsewhere | null =>
  subjectOf(file)?.confirmed?.find((one) => one.line === lineId && (one.over !== null || one.place !== null || !confirmedHere(file, lineId))) ?? null;
/** Matches confirmed on other files that haven't ended. */
export const confirmedElsewhere = (file: CaseFile): Elsewhere[] => (subjectOf(file)?.confirmed ?? []).filter((one) => one.over === null && confirmedBefore(file, one.line) === one);
/**
 * True if a result from this day isn't covered by an earlier confirmation. The person who confirmed the match reviewed
 * every name up to that day, and so did the committee when it approved the provider again. A result from the day of
 * that approval counts as new, because it may have arrived after the decision.
 */
const isNewAfter = (one: Elsewhere | null | undefined, on: string) => !one || (one.over === null ? on > one.on : on >= one.over);
/**
 * True if ruling out a name still counts. It has to be later than the last confirmed match, and it then keeps counting
 * after the provider is approved again. Files and monthly monitoring both use this function. If they differed, one of
 * them could hold a provider over a name that the other never shows to anyone.
 */
export const stillRuledOut = (ruledOn: string, confirmedOn: string | null | undefined) => !confirmedOn || ruledOn > confirmedOn;

/** Finds an earlier confirmed match for this item, on another file or on a roster, and whether it has ended. */
export function confirmationOf(file: CaseFile, requirement: Requirement, target: string | null, lineId: string) {
  const confirmedOnce = confirmedBefore(file, lineId);
  const elsewhere = confirmedOnce?.over === null ? confirmedOnce : null;
  // A person on a roster whose confirmed match has ended.
  const onRoster = requirement.per === "staff" ? staffOf(file).find((s) => s.id === target) : undefined;
  const cleared = onRoster?.clearedOn ?? null;
  const isNew = (on: string) => (cleared !== null ? on > cleared : isNewAfter(confirmedOnce, on));
  return { confirmedOnce, elsewhere, onRoster, cleared, isNew, over: cleared ?? confirmedOnce?.over ?? null };
}
export type Confirmation = ReturnType<typeof confirmationOf>;

/**
 * Everything the sources reported about this person or organization that still needs a response. `isOld` is true when
 * the current result has a matching name but is from before an earlier match ended.
 */
export function heardOn(file: CaseFile, requirement: Requirement, who: string, { check, everything }: Pick<ReturnType<typeof answersOn>, "check" | "everything">, { isNew, over }: Confirmation) {
  const isOld = over !== null && check?.answer != null && !isNew(check.checkedOn) && namesIn(check.answer, who).length > 0;
  const heard = check?.answer ? collectReported(check, everything.filter((c) => (c === check && !isOld) || isNew(c.checkedOn)), requirement, who) : null;
  const atWork = requirement.id === "exclusion" ? namedAtWork(subjectOf(file), file) : [];
  for (const { what, on, place } of atWork) if (heard && !heard.names.some((one) => fingerprintOf(one.what) === fingerprintOf(what))) heard.names.push({ what, lastOn: on, place });
  return { heard, atWork, isOld };
}

/**
 * Matching names found while checking the places where this person works, newest first. Names that were ruled out there
 * or on the person's own file are left out. A file keeps showing the names that were resolved on it.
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
export const whichFile = ({ place }: Elsewhere) => (place === null ? "an earlier file for the same provider" : `the file of ${place}`);
export const listOf = ({ line }: Elsewhere, file: CaseFile) => REQUIREMENTS.find((r) => r.id === line.split(":")[0])!.source!(file.record.subject, "OK");

/**
 * True if a later check shows that this match has ended. Either the list no longer has the name, or a person has
 * compared every name on it and ruled them all out.
 */
export function isOver(on: string, line: Line | undefined): boolean {
  if (!line?.check?.answer || line.check.checkedOn <= on) return false;
  const names = line.findings.filter((f) => f.kind === "possible_match");
  return names.length > 0 ? names.every((f) => f.resolution?.outcome === "not_the_same_person") : line.check.answer.found === false;
}

export const hasLeft = (person: Staff, today: string) => person.leftOn !== null && person.leftOn <= today;
