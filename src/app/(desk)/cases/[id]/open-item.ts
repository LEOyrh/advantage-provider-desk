// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Evaluation, Line } from "@/domain/evaluate/line";
import { waitsFor } from "@/domain/remedy";
import type { Person } from "@/domain/types";

/** The item a person most likely came to see. */
const needs = (person: Person, line: Line) =>
  waitsFor(person, line) || (person.role !== "coordinator" && line.findings.length > 0);

/** Which item is open on the page: the one in the address, or else one with a question for this person, one that needs them, or the first. */
export const openItem = (lines: Evaluation["lines"], person: Person, asked: string | string[] | undefined): Line =>
  lines.find((line) => line.id === asked) ??
  lines.find((line) => line.escalation?.to === person.id) ??
  lines.find((line) => needs(person, line)) ??
  lines[0];

/** Once a coordinator is done with the open item, the next one that needs them. */
export const nextItem = (lines: Evaluation["lines"], person: Person, open: Line): Line | null =>
  person.role === "coordinator" && !needs(person, open) ? (lines.find((line) => needs(person, line)) ?? null) : null;
