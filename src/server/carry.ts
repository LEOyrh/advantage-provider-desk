// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadSubjects } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { formsOn, ownersSaid, saidChanged, saidYes } from "@/domain/evaluate/signed-form";
import type { Known } from "@/domain/review";
import type { CaseDocument, CaseFile, Reading, SourceCheck, Subject } from "@/domain/types";

/**
 * Works out what carries over to a provider's next form or file: their answers, signed forms, documents and unresolved
 * problems.
 */

/** The newest signed form on a file, or null. Earlier forms are printed under it. */
export const formOn = (file: CaseFile): CaseDocument | null => formsOn(file).at(-1) ?? null;

export const isNewer = (one: CaseFile, than: CaseFile) => one.record.id !== than.record.id && (one.record.follows === than.record.id || one.record.receivedOn > than.record.receivedOn);

/**
 * The last full approval and every decline since. An approval of a file that monthly monitoring opened doesn't count as
 * a full review.
 */
function sinceLastApproval(files: CaseFile[]): { yes: CaseFile | null; nos: CaseFile[] } {
  const decided = files.filter((file) => file.decision).sort((a, b) => a.decision!.decidedOn.localeCompare(b.decision!.decidedOn) || a.decision!.seq! - b.decision!.seq!);
  const at = decided.findLastIndex(({ record, decision }) => decision!.outcome === "approved" && record.reason !== "monitoring");
  return { yes: decided[at] ?? null, nos: decided.slice(at + 1).filter((file) => file.decision!.outcome === "declined") };
}

/**
 * Only the fields shown on the form. This is sent to the browser, and the profile contains more than the provider may
 * read.
 */
const shownOf = (subject: Subject): Known["subject"] => {
  const { kind, npi, name } = subject;
  const locations = subject.locations.map((l) => ({ name: l.name, city: l.city, state: l.state }));
  if (subject.kind === "organization") return { kind: "organization", npi, name, locations, facilityType: subject.facilityType, ...(subject.operatedBy && { operatedBy: subject.operatedBy }) };
  const { formerNames, birthDate, profession, specialty } = subject;
  return { kind: kind as "practitioner", npi, name, locations, formerNames, birthDate, profession, specialty };
};

const once = (texts: string[]) => [...new Set(texts)];

/**
 * What the plan knows before the provider signs again: the current profile, and the answers on every form since the
 * last approval, including that one. A "yes" on any of these forms is kept even if a later form says "no". `now` is the
 * current profile, because a decided file keeps the profile from the day of its decision.
 */
export function knownFrom(file: CaseFile, files: CaseFile[], now: Subject): Known {
  const { yes, nos } = sinceLastApproval(files);
  const since = [...nos, ...(file.decision ? [] : [file])];
  // An approval copies the owners to the profile. After a decline, the owners named on the form are only on the form.
  const owners = file.decision?.outcome === "approved" ? (now.kind === "organization" ? now.owners : []) : ownersSaid(file);
  return {
    subject: shownOf(now),
    owners: owners.map(({ name, share }) => ({ name, share: String(share) })),
    saidYes: once([...(yes ? [yes] : []), ...since].flatMap(saidYes)),
    changes: once(since.flatMap(saidChanged)),
  };
}

/**
 * The forms signed since the last approval, newest first. The form of `file` always comes last, even if it is older,
 * because its work history isn't asked again. When the same recredentialing is signed a second time, it is the only
 * form.
 */
function signedBefore(file: CaseFile, files: CaseFile[]): CaseDocument[] {
  const { yes, nos } = sinceLastApproval(files);
  const later = [...(yes ? [yes] : []), ...nos].filter((one) => isNewer(one, file));
  return [...later.reverse(), file].flatMap((one) => formOn(one) ?? []);
}

export async function startOf(db: Db, ws: string, file: CaseFile): Promise<{ files: CaseFile[]; known: Known; before: CaseDocument[] }> {
  const { subject } = file.record;
  const files = (await loadFiles(db, ws)).filter((one) => one.record.subject.id === subject.id);
  const now = file.decision ? (await loadSubjects(db, ws)).get(subject.id)! : subject;
  return { files, known: knownFrom(file, files, now), before: signedBefore(file, files) };
}

/**
 * Data Bank results are left out. They stay on their file and may not be passed on, and the next check returns them
 * again (45 CFR 60.20).
 */
const isWrong = ({ requirement, findings }: Line) => !requirement.restricted && findings.some(({ kind, resolution }) => ["not_in_effect", "board_action"].includes(kind) || (kind === "possible_match" && !resolution));

/**
 * Copies of the source results that showed a problem, from every file declined since the last approval. Examples are a
 * suspension that has ended, or an exclusion match that no one has compared. They are copied regardless of their age,
 * because a person has to consider them before the next approval. Every source is checked again as well.
 */
export const stillWrong = (files: CaseFile[], to: string): SourceCheck[] =>
  sinceLastApproval(files)
    .nos.flatMap((file) => evaluate(file, file.decision!.decidedOn, { ignoreAge: true }).lines.filter(isWrong).flatMap((line) => line.tries))
    .filter((check) => check.outcome === "answered")
    .map((check) => ({ ...check, id: `${to}-${randomUUID().slice(0, 8)}`, copyOf: check.id }));

/**
 * Copies documents and their readings to another file of the same provider. Reviews aren't copied, because every item
 * is reviewed again.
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
