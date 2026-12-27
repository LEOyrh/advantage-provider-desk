// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ValueState } from "@/server/scans";

/** Ask for this value first, because the state board looks up a license by its number. */
const REVIEW_FIRST = "license_number";

/**
 * The value to ask a person about: the one they selected, even if it already has an answer, or else the next open one.
 * Null when nothing is left.
 */
export function valueToReview(values: ValueState[], picked: string | null): ValueState | null {
  const forPerson = values.filter((v) => v.standing !== "seen");
  const open = forPerson.filter((v) => !v.person);
  return forPerson.find((v) => v.field === picked) ?? open.find((v) => v.field === REVIEW_FIRST) ?? open[0] ?? null;
}
