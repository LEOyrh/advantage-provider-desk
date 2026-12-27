// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHash } from "node:crypto";

/**
 * Sorts the keys, because Postgres can return JSON with its keys in a different order. The same content then always
 * gives the same text.
 */
const sorted = (_: string, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

export const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value ?? null, sorted)).digest("hex");

/** A shorter hash, for telling pieces of evidence apart within one file. */
export const fingerprintOf = (value: unknown) => sha256(value).slice(0, 16);
