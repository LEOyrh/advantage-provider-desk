// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isList, isNotAsked, usable } from "../fields";
import type { Requirement } from "../policy";
import type { CaseDocument, CaseFile, Location, Reading } from "../types";
import { last } from "./last";
import type { Line } from "./line";

/** Which documents belong to a line, what was read in them, and what a person still has to read. */

/** The documents that belong to this line. One about this exact location beats a general one. */
export function documentsFor(file: CaseFile, requirement: Requirement, target: string | null, location: Location | null) {
  const candidates = file.documents.filter(
    (doc) => requirement.documents.includes(doc.kind) && (doc.target === null || doc.target === target),
  );
  const byDay = [...candidates].sort((a, b) => a.receivedOn.localeCompare(b.receivedOn));
  // A certificate and a survey stand side by side. A newer copy replaces only its own kind.
  if (requirement.shape === "accreditation") return requirement.documents.flatMap((kind) => byDay.filter((doc) => doc.kind === kind).slice(-1));
  const stateOf = (doc: CaseDocument) => last(file.readings.filter((r) => r.documentId === doc.id && r.field === "license_state"))?.value;
  // Nobody knows yet which state a new copy is for. Until somebody has read it, it can be this one.
  const rank = (doc: CaseDocument) =>
    (location && requirement.id === "license" && (stateOf(doc) ?? location.state) === location.state ? 4 : 0) + (doc.target !== null ? 2 : 0);
  return byDay.sort((a, b) => rank(a) - rank(b)).slice(-1);
}

/** A correction is a new row, so the last reading of a field wins. Jobs and owners repeat, so all of them count. */
export function latestReadings(file: CaseFile, doc: CaseDocument, requirement: Requirement): Reading[] {
  const wanted = file.readings.filter((r) => r.documentId === doc.id && wantedFields(requirement, doc).includes(r.field));
  const repeated = wanted.filter((r) => isList(r.field));
  const single = new Map(wanted.filter((r) => !repeated.includes(r)).map((r) => [r.field, r]));
  return [...single.values(), ...repeated];
}

export function wantedFields(requirement: Requirement, doc: Pick<CaseDocument, "kind">): string[] {
  if (doc.kind === "survey_report") return ["survey_date", "survey_result"];
  if (doc.kind === "federal_tort_letter") return ["covered_employer", "coverage_basis"];
  if (doc.kind === "license_letter") return ["facility_name", "operator", "meets_standards"];
  return requirement.fields;
}

/** What a person still has to read in this document. */
export const unread = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) =>
  wantedFields(line.requirement, doc).filter((field) => {
    const found = line.readings.filter((r) => r.documentId === doc.id && r.field === field);
    return found.length === 0 || !found.every(usable);
  });

/** The questions that are not in this document. Nobody can read an answer to them, so the applicant has to send a complete form. */
export const notAsked = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) => unread(line, doc).filter((field) => isNotAsked(field, doc.body));

/** What a person can enter after looking at the document. A list has to be sent again. */
export const readable = (line: Pick<Line, "requirement" | "readings">, doc: CaseDocument) => unread(line, doc).filter((field) => !isList(field) && !isNotAsked(field, doc.body));
