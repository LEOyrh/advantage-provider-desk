// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Evaluation, Line } from "./evaluate/line";
import { sha256 } from "./hash";
import { RULES_VERSION } from "./policy";
import type { CaseFile, Escalation, Resolution, SourceCheck } from "./types";

/**
 * What a decision rests on, written down at the moment it is signed. The fingerprint stored with a decision is the
 * hash of exactly this record, so anyone can compute it again from what is stored and see whether it still matches.
 */

/** Data Bank answers are not copied, and neither is what people wrote to each other about one. Their hash is, so a change would still show. */
const seal = (check: SourceCheck) => ({ ...check, answer: { sealed: sha256(check.answer) } });
const sealed = (line: Line): (Omit<SourceCheck, "answer"> & { answer: unknown }) | null =>
  line.check && line.requirement.restricted ? seal(line.check) : line.check;
const sealWords = ({ question, reply, ...asked }: Escalation) => ({ ...asked, question: { sealed: sha256(question) }, reply: reply && { ...reply, says: { sealed: sha256(reply.says) } } });
const sealReason = (resolution: Resolution) => ({ ...resolution, reason: { sealed: sha256(resolution.reason) } });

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
    repeat: line.repeat,
    earlier: line.earlier.length > 0 ? line.earlier.map((check) => (line.requirement.restricted ? seal(check) : check)) : undefined,
    asked: file.escalations.filter((e) => e.lineId === line.id).map((e) => (line.requirement.restricted ? sealWords(e) : e)),
    findings: line.findings.map(({ id, kind, title, detail, resolution }) => ({ id, kind, title, detail, resolution: resolution && line.requirement.restricted ? sealReason(resolution) : resolution })),
    review: line.review,
  })),
});

export type EvidenceRecord = ReturnType<typeof evidenceRecord>;

export const evidenceHash = (record: EvidenceRecord) => sha256(record);

/**
 * Is a signed file still what was signed? The stored record has to give the stored hash, and every row it was made
 * from has to be there, unchanged.
 */
export function stillMatches(file: CaseFile): boolean {
  const { decision } = file;
  if (!decision || evidenceHash(decision.evidence) !== decision.evidenceHash) return false;
  const { documents, lines } = decision.evidence;
  const same = (signed: { id: string } | null, rows: { id: string }[]) => signed === null || sha256(signed) === sha256(rows.find((row) => row.id === signed.id));
  const isSealed = (check: { answer: unknown } | null) => (check?.answer as { sealed?: string } | null)?.sealed !== undefined;
  return (
    documents.every(({ id, text }) => sha256(file.documents.find((d) => d.id === id)?.body) === text) &&
    lines.every(
      ({ check, readings, findings, review, ...later }) =>
        same(check, isSealed(check) ? file.checks.map(seal) : file.checks) &&
        // Files signed before version 0.12 do not have these two.
        same(later.repeat ?? null, file.checks) &&
        // Only files of somebody who applied again have these.
        (later.earlier ?? []).every((one) => same(one, isSealed(one) ? file.checks.map(seal) : file.checks)) &&
        (later.asked ?? []).every((asked) => same(asked, typeof asked.question === "string" ? file.escalations : file.escalations.map(sealWords))) &&
        same(review, file.reviews) &&
        readings.every((reading) => same(reading, file.readings)) &&
        findings.every(({ resolution }) => same(resolution, typeof resolution?.reason === "object" ? file.resolutions.map(sealReason) : file.resolutions)),
    )
  );
}
