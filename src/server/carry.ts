// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import { evaluate, type Line } from "@/domain/evaluate";
import type { CaseDocument, CaseFile, Reading, SourceCheck } from "@/domain/types";

const isWrong = (line: Line) => line.findings.some(({ kind, resolution }) => ["not_in_effect", "board_action", "claims_history"].includes(kind) || (kind === "possible_match" && !resolution));

/**
 * What sources said that was wrong, on every file that ended with a no since the last yes. Somebody has to weigh it before
 * the next yes: a suspension that is over, or a name on the exclusion list that nobody has compared. These are copies.
 * Every source is asked again as well.
 */
export function stillWrong(files: CaseFile[], to: string): SourceCheck[] {
  const decided = files.flatMap((file) => (file.decision ? [{ file, ...file.decision }] : [])).sort((a, b) => (a.decidedOn < b.decidedOn ? -1 : a.decidedOn > b.decidedOn ? 1 : 0));
  const lastYes = decided.findLast((one) => one.outcome === "approved")?.decidedOn ?? "";
  return decided
    .filter((one) => one.outcome === "declined" && one.decidedOn >= lastYes)
    .flatMap(({ file, decidedOn }) => evaluate(file, decidedOn).lines.filter(isWrong).flatMap((line) => line.tries))
    .filter((check) => check.outcome === "answered")
    .map((check) => ({ ...check, id: `${to}-${randomUUID().slice(0, 8)}`, copyOf: check.id }));
}

/**
 * Copies of papers for another file of the same provider, with what was read from them. Reviews stay behind: somebody
 * looks at every line again.
 */
export function takeAlong(file: CaseFile, papers: CaseDocument[], to: string): { copyOf: Map<string, string>; documents: CaseDocument[]; readings: Reading[] } {
  const copyOf = new Map(papers.map((paper) => [paper.id, `${to}-${randomUUID().slice(0, 8)}`]));
  return {
    copyOf,
    documents: papers.map((paper) => ({ ...paper, id: copyOf.get(paper.id)!, requestId: null })),
    readings: file.readings.flatMap((r): Reading[] => {
      const documentId = copyOf.get(r.documentId);
      return documentId ? [{ ...r, id: randomUUID(), documentId, reader: r.reader === file.record.id ? to : r.reader }] : [];
    }),
  };
}
