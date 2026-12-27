// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths, monthIndex } from "./dates";
import { PLAN } from "./policy";

/**
 * Finds periods without a job. The application page uses it while the applicant types, and the rules use it again on
 * the signed form.
 */

export interface Gap {
  from: string;
  to: string;
  months: number;
}

/** Every gap in the last five years that is longer than the limit. */
export function findGaps(jobs: string[], receivedOn: string): Gap[] | "unreadable" {
  const end = receivedOn.slice(0, 7);
  const start = addMonths(receivedOn, -12 * PLAN.workHistoryYears).slice(0, 7);
  const spans: { from: string; to: string }[] = [];
  for (const job of jobs) {
    const match = /^(\d{4}-(?:0[1-9]|1[0-2])) to (\d{4}-(?:0[1-9]|1[0-2])|present)\b/i.exec(job);
    if (!match) return "unreadable";
    spans.push({ from: match[1], to: match[2].toLowerCase() === "present" ? end : match[2] });
  }
  spans.sort((a, b) => a.from.localeCompare(b.from));
  const gaps: Gap[] = [];
  let coveredTo = start;
  for (const span of [...spans, { from: end, to: end }]) {
    const months = monthIndex(span.from) - monthIndex(coveredTo);
    if (months > PLAN.longestUnexplainedGapMonths) gaps.push({ from: coveredTo, to: span.from, months });
    if (span.to > coveredTo) coveredTo = span.to;
  }
  return gaps;
}
