// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { evaluate } from "./evaluate";
import { stillRuledOut } from "./evaluate/confirmed";
import type { Evaluation, Finding } from "./evaluate/line";
import { fingerprintOf } from "./hash";
import { REQUIREMENTS, isFor } from "./policy";
import { confirmedOn } from "./stops";
import type { CaseDocument, CaseFile, Person, SourceCheck, SourceId, Subject } from "./types";

/** The monthly look at everyone already in the network. */

/** How long after one monthly run the next one is due. */
export const MONITORING_DAYS = 30;

export const mayRunMonitoring = (person: Person) => person.role === "coordinator" || person.role === "compliance";

/** The last time all of it was looked at. A file the monthly check opened holds only what it found. */
export const lastReview = (files: CaseFile[]) => files.filter((file) => file.decision?.outcome === "approved" && file.record.reason !== "monitoring").at(-1) ?? null;

/**
 * The letters that take the place of a state license, from the file on which the committee approved them. The monthly check
 * needs them, because a state that never licensed the facility has no record of it.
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
 * What to ask about one provider. If this system approved them, ask the same sources as in that full review: a tribal
 * clinic's doctor may be licensed in Texas. Otherwise work it out from the profile. A file the monthly check opened
 * itself holds only what it found, so it is never the list to go by.
 */
export function monthlyQuestions(subject: Subject, fullReview: Evaluation | null): MonthlyQuestion[] {
  // People come and go between two full reviews, so the roster of today is what counts.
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

/** What to ask about the people on a roster. Whoever is in the network is checked on their own, and everybody else here. */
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
 * What in this month's answers needs a person. The answers go through the same rules as a file, so whatever would stop
 * an approval is noticed here too. What people already settled does not come back: a problem that was weighed in an
 * approval, or a name that turned out to be someone else. Someone confirmed as excluded always comes back, because a
 * hospital can hire them again, and because somebody else may have thought before that it was not them. The date on an
 * action plays no part, because boards report late.
 */
export function readMonth(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string): { fresh: Hit[]; cleared: Hit[] } {
  const theirs = files.filter((file) => file.record.subject.id === subject.id);
  const month: CaseFile = {
    record: { id: "month", reason: "monitoring", receivedOn: today, assignedTo: "", subject },
    documents: lettersFor(subject, theirs)?.letters ?? [], readings: [], checks, reviews: [], resolutions: [], requests: [], escalations: [], proposedDeclines: [], decision: null,
  };
  const settled = theirs.flatMap((file) => [
    ...evaluate(file, today).findings.flatMap((f) => (f.resolution ? [{ ...f.resolution, sameAs: f.sameAs, approved: file.decision?.outcome === "approved" }] : [])),
    // What somebody said about a name counts whether or not the file still shows it.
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
/** Is that anything else than what the file says already? */
export const isNews = (check: SourceCheck, open: Evaluation) => fingerprintOf(lineFor(check, open)?.check?.answer) !== fingerprintOf(check.answer);

/** Confirmed on the file of a place where they work, and not over. */
const confirmedAtWork = (subject: Subject) => subject.confirmed?.find((one) => one.line === "exclusion" && one.place !== null && one.over === null) ?? null;

/**
 * What these answers mean for a provider: what is new, and what goes onto the file that is open, or onto one that has to be
 * opened for it. `files` are the files of everybody, because it can have been confirmed on any of them.
 */
export function sortAnswers(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string) {
  const { fresh, cleared } = readMonth(subject, checks, files, today);
  const open = files.find((file) => file.record.subject.id === subject.id && !file.decision) ?? null;
  const says = open && evaluate(open, today);
  // Somebody confirmed it on the file of a place where they work. What the list says about them has to be on a file of their
  // own then, clean or not, because nobody but the committee can end it.
  const atWork = confirmedAtWork(subject);
  const owed = atWork && !says?.lines.some((line) => line.requirement.id === "exclusion") ? checks.find((check) => check.requirementId === "exclusion") : undefined;
  const found = new Set([...fresh.map((hit) => hit.check), ...(owed ? [owed] : [])]);
  return { fresh, cleared, open, says, owedFor: owed ? atWork : null, needsPerson: found.size > 0, add: says ? newToFile(checks, found, says) : [...found] };
}

/**
 * What goes onto a file that is already open. `found` are the answers that need a person. One about something the file
 * has no line for goes on it even if the source was down, or nobody would ever ask again. One that says the same as the
 * file goes on it when that proof is too old. A clean answer goes on the line that waits for one: a license was renewed, a
 * name is gone from a list, or nobody had asked about someone on a roster yet.
 */
export function newToFile(checks: SourceCheck[], found: Set<SourceCheck>, open: Evaluation): SourceCheck[] {
  return checks.filter((check) => {
    const line = lineFor(check, open);
    if (!line) return found.has(check);
    if (check.outcome !== "answered") return false;
    /** It says something else, or the proof on the file is too old and it waits for a newer one that says the same. */
    const isAwaited = isNews(check, open) || line.findings.some((f) => f.kind === "out_of_date");
    if (!found.has(check)) {
      if (!line.check) return line.requirement.per === "staff";
      // For someone who was confirmed here a clean answer ends nothing. Someone on a roster is the exception, see `Staff.clearedOn`.
      return line.findings.length > 0 && (!line.confirmed || line.requirement.per === "staff") && isAwaited;
    }
    return isAwaited;
  });
}
