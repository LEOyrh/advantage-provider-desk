// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHash } from "node:crypto";

/** Same content, same text. Postgres stores JSON with its keys in a different order, so keys are sorted first. */
const sorted = (_: string, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

export const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value ?? null, sorted)).digest("hex");

/** Short form, for telling two pieces of evidence apart inside one file. */
export const fingerprintOf = (value: unknown) => sha256(value).slice(0, 16);
