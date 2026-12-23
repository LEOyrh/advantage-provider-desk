// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadSubjects } from "@/db/load";
import { evaluate, formsOn, ownersSaid, saidChanged, saidYes, type Line } from "@/domain/evaluate";
import type { Known } from "@/domain/review";
import type { CaseDocument, CaseFile, Reading, SourceCheck, Subject } from "@/domain/types";

/** What comes along to the next form and to the next file: what they said, what they signed, their papers, and what was wrong. */

/** The newest signed form on a file, if there is one. The ones before it are printed under it. */
export const formOn = (file: CaseFile): CaseDocument | null => formsOn(file).at(-1) ?? null;

export const isNewer = (one: CaseFile, than: CaseFile) => one.record.id !== than.record.id && (one.record.follows === than.record.id || one.record.receivedOn > than.record.receivedOn);

/** The last time everything was looked at and approved, and every file that ended with a no after that. A finding of the monthly check is no such look. */
function sinceLastYes(files: CaseFile[]): { yes: CaseFile | null; nos: CaseFile[] } {
  const on = (file: CaseFile) => file.decision!.decidedOn;
  const decided = files.filter((file) => file.decision).sort((a, b) => (on(a) < on(b) ? -1 : on(a) > on(b) ? 1 : 0));
  const yes = decided.findLast(({ record, decision }) => decision!.outcome === "approved" && record.reason !== "monitoring") ?? null;
  // The file that was approved has everything from the one it follows, also when both were decided on the same day.
  const isOver = (file: CaseFile) => yes !== null && (on(file) < on(yes) || file.record.id === yes.record.follows);
  return { yes, nos: decided.filter((file) => file.decision!.outcome === "declined" && !isOver(file)) };
}

/** Only what is on the form. The page sends this to the browser, and the profile has more in it than they may read. */
const shownOf = (subject: Subject): Known["subject"] => {
  const { kind, npi, name } = subject;
  const locations = subject.locations.map((l) => ({ name: l.name, city: l.city, state: l.state }));
  if (subject.kind === "organization") return { kind: "organization", npi, name, locations, facilityType: subject.facilityType };
  const { formerNames, birthDate, profession, specialty } = subject;
  return { kind: kind as "practitioner", npi, name, locations, formerNames, birthDate, profession, specialty };
};

const once = (texts: string[]) => [...new Set(texts)];

/**
 * What the plan knows before they sign: the profile of today, and what they said on every form since the last yes, that one
 * included. An answer that was yes on any of them is not gone because the one after it says no. `now` is the profile of
 * today, because a decided file keeps the one it was decided on.
 */
export function knownFrom(file: CaseFile, files: CaseFile[], now: Subject): Known {
  const { yes, nos } = sinceLastYes(files);
  const since = [...nos, ...(file.decision ? [] : [file])];
  // An approval has taken the owners over into the profile. After a no, only the form has the ones it named.
  const owners = file.decision?.outcome === "approved" ? (now.kind === "organization" ? now.owners : []) : ownersSaid(file);
  return {
    subject: shownOf(now),
    owners: owners.map(({ name, share }) => ({ name, share: String(share) })),
    saidYes: once([...(yes ? [yes] : []), ...since].flatMap(saidYes)),
    changes: once(since.flatMap(saidChanged)),
  };
}

/**
 * What somebody has signed since the last yes, newest first. The file they go on from comes last, also when it is older,
 * because nobody asks for the jobs on it twice. For a review that is signed once more, that is all there is.
 */
function signedBefore(file: CaseFile, files: CaseFile[]): CaseDocument[] {
  const { yes, nos } = sinceLastYes(files);
  const later = [...(yes ? [yes] : []), ...nos].filter((one) => isNewer(one, file));
  return [...later.reverse(), file].flatMap((one) => formOn(one) ?? []);
}

/** Everything the next form starts from. `files` is every file about the same provider, oldest first. */
export async function startOf(db: Db, ws: string, file: CaseFile): Promise<{ files: CaseFile[]; known: Known; before: CaseDocument[] }> {
  const { subject } = file.record;
  const files = (await loadFiles(db, ws)).filter((one) => one.record.subject.id === subject.id);
  const now = file.decision ? (await loadSubjects(db, ws)).get(subject.id)! : subject;
  return { files, known: knownFrom(file, files, now), before: signedBefore(file, files) };
}

/** A report in the Data Bank is not one of these. It stays there, nobody may pass it around, and the next answer has it again (45 CFR 60.20). */
const isWrong = ({ findings }: Line) => findings.some(({ kind, resolution }) => ["not_in_effect", "board_action"].includes(kind) || (kind === "possible_match" && !resolution));

/**
 * What sources said that was wrong, on every file that ended with a no since the last yes. Somebody has to weigh it before
 * the next yes: a suspension that is over, or a name on the exclusion list that nobody has compared. It does not matter how
 * old it was on the day of the decision. These are copies. Every source is asked again as well.
 */
export const stillWrong = (files: CaseFile[], to: string): SourceCheck[] =>
  sinceLastYes(files)
    .nos.flatMap((file) => evaluate(file, file.decision!.decidedOn, { ageless: true }).lines.filter(isWrong).flatMap((line) => line.tries))
    .filter((check) => check.outcome === "answered")
    .map((check) => ({ ...check, id: `${to}-${randomUUID().slice(0, 8)}`, copyOf: check.id }));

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
