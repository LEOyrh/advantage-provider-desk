// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Evaluation, Line } from "./evaluate";
import { sha256 } from "./hash";
import { RULES_VERSION } from "./policy";
import type { CaseFile, SourceCheck } from "./types";

/**
 * What a decision rests on, written down at the moment it is signed. The fingerprint stored with a decision is the
 * hash of exactly this record, so anyone can compute it again from what is stored and see whether it still matches.
 */

/** Data Bank answers are not copied. Their hash is, so a change would still show. */
const sealed = (line: Line): (Omit<SourceCheck, "answer"> & { answer: unknown }) | null =>
  line.check && line.requirement.restricted ? { ...line.check, answer: { sealed: sha256(line.check.answer) } } : line.check;

export const evidenceRecord = (file: CaseFile, state: Evaluation) => ({
  rules: RULES_VERSION,
  record: file.record,
  route: state.route,
  routeReasons: state.routeReasons,
  barred: state.barred,
  documents: file.documents.map(({ body, ...document }) => ({ ...document, text: sha256(body) })),
  lines: state.lines.map((line) => ({
    id: line.id,
    state: line.state,
    documents: [...line.documents, ...line.letters].map((d) => d.id),
    readings: line.readings,
    check: sealed(line),
    findings: line.findings.map(({ id, kind, title, detail, resolution }) => ({ id, kind, title, detail, resolution })),
    review: line.review,
  })),
});

export type EvidenceRecord = ReturnType<typeof evidenceRecord>;

export const evidenceHash = (record: EvidenceRecord) => sha256(record);

/**
 * Is a signed file still what was signed? The stored record has to give the stored hash, and the documents and Data
 * Bank answers it points to have to be unchanged.
 */
export function stillMatches(file: CaseFile): boolean {
  const { decision } = file;
  if (!decision || evidenceHash(decision.evidence) !== decision.evidenceHash) return false;
  const documents = decision.evidence.documents.every(({ id, text }) => sha256(file.documents.find((d) => d.id === id)?.body) === text);
  const answers = decision.evidence.lines.every(({ check }) => {
    const seal = (check?.answer as { sealed?: string } | null)?.sealed;
    return !seal || sha256(file.checks.find((c) => c.id === check!.id)?.answer) === seal;
  });
  return documents && answers;
}
