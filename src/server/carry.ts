// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { CaseDocument, CaseFile, Reading } from "@/domain/types";

/**
 * Copies of papers for another file of the same provider, with what was read from them. Answers of sources and reviews
 * stay behind: every source is asked again, and somebody looks at every line again.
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
