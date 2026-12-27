// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ValueState } from "@/server/scans";

/** A person looks at this value first, because the state board finds a license by its number. */
const REVIEW_FIRST = "license_number";

/**
 * The value that a person is asked about: the one they picked, which can be one that somebody already answered, or else the
 * next one without an answer. Null when nothing is left.
 */
export function valueToReview(values: ValueState[], picked: string | null): ValueState | null {
  const forPerson = values.filter((v) => v.standing !== "seen");
  const open = forPerson.filter((v) => !v.person);
  return forPerson.find((v) => v.field === picked) ?? open.find((v) => v.field === REVIEW_FIRST) ?? open[0] ?? null;
}
