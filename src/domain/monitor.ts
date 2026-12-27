// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { evaluate } from "./evaluate";
import { stillRuledOut } from "./evaluate/confirmed";
import type { Evaluation, Finding } from "./evaluate/line";
import { fingerprintOf } from "./hash";
import { REQUIREMENTS, isFor } from "./policy";
import { confirmedOn } from "./stops";
import type { CaseDocument, CaseFile, Person, SourceCheck, SourceId, Subject } from "./types";

/** Monthly monitoring of every provider in the network. */

export const MONITORING_DAYS = 30;

export const mayRunMonitoring = (person: Person) => person.role === "coordinator" || person.role === "compliance";

/** The last full approval. A file opened by monthly monitoring only has the items that monitoring found. */
export const lastReview = (files: CaseFile[]) => files.filter((file) => file.decision?.outcome === "approved" && file.record.reason !== "monitoring").at(-1) ?? null;

/**
 * Letters that replace a state license, from the file on which the committee accepted them. Monthly monitoring needs
 * them, because a state that never licensed the facility has no record of it.
 */
export function lettersFor(subject: Subject, files: CaseFile[]): { file: CaseFile; letters: CaseDocument[] } | null {
  const file = lastReview(files.filter((one) => one.record.subject.id === subject.id));
  const letters = file ? evaluate(file, file.decision!.decidedOn).lines.filter((line) => line.byLetter).flatMap((line) => line.documents) : [];
  return file && letters.length > 0 ? { file, letters } : null;
}

export interface MonthlyQuestion {
  requirementId: string;
  target: string | null;
  source: SourceId;
}

/**
 * What to check for one provider. If the app has a full review, use the same sources, because a tribal clinic's doctor
 * may be licensed in Texas. Otherwise, work it out from the profile.
 */
export function monthlyQuestions(subject: Subject, fullReview: Evaluation | null): MonthlyQuestion[] {
  // Staff change between full reviews, so use today's roster.
  const staff = staffQuestions(subject, () => true);
  if (fullReview) {
    const asked = fullReview.lines
      .filter((line) => line.requirement.monthly && line.source && line.requirement.per !== "staff")
      .map((line) => ({ requirementId: line.requirement.id, target: line.target, source: line.source! }));
    return [...asked, ...staff];
  }
  const rest = REQUIREMENTS.filter((r) => r.monthly && r.source && r.per !== "staff" && isFor(r, subject)).flatMap((r) => {
    const targets =
      r.per === "location" ? subject.locations.map((l) => ({ id: l.id, state: l.state }))
      : r.per === "owner" && subject.kind === "organization" ? subject.owners.map((o) => ({ id: o.id, state: "OK" }))
      : [{ id: null, state: "OK" }];
    return targets.map((t) => ({ requirementId: r.id, target: t.id, source: r.source!(subject, t.state) }));
  });
  return [...rest, ...staff];
}

/** The checks for people on a roster. Anyone who is in the network themselves is checked separately. */
export const staffQuestions = (subject: Subject, wanted: (npi: string) => boolean): MonthlyQuestion[] =>
  subject.kind !== "organization"
    ? []
    : REQUIREMENTS.filter((r) => r.per === "staff").flatMap((r) =>
        subject.staff.filter((s) => !s.own && s.leftOn === null && wanted(s.id)).map((s) => ({ requirementId: r.id, target: s.id, source: r.source!(subject, "OK") })),
      );

export interface Hit {
  check: SourceCheck;
  finding: Finding;
}

/**
 * Finds what a person has to review in this month's results. The results go through the same rules as a file, so
 * anything that would stop an approval is found here too. Issues that were resolved before don't come back: a problem
 * that was accepted in an approval, or a name that was ruled out. A confirmed excluded person always comes back,
 * because a hospital can hire them again, and because an earlier comparison may have wrongly ruled them out. The date
 * of an action doesn't matter, because boards report late.
 */
export function readMonth(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string): { fresh: Hit[]; cleared: Hit[] } {
  const theirs = files.filter((file) => file.record.subject.id === subject.id);
  const month: CaseFile = {
    record: { id: "month", reason: "monitoring", receivedOn: today, assignedTo: "", subject },
    documents: lettersFor(subject, theirs)?.letters ?? [], readings: [], checks, reviews: [], resolutions: [], requests: [], escalations: [], proposedDeclines: [], decision: null,
  };
  const settled = theirs.flatMap((file) => [
    ...evaluate(file, today).findings.flatMap((f) => (f.resolution ? [{ ...f.resolution, sameAs: f.sameAs, approved: file.decision?.outcome === "approved" }] : [])),
    // A resolution counts even if the file no longer shows the finding.
    ...file.resolutions.map((r) => ({ ...r, approved: false })),
  ]);
  const isKnown = ({ check, finding }: Hit) => {
    if (finding.kind !== "possible_match") return settled.some((r) => r.approved && r.sameAs === finding.sameAs);
    const last = confirmedOn(files, subject, check);
    return settled.some((r) => r.outcome === "not_the_same_person" && r.sameAs === finding.sameAs && stillRuledOut(r.resolvedOn, last));
  };
  const hits = evaluate(month, today).lines.flatMap((line) => line.findings.map((finding) => ({ check: line.check!, finding })));
  return {
    fresh: hits.filter((hit) => !isKnown(hit)),
    cleared: hits.filter((hit) => isKnown(hit) && hit.finding.kind === "possible_match"),
  };
}

export const describeHit = ({ finding }: Hit) => `${finding.title}. ${finding.detail}`;

const lineFor = (check: SourceCheck, open: Evaluation) => open.lines.find((l) => l.requirement.id === check.requirementId && l.target === check.target);
/** True if this result differs from the one on the file. */
export const isNews = (check: SourceCheck, open: Evaluation) => fingerprintOf(lineFor(check, open)?.check?.answer) !== fingerprintOf(check.answer);

/** A match that was confirmed on the file of an organization where the person works, and hasn't ended. */
const confirmedAtWork = (subject: Subject) => subject.confirmed?.find((one) => one.line === "exclusion" && one.place !== null && one.over === null) ?? null;

/**
 * Decides what this month's results mean for a provider: what is new, and which results go on the open file or on a new
 * one. `files` has the files of all providers, because a match can be confirmed on any of them.
 */
export function sortAnswers(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string) {
  const { fresh, cleared } = readMonth(subject, checks, files, today);
  const open = files.find((file) => file.record.subject.id === subject.id && !file.decision) ?? null;
  const says = open && evaluate(open, today);
  // The match was confirmed on the file of an organization where the person works. Their own file then needs a result
  // from the list too, with or without a match, because only the committee can end it.
  const atWork = confirmedAtWork(subject);
  const owed = atWork && !says?.lines.some((line) => line.requirement.id === "exclusion") ? checks.find((check) => check.requirementId === "exclusion") : undefined;
  const found = new Set([...fresh.map((hit) => hit.check), ...(owed ? [owed] : [])]);
  return { fresh, cleared, open, says, owedFor: owed ? atWork : null, needsPerson: found.size > 0, add: says ? newToFile(checks, found, says) : [...found] };
}

/**
 * The results to add to a file that is already open. `found` holds the ones that need a person.
 *
 * If the file has no item for such a result, it is added even if the source didn't respond, or nobody would check
 * again. A result that matches the file is only added when the file's check has expired. A result without problems is
 * added when an item is waiting for one: a license was renewed, a name was removed from a list, or a staff member
 * hadn't been checked yet.
 */
export function newToFile(checks: SourceCheck[], found: Set<SourceCheck>, open: Evaluation): SourceCheck[] {
  return checks.filter((check) => {
    const line = lineFor(check, open);
    if (!line) return found.has(check);
    if (check.outcome !== "answered") return false;
    /** The result differs from the file, or the file's check has expired and needs a newer one. */
    const isAwaited = isNews(check, open) || line.findings.some((f) => f.kind === "out_of_date");
    if (!found.has(check)) {
      if (!line.check) return line.requirement.per === "staff";
      // A clean result doesn't end a match that was confirmed on this file, except for people on a roster, see
      // `Staff.clearedOn`.
      return line.findings.length > 0 && (!line.confirmed || line.requirement.per === "staff") && isAwaited;
    }
    return isAwaited;
  });
}
