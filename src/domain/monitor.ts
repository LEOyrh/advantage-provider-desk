// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { daysBetween } from "./dates";
import { evaluate, type Evaluation, type Finding } from "./evaluate";
import { fingerprintOf } from "./hash";
import { REQUIREMENTS, isFor } from "./policy";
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
 * hospital can hire them again. The date on an action plays no part, because boards report late.
 */
export function readMonth(subject: Subject, checks: SourceCheck[], files: CaseFile[], today: string): { fresh: Hit[]; cleared: Hit[] } {
  const month: CaseFile = {
    record: { id: "month", reason: "monitoring", receivedOn: today, assignedTo: "", subject },
    documents: [], readings: [], checks, reviews: [], resolutions: [], requests: [], escalations: [], decision: null,
  };
  const settled = new Set(
    files.flatMap((file) =>
      evaluate(file, today)
        .findings.filter((f) => f.resolution && f.resolution.outcome !== "same_person" && (file.decision?.outcome === "approved" || f.resolution.outcome === "not_the_same_person"))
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

const lineFor = (check: SourceCheck, open: Evaluation) => open.lines.find((l) => l.requirement.id === check.requirementId && l.target === check.target);
/** Is that anything else than what the file says already? */
export const isNews = (check: SourceCheck, open: Evaluation) => fingerprintOf(lineFor(check, open)?.check?.answer) !== fingerprintOf(check.answer);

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
    if (!found.has(check)) {
      if (!line.check) return line.requirement.per === "staff";
      return line.findings.length > 0 && !line.confirmed && (isNews(check, open) || line.findings.some((f) => f.kind === "out_of_date"));
    }
    const { maxAgeDays } = line.requirement;
    return isNews(check, open) || (maxAgeDays !== null && daysBetween(line.check!.checkedOn, check.checkedOn) > maxAgeDays);
  });
}
