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
 * Reads the evidence on a file and says what is true about it today. No AI, no database, no clock of its own:
 * the same file and the same date always give the same answer.
 */

/** A medical director cannot undo a vote of the committee alone, also when the decline was sent back, withdrawn or canceled. */
export const needsCommittee = (state: Evaluation) => state.route === "committee" || state.voted;

/** The questions to a colleague that nobody has answered or withdrawn. */
export const openQuestions = (state: Evaluation): Escalation[] => [...state.lines.flatMap((line) => line.escalation ?? []), ...state.leftover];

/** `ignoreAge` is for what follows from a file outside of it. Nobody may decide on a proof that is too old, but what it said has not gone away. */
export function evaluate(file: CaseFile, asOf: string, { ignoreAge = false } = {}): Evaluation {
  // A signed file always reads the way it did on the day it was signed.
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

/** What was confirmed on other files, each with its line on this one if there is one. */
function confirmedOnOthers(file: CaseFile, lines: Line[]) {
  // Who has sold has no line. A provider without one was not asked about yet, and neither was an owner this file does not name.
  return confirmedElsewhere(file).flatMap((one) => {
    const line = lines.find((l) => l.id === one.line);
    const [, owner] = one.line.split(":");
    if (!line && owner && sawSale(file, owner)) return [];
    return [{ ...one, here: line, source: SOURCE_NAMES[listOf(one, file)], name: line?.targetName ?? (owner ? "An owner" : file.record.subject.name) }];
  });
}
type ConfirmedOnOthers = ReturnType<typeof confirmedOnOthers>;

/** Why nobody can approve this file, in full sentences. Empty when nothing rules it out. */
function barredReasons(file: CaseFile, lines: Line[], elsewhere: ConfirmedOnOthers, today: string): string[] {
  const barred = lines.filter((line) => line.state === "barred");
  const here = barred.map((line) => {
    const source = SOURCE_NAMES[line.check!.source];
    const notInEffect = line.findings.find((f) => f.kind === "not_in_effect");
    return notInEffect
      ? `${notInEffect.title}, according to the ${source}.`
      : `${line.requirement.per === "owner" || line.requirement.per === "staff" ? line.targetName : file.record.subject.name} is on the ${source}, confirmed by Social Security number.`;
  });
  // Confirmed on another file. It counts at every place where they work, whatever anybody settles on this file.
  const alreadyHere = new Set(barred.map((line) => line.target));
  return [
    ...here,
    ...staffOf(file).filter((s) => s.excluded && !hasLeft(s, today) && !alreadyHere.has(s.id)).map((s) => `${s.name} is on the ${SOURCE_NAMES.oig_exclusions}. This was confirmed on another file.`),
    ...elsewhere.filter(({ on, here }) => here?.state !== "barred" && !isOver(on, here)).map((one) => `${one.name} is on the ${one.source}. This was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`),
  ];
}

/** Why the committee has to decide, in full sentences. Without a reason, a medical director can. */
function committeeReasons(file: CaseFile, findings: Finding[], elsewhere: ConfirmedOnOthers): string[] {
  return [
    ...(file.record.subject.kind === "organization" ? ["The committee decides on every facility."] : []),
    // If a source was only down last month and is clean today, there is nothing for a committee to weigh.
    ...(file.record.reason === "monitoring" && findings.length > 0 ? ["The committee decides on new findings about approved providers."] : []),
    ...elsewhere.map((one) => `A match on the ${one.source} was confirmed on ${whichFile(one)} on ${longDate(one.on)}.`),
    ...findings
      .filter((f) => NEEDS_COMMITTEE[f.kind] || f.resolution?.outcome === "for_committee" || f.resolution?.outcome === "same_person")
      .map((f) => `${f.title}.`),
  ];
}

/** An open question to a colleague keeps a file from being ready, also when nothing else is left to do. */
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
