// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { normalizePersonName } from "../names";
import type { FindingKind, Subject } from "../types";

/**
 * The wording of findings, both as shown and as stored. `checkName` is here because the checks of documents and of
 * results both use it.
 */

/**
 * Resolutions and requests are stored with the wording a problem had that day. When the wording changes, the old one
 * stays in `was`, or a new version of the app wouldn't recognize what was stored.
 */
export type Text = string | { now: string; was: string };
export const shown = (text: Text) => (typeof text === "string" ? text : text.now);
export const stored = (text: Text) => (typeof text === "string" ? text : text.was);

/**
 * `about` identifies what the problem is about when the text isn't enough. `ownId` is for a problem that must be found
 * by its ID.
 */
export type Add = (kind: FindingKind, title: Text, detail: Text, about?: unknown, ownId?: string) => void;
export type Value = (field: string) => string | null;

export const knownAs = (name: string, subject: Subject) => [subject.name, ...(subject.kind === "practitioner" ? subject.formerNames : [])].some((known) => normalizePersonName(known) === normalizePersonName(name) && normalizePersonName(name) !== "");

export function checkName(name: string, subject: Subject, source: string, add: Add) {
  if (!knownAs(name, subject)) add("mismatch", "Names differ", { now: `The ${source} shows ${name}. This file is for ${subject.name}. Confirm that they are the same provider.`, was: `The ${source} has ${name}. This file is for ${subject.name}. Confirm they are the same.` });
}
