// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "../dates";
import { usable } from "../fields";
import { fingerprintOf } from "../hash";
import { LETTER_FOR_LICENSE, SETTLED_BY, type Requirement } from "../policy";
import type { CaseFile, SourceCheck } from "../types";
import { checkAnswer } from "./check-answer";
import { checkDocument, checkReadings, mayUseLetter } from "./check-document";
import { answersOn } from "./checks";
import { confirmationOf, confirmedHere, heardOn, whichFile, type Confirmation } from "./confirmed";
import type { Add } from "./finding-text";
import { findingsFrom, startProblems } from "./findings";
import { last } from "./last";
import type { Line } from "./line";
import { goodUntil, stateOf } from "./line-state";
import { documentsFor, latestReadings } from "./readings";
import { openRequest } from "./requests";
import type { Target } from "./targets";

/** Works out the status and the issues of one item on a given day. */

export function evaluateLine(file: CaseFile, { requirement, target, targetName, location, gone = false, needed = true }: Target, today: string, ignoreAge: boolean): Line {
  const id = target ? `${requirement.id}:${target}` : requirement.id;
  const { subject } = file.record;
  const maxAgeDays = ignoreAge ? null : requirement.maxAgeDays;

  // The documents and the values read from them.
  const documents = documentsFor(file, requirement, target, location);
  const letters = file.documents.filter((doc) => doc.kind === "explanation" && doc.target === id);
  const readings = documents.flatMap((doc) => latestReadings(file, doc, requirement));
  const value = (field: string) => readings.find((r) => r.field === field && usable(r))?.value ?? null;
  const byLetter = documents.at(-1)?.kind === "license_letter" && mayUseLetter(subject, LETTER_FOR_LICENSE);

  // The results from sources, and matches confirmed earlier.
  const answers = answersOn(file, requirement, target, { maxAgeDays, today, byLetter });
  const { checks, check } = answers;
  // If no document shows the state, use the source of the last check. A tribal clinic's doctor can be licensed in
  // another state, and one board can't correct what another board reported.
  const licenseState = value("license_state");
  const source = (licenseState === null && last(checks)?.source) || (requirement.source?.(subject, licenseState ?? location?.state ?? "OK") ?? null);
  const confirmation = confirmationOf(file, requirement, target, id);
  const { heard, atWork, isOld } = heardOn(file, requirement, targetName ?? subject.name, answers, confirmation);
  const confirmed = confirmedHere(file, id, confirmation.cleared ?? "");

  // Problems with the documents.
  const { problems, add } = startProblems();
  const needsDocument = needed && requirement.documents.length > 0 && file.record.reason !== "monitoring";
  if (needsDocument && documents.length === 0) {
    add("missing", `${requirement.title} is missing`, `We do not have this yet. ${requirement.asks}`);
  } else {
    if (needsDocument) checkReadings(requirement, documents, readings, add);
    if (problems.length === 0) checkDocument({ file, requirement, documents, value, readings, location, today }, add);
  }

  // Problems with the result.
  const documentIsGood = !problems.some((p) => !SETTLED_BY[p.kind]);
  // The plan keeps paying a provider during recredentialing, so a source result counts even before the documents are in
  // order. With `ignoreAge`, the evaluation is used outside this file, and the result always counts.
  const countsAlone = file.record.reason === "recredentialing" || ignoreAge;
  if (source && check && (documentIsGood || countsAlone)) {
    const copy = documentIsGood ? { value, documents } : { value: () => null, documents: [] };
    checkAnswer({ file, requirement, needed, maxAgeDays, heard, targetName, today, byLetter, ...answers, check, ...copy }, add);
  }
  if (!confirmed) checkAfterMatch(requirement, check, isOld, confirmation, add);

  // Resolutions and reviews, as long as they match the current evidence.
  const evidence = {
    documents: [...documents, ...letters].map((d) => d.id),
    readings: readings.map((r) => [r.id, r.field, r.value]),
    answer: check ? [check.outcome, check.answer] : null,
  };
  const fingerprint = fingerprintOf([evidence, check?.id ?? null]);
  const line: Omit<Line, "state" | "goodUntil"> = {
    id,
    requirement,
    target,
    targetName,
    gone,
    needed,
    documents,
    byLetter,
    letters,
    readings,
    source,
    check,
    repeat: answers.repeat,
    tries: checks,
    earlier: answers.earlier,
    atWork,
    hidden: answers.hidden,
    escalation: last(file.escalations.filter((e) => e.lineId === id && !e.reply)),
    findings: findingsFrom(problems, file, id, evidence, confirmation),
    fingerprint,
    review: last(file.reviews.filter((r) => r.lineId === id && r.fingerprint === fingerprint)),
    confirmed,
    elsewhere: confirmation.elsewhere,
    said: check?.answer && heard ? { ...check.answer, ...(check.answer.actions && { actions: heard.actions.map((one) => one.what) }) } : null,
  };
  const state = stateOf(line, openRequest(file, requirement.id, target));
  return { ...line, state, goodUntil: state === "done" ? goodUntil(requirement, check, value("attestation_date"), today) : null };
}

/**
 * Asks for a new check when a match was confirmed on another file or has ended, and the current result is from before
 * that.
 */
function checkAfterMatch(requirement: Requirement, check: SourceCheck | null, isOld: boolean, { elsewhere, over }: Confirmation, add: Add) {
  if (elsewhere && check?.answer && check.checkedOn <= elsewhere.on) {
    add("out_of_date", `${requirement.title}: confirmed on another file`, `A match on this list was confirmed on ${longDate(elsewhere.on)} on ${whichFile(elsewhere)}. This result is from ${longDate(check.checkedOn)}. A later check with no match is needed.`);
  }
  if (isOld) {
    add("out_of_date", `${requirement.title}: a new check is needed`, `An earlier match on this list ended on ${longDate(over!)}. This result is from ${longDate(check!.checkedOn)}, so it does not cover the time after that date. Check the list again.`);
  }
}
