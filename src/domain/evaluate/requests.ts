// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ApplicantRequest, CaseFile, FindingKind } from "../types";
import { last } from "./last";
import type { Evaluation, Finding, Line } from "./line";

/** What the applicant was asked for, and whether it is still open. */

/**
 * Which problem this is, for a request that has to find it again months later. The number in an id says where a problem
 * stands, and that changes when another one comes or goes. What only new evidence can fix is there once on a line, so there
 * the id is right. The rest goes by its title: a name that differs, cover that is too low or a gap is the same question
 * whatever name, amount or month comes next. A yes about discipline on a newer form can be about something else.
 */
export const problemOf = (f: Finding) => (f.settledBy.length > 0 ? `${f.lineId}/${f.kind}/${SEVERAL.includes(f.kind) ? f.sameAs : f.storedAs}${f.form ? `/${f.form}` : ""}` : f.id);
/** More than one of these can have the same title, and each is a question of its own. */
const SEVERAL: FindingKind[] = ["changed", "taken_back", "owner_gone"];
export const isAbout = (request: ApplicantRequest, finding: Finding) => !request.about || request.about.includes(problemOf(finding));
/** Were they asked for all of this, or did some of it go wrong after that? */
export const wasAskedFor = (request: ApplicantRequest | null, findings: Finding[]) => request !== null && findings.every((f) => isAbout(request, f));

export const hasKind = (problem: string, kind: FindingKind) => problem.split("/").includes(kind);

/**
 * Is anything open that this request was about? A problem can be there without showing: while an answer is too old, nobody
 * says whose name is in it. So one that does not show is open for as long as something may hide it. Nothing hides a paper
 * that nobody can read.
 */
function stillOpen(request: ApplicantRequest, { findings }: Pick<Line, "findings">): boolean {
  const open = findings.filter((f) => !f.resolution);
  if (!request.about) return open.length > 0;
  return request.about.some((problem) => {
    const shown = findings.filter((f) => problemOf(f) === problem);
    if (shown.length > 0) return shown.some((f) => !f.resolution);
    return !hasKind(problem, "unreadable") && open.some((f) => f.settledBy.length === 0);
  });
}

/** The request on a line that still waits for an answer. There is none once what it was about is settled, as after a source has said that all is fine. */
export function awaitedOn(file: CaseFile, line: Pick<Line, "requirement" | "target" | "findings">): ApplicantRequest | null {
  const request = openRequest(file, line.requirement.id, line.target);
  return request && stillOpen(request, line) ? request : null;
}

/** What the applicant still has to send, of everything they were asked for. */
export const awaited = (file: CaseFile, { lines }: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const waiting = lines.map((line) => awaitedOn(file, line)?.id);
  return file.requests.filter((r) => waiting.includes(r.id));
};

/** The requests that are over now, and that nobody has written an end to yet. */
export const overNow = (file: CaseFile, state: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const still = awaited(file, state);
  return file.requests.filter((r) => !r.endedOn && unanswered(file, r.requirementId, r.target).includes(r) && !still.includes(r));
};

/** A request the applicant has not answered yet, and that was not over at any time since. */
export const openRequest = (file: CaseFile, requirementId: string, target: string | null) => last(unanswered(file, requirementId, target).filter((r) => !r.endedOn));

const unanswered = (file: CaseFile, requirementId: string, target: string | null) =>
  file.requests.filter((r) => r.requirementId === requirementId && r.target === target && !file.documents.some((d) => d.requestId === r.id));

/** What a paper that comes in now is an answer to. Somebody can still have the page open when a colleague settles the question without them. */
export const requestFor = (file: CaseFile, requirementId: string, target: string | null) => openRequest(file, requirementId, target) ?? last(unanswered(file, requirementId, target));

/** What nobody but the applicant can send. */
export const onlyTheirs = ({ findings, source }: Pick<Line, "findings" | "source">) =>
  findings.filter((f) => !f.resolution && (f.kind === "missing" || (!source && (f.kind === "expired" || f.kind === "out_of_date"))));
