// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { normalizePersonName } from "../names";
import type { FindingKind, Subject } from "../types";

/**
 * How a finding is worded on the screen, and under which words it is stored. The finding about a different name is here
 * because the checks of documents and of answers both raise it.
 */

/**
 * What people settled, and what they asked an applicant, is stored under the words a problem had that day. So when it gets
 * better words, the ones it is stored under stay here in `was`. Without them, a new version would forget both.
 */
export type Text = string | { now: string; was: string };
export const shown = (text: Text) => (typeof text === "string" ? text : text.now);
export const stored = (text: Text) => (typeof text === "string" ? text : text.was);

/** `about` is what the problem is about, when that is more than its text says. `ownId` is for one that has to be found by its id. */
export type Add = (kind: FindingKind, title: Text, detail: Text, about?: unknown, ownId?: string) => void;
export type Value = (field: string) => string | null;

export const knownAs = (name: string, subject: Subject) => [subject.name, ...(subject.kind === "practitioner" ? subject.formerNames : [])].some((known) => normalizePersonName(known) === normalizePersonName(name) && normalizePersonName(name) !== "");

export function checkName(name: string, subject: Subject, source: string, add: Add) {
  if (!knownAs(name, subject)) add("mismatch", "Names differ", { now: `The ${source} shows ${name}. This file is for ${subject.name}. Confirm that they are the same provider.`, was: `The ${source} has ${name}. This file is for ${subject.name}. Confirm they are the same.` });
}
