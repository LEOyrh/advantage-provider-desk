// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, daysBetween, longDate } from "../dates";
import { CLOCK, NEEDS_COMMITTEE, SOURCE_NAMES } from "../policy";
import type { CaseFile, Escalation } from "../types";
import { confirmedElsewhere, hasLeft, isOver, listOf, staffOf, whichFile } from "./confirmed";
import { evaluateLine } from "./evaluate-line";
import type { Clock, Evaluation, Finding, Line, Stage } from "./line";
import { openRequest } from "./requests";
import { sawSale } from "./signed-form";
import { targetsFor } from "./targets";

/**
 * Works out the status of a file from its evidence. It uses no AI, no database and no clock, so the same file and date
 * always give the same result.
 */

/**
 * True if only the committee can decide. After the chair has signed a decline, this stays true even if the decline is
 * sent back, withdrawn or canceled, so a medical director can't undo the committee's vote.
 */
export const needsCommittee = (state: Evaluation) => state.route === "committee" || state.voted;

/** Questions to colleagues that haven't been answered or withdrawn. */
export const openQuestions = (state: Evaluation): Escalation[] => [...state.lines.flatMap((line) => line.escalation ?? []), ...state.leftover];

/**
 * Set `ignoreAge` to work out what a file means outside the file itself, such as for the directory. Nobody can decide
 * on an expired check, but what it showed still counts there.
 */
export function evaluate(file: CaseFile, asOf: string, { ignoreAge = false } = {}): Evaluation {
  // A signed file is always evaluated as of the day it was signed.
  const today = file.decision?.decidedOn ?? asOf;
  const lines = targetsFor(file, today).map((target) => evaluateLine(file, target, today, ignoreAge));
  const findings = lines.flatMap((line) => line.findings);

  const elsewhere = confirmedOnOthers(file, lines);
  const barred = barredReasons(file, lines, elsewhere, today);
  const routeReasons = committeeReasons(file, findings, elsewhere);
  const leftover = file.escalations.filter((e) => !e.reply && !lines.some((line) => line.id === e.lineId));
  const stage = stageOf(file, lines, barred, leftover);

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
    progress: { done: lines.filter(isDone).length, total: lines.length },
    unfinished: stage !== "decided" && stage !== "ready" && isUnfinished(file, lines, today),
    decision: file.decision,
  };
}

const isDone = (line: Line) => line.state === "done" || line.state === "barred";

/** Matches confirmed on other files, each with the item on this file it belongs to, if there is one. */
function confirmedOnOthers(file: CaseFile, lines: Line[]) {
  // An owner whose sale was proven has no item and is left out. Any other match without an item is kept, because the
  // source may not have been checked on this file yet, or the file may not name the owner.
  return confirmedElsewhere(file).flatMap((one) => {
    const line = lines.find((l) => l.id === one.line);
    const [, owner] = one.line.split(":");
    if (!line && owner && sawSale(file, owner)) return [];
    return [{ ...one, here: line, source: SOURCE_NAMES[listOf(one, file)], name: line?.targetName ?? (owner ? "An owner" : file.record.subject.name) }];
  });
}
type ConfirmedOnOthers = ReturnType<typeof confirmedOnOthers>;

/** Why this file can't be approved, in full sentences. Empty when nothing rules out approval. */
function barredReasons(file: CaseFile, lines: Line[], elsewhere: ConfirmedOnOthers, today: string): string[] {
  const barred = lines.filter((line) => line.state === "barred");
  const here = barred.map((line) => {
    const source = SOURCE_NAMES[line.check!.source];
    const notInEffect = line.findings.find((f) => f.kind === "not_in_effect");
    return notInEffect
      ? `${notInEffect.title}, according to the ${source}.`
      : `${line.requirement.per === "owner" || line.requirement.per === "staff" ? line.targetName : file.record.subject.name} is on the ${source}, confirmed by Social Security number.`;
  });
  // A match confirmed on another file counts everywhere the person works, no matter how this file's own issues are
  // resolved.
  const alreadyHere = new Set(barred.map((line) => line.target));
  return [
    ...here,
    ...staffOf(file).filter((s) => s.excluded && !hasLeft(s, today) && !alreadyHere.has(s.id)).map((s) => `${s.name} is on the ${SOURCE_NAMES.oig_exclusions}. This was confirmed on another file.`),
    ...elsewhere.filter(({ on, here }) => here?.state !== "barred" && !isOver(on, here)).map((one) => `${one.name} is on the ${one.source}. This was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`),
  ];
}

/** Why the committee has to decide, in full sentences. If there is no reason, a medical director can decide. */
function committeeReasons(file: CaseFile, findings: Finding[], elsewhere: ConfirmedOnOthers): string[] {
  return [
    ...(file.record.subject.kind === "organization" ? ["The committee decides on every facility."] : []),
    // If a source only failed to respond last month and shows no problem now, the committee has nothing to decide.
    ...(file.record.reason === "monitoring" && findings.length > 0 ? ["The committee decides on new findings about approved providers."] : []),
    ...elsewhere.map((one) => `A match on the ${one.source} was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`),
    ...findings
      .filter((f) => NEEDS_COMMITTEE[f.kind] || f.resolution?.outcome === "for_committee" || f.resolution?.outcome === "same_person")
      .map((f) => `${f.title}.`),
  ];
}

/** A file with an open question to a colleague isn't ready, even if everything else is done. */
function stageOf(file: CaseFile, lines: Line[], barred: string[], leftover: Escalation[]): Stage {
  const asked = leftover.length > 0 || lines.some((line) => line.escalation);
  return file.decision
    ? "decided"
    : !asked && (barred.length > 0 || lines.every(isDone))
      ? "ready"
      : asked || lines.some((line) => !["done", "barred", "with_applicant"].includes(line.state))
        ? "working"
        : "with_applicant";
}

/**
 * True when recredentialing is past due and the provider missed the deadline of a request. Delays by the plan don't
 * count.
 */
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

  // Use the first result for each item, so that checking a source again doesn't extend the deadline.
  const answeredOn = lines.flatMap((line) => line.tries.find((c) => c.outcome === "answered")?.checkedOn ?? []).sort().at(-1);
  return sooner(clock("Make a decision", addDays(answeredOn ?? completeOn, CLOCK.decideClean)), whole);
}
const sooner = (a: Clock, b: Clock) => (a.dueOn < b.dueOn ? a : b);

/** Everyone who worked on the file. None of them can decide it. */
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
