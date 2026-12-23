// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { evaluate, type Evaluation, type Finding } from "./evaluate";
import { fingerprintOf } from "./hash";
import { REQUIREMENTS } from "./policy";
import type { CaseFile, SourceCheck, SourceId, Subject } from "./types";

/** The monthly look at everyone already in the network. */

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
  if (fullReview) {
    return fullReview.lines
      .filter((line) => line.requirement.monthly && line.source)
      .map((line) => ({ requirementId: line.requirement.id, target: line.target, source: line.source! }));
  }
  return REQUIREMENTS.filter((r) => r.monthly && r.source && r.track === subject.kind).flatMap((r) => {
    const targets =
      r.per === "location" ? subject.locations.map((l) => ({ id: l.id, state: l.state }))
      : r.per === "owner" && subject.kind === "organization" ? subject.owners.map((o) => ({ id: o.id, state: "OK" }))
      : [{ id: null, state: "OK" }];
    return targets.map((t) => ({ requirementId: r.id, target: t.id, source: r.source!(subject, t.state) }));
  });
}

export interface Hit {
  check: SourceCheck;
  finding: Finding;
}

/**
 * What in this month's answers needs a person. The answers go through the same rules as a file, so whatever would stop
 * an approval is noticed here too. What people already settled does not come back: a problem that was weighed in an
 * approval, or a name that turned out to be someone else. The date on an action plays no part, because boards report late.
 */
export function readMonth(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string): { fresh: Hit[]; cleared: Hit[] } {
  const month: CaseFile = {
    record: { id: "month", reason: "monitoring", receivedOn: today, assignedTo: "", subject },
    documents: [], readings: [], checks, reviews: [], resolutions: [], requests: [], escalations: [], decision: null,
  };
  const settled = new Set(
    files.flatMap((file) =>
      evaluate(file, today)
        .findings.filter((f) => f.resolution && (file.decision?.outcome === "approved" || f.resolution.outcome === "not_the_same_person"))
        .map((f) => f.sameAs),
    ),
  );
  const hits = evaluate(month, today).lines.flatMap((line) => line.findings.map((finding) => ({ check: line.check!, finding })));
  return {
    fresh: hits.filter((hit) => !settled.has(hit.finding.sameAs)),
    cleared: hits.filter((hit) => settled.has(hit.finding.sameAs) && hit.finding.kind === "possible_match"),
  };
}

export const sayHit = ({ finding }: Hit) => `${finding.title}. ${finding.detail}`;

/** The answers a file that is already open does not have yet. A source that was down adds nothing to it. */
export function newToFile(checks: SourceCheck[], open: Evaluation): SourceCheck[] {
  return checks.filter((check) => {
    const line = open.lines.find((l) => l.requirement.id === check.requirementId && l.target === check.target);
    return check.outcome === "answered" && fingerprintOf(line?.check?.answer) !== fingerprintOf(check.answer);
  });
}
