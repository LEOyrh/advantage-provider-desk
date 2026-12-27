// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ApplicantRequest, CaseFile, FindingKind } from "../types";
import { last } from "./last";
import type { Evaluation, Finding, Line } from "./line";

/** What the applicant was asked to send, and which requests are still open. */

/**
 * Identifies a problem so that a request can still find it months later. A finding's ID isn't enough, because its
 * number changes when another problem comes or goes. A problem that only new evidence can fix occurs once per item, so
 * its ID works. Other problems use the title, because a different name, amount or month is still the same question. A
 * yes about discipline on a newer form can be about something else, so the form is included.
 */
export const problemOf = (f: Finding) => (f.settledBy.length > 0 ? `${f.lineId}/${f.kind}/${SEVERAL.includes(f.kind) ? f.sameAs : f.storedAs}${f.form ? `/${f.form}` : ""}` : f.id);
/** Several of these can have the same title, so each is identified by its content. */
const SEVERAL: FindingKind[] = ["changed", "taken_back", "owner_gone"];
export const isAbout = (request: ApplicantRequest, finding: Finding) => !request.about || request.about.includes(problemOf(finding));
/** True if this request covers all of these findings. A problem that appeared later isn't covered. */
export const wasAskedFor = (request: ApplicantRequest | null, findings: Finding[]) => request !== null && findings.every((f) => isAbout(request, f));

export const hasKind = (problem: string, kind: FindingKind) => problem.split("/").includes(kind);

/**
 * True if something this request was about may still be open. A problem can be hidden for a while, because an expired
 * check doesn't show whose name it has. A hidden problem therefore counts as open while anything else could be hiding
 * it. Unreadable documents are never hidden.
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

/**
 * The request on this item that still needs a response. Null once the problem is resolved another way, for example by a
 * new result from the source.
 */
export function awaitedOn(file: CaseFile, line: Pick<Line, "requirement" | "target" | "findings">): ApplicantRequest | null {
  const request = openRequest(file, line.requirement.id, line.target);
  return request && stillOpen(request, line) ? request : null;
}

/** Every request that the applicant still has to answer. */
export const awaited = (file: CaseFile, { lines }: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const waiting = lines.map((line) => awaitedOn(file, line)?.id);
  return file.requests.filter((r) => waiting.includes(r.id));
};

/** Requests that are no longer needed but don't have an end date yet. */
export const overNow = (file: CaseFile, state: Pick<Evaluation, "lines">): ApplicantRequest[] => {
  const still = awaited(file, state);
  return file.requests.filter((r) => !r.endedOn && unanswered(file, r.requirementId, r.target).includes(r) && !still.includes(r));
};

/** The latest request the applicant hasn't answered and that hasn't ended. */
export const openRequest = (file: CaseFile, requirementId: string, target: string | null) => last(unanswered(file, requirementId, target).filter((r) => !r.endedOn));

const unanswered = (file: CaseFile, requirementId: string, target: string | null) =>
  file.requests.filter((r) => r.requirementId === requirementId && r.target === target && !file.documents.some((d) => d.requestId === r.id));

/**
 * The request that a new document answers. It can be one that has ended, because the applicant may still have the page
 * open after a coordinator resolved the issue.
 */
export const requestFor = (file: CaseFile, requirementId: string, target: string | null) => openRequest(file, requirementId, target) ?? last(unanswered(file, requirementId, target));

/** Problems that only the applicant can fix by sending something. */
export const onlyTheirs = ({ findings, source }: Pick<Line, "findings" | "source">) =>
  findings.filter((f) => !f.resolution && (f.kind === "missing" || (!source && (f.kind === "expired" || f.kind === "out_of_date"))));
