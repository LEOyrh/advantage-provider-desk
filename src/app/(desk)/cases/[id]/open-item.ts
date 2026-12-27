// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Evaluation, Line } from "@/domain/evaluate/line";
import { canActOn } from "@/domain/remedy";
import type { Person } from "@/domain/types";

/** True if this person can act on the item. For anyone except a coordinator, an item with an issue also counts. */
const needs = (person: Person, line: Line) =>
  canActOn(person, line) || (person.role !== "coordinator" && line.findings.length > 0);

/**
 * The item shown on the page. The one in the address comes first, then one with a question for this person, then one
 * that needs them, then the first item.
 */
export const openItem = (lines: Evaluation["lines"], person: Person, asked: string | string[] | undefined): Line =>
  lines.find((line) => line.id === asked) ??
  lines.find((line) => line.escalation?.to === person.id) ??
  lines.find((line) => needs(person, line)) ??
  lines[0];

/** The next item that needs this coordinator, once the current one doesn't. Otherwise null. */
export const nextItem = (lines: Evaluation["lines"], person: Person, open: Line): Line | null =>
  person.role === "coordinator" && !needs(person, open) ? (lines.find((line) => needs(person, line)) ?? null) : null;
