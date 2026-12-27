// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fingerprintOf } from "../hash";
import { REQUIREMENTS, type Requirement } from "../policy";
import type { CaseFile, Elsewhere, Staff, Subject } from "../types";
import { collectReported, nameId, namesIn, type ListEntry, type answersOn } from "./checks";
import type { Line } from "./line";

/** Matches on an exclusion list that somebody has confirmed or ruled out, on this file or on another one. */

/** Other files go on changing after this one is signed, so a signed file goes by what was known that day. */
export const subjectOf = (file: CaseFile) => (file.decision ? file.decision.evidence.record : file.record)?.subject;

export function staffOf(file: CaseFile): Staff[] {
  const subject = subjectOf(file);
  // Files signed before version 0.14 have no staff.
  return subject?.kind === "organization" ? (subject.staff ?? []) : [];
}

export const confirmedHere = (file: CaseFile, lineId: string, since = "") => file.resolutions.some((r) => r.findingId.startsWith(`${lineId}/`) && r.outcome === "same_person" && r.resolvedOn > since);
/** What was confirmed about this line on another file, or on any file if it is over. */
const confirmedBefore = (file: CaseFile, lineId: string): Elsewhere | null =>
  subjectOf(file)?.confirmed?.find((one) => one.line === lineId && (one.over !== null || one.place !== null || !confirmedHere(file, lineId))) ?? null;
/** What was confirmed on other files, and is not over. */
export const confirmedElsewhere = (file: CaseFile): Elsewhere[] => (subjectOf(file)?.confirmed ?? []).filter((one) => one.over === null && confirmedBefore(file, one.line) === one);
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

/** Whether somebody on this line was confirmed before, on another file or on a roster, and whether that is over. */
export function confirmationOf(file: CaseFile, requirement: Requirement, target: string | null, lineId: string) {
  const confirmedOnce = confirmedBefore(file, lineId);
  const elsewhere = confirmedOnce?.over === null ? confirmedOnce : null;
  // Someone on a roster who was confirmed once, and for whom that is over.
  const onRoster = requirement.per === "staff" ? staffOf(file).find((s) => s.id === target) : undefined;
  const cleared = onRoster?.clearedOn ?? null;
  const isNew = (on: string) => (cleared !== null ? on > cleared : isNewAfter(confirmedOnce, on));
  return { confirmedOnce, elsewhere, onRoster, cleared, isNew, over: cleared ?? confirmedOnce?.over ?? null };
}
export type Confirmation = ReturnType<typeof confirmationOf>;

/**
 * Everything the sources have said about somebody that still has to be answered. `isOld` is for an answer that has a name
 * and is from before the day an earlier match was over.
 */
export function heardOn(file: CaseFile, requirement: Requirement, who: string, { check, everything }: Pick<ReturnType<typeof answersOn>, "check" | "everything">, { isNew, over }: Confirmation) {
  const isOld = over !== null && check?.answer != null && !isNew(check.checkedOn) && namesIn(check.answer, who).length > 0;
  const heard = check?.answer ? collectReported(check, everything.filter((c) => (c === check && !isOld) || isNew(c.checkedOn)), requirement, who) : null;
  const atWork = requirement.id === "exclusion" ? namedAtWork(subjectOf(file), file) : [];
  for (const { what, on, place } of atWork) if (heard && !heard.names.some((one) => fingerprintOf(one.what) === fingerprintOf(what))) heard.names.push({ what, lastOn: on, place });
  return { heard, atWork, isOld };
}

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
export const whichFile = ({ place }: Elsewhere) => (place === null ? "an earlier file for the same provider" : `the file of ${place}`);
export const listOf = ({ line }: Elsewhere, file: CaseFile) => REQUIREMENTS.find((r) => r.id === line.split(":")[0])!.source!(file.record.subject, "OK");

/** Only a look at the list from a later day says that this is over. It has nothing on them, or somebody has compared every name on it since and they are other people. */
export function isOver(on: string, line: Line | undefined): boolean {
  if (!line?.check?.answer || line.check.checkedOn <= on) return false;
  const names = line.findings.filter((f) => f.kind === "possible_match");
  return names.length > 0 ? names.every((f) => f.resolution?.outcome === "not_the_same_person") : line.check.answer.found === false;
}

export const hasLeft = (person: Staff, today: string) => person.leftOn !== null && person.leftOn <= today;
