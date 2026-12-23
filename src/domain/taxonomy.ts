// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Subject } from "./types";

/**
 * The national codes for kinds of providers (NUCC Health Care Provider Taxonomy, version 26.1). The directory has to use
 * them, because "Cardiology" is written in five ways. Only the ones this prototype needs.
 */
const PHYSICIAN: Record<string, string> = {
  "family medicine": "207Q00000X",
  "internal medicine": "207R00000X",
  cardiology: "207RC0000X",
  endocrinology: "207RE0101X",
  "pain medicine": "208VP0000X",
  "general surgery": "208600000X",
};
const NURSE_PRACTITIONER: Record<string, string> = {
  "family medicine": "363LF0000X",
  "adult primary care": "363LA2200X",
  geriatrics: "363LG0600X",
};
const FACILITY: Record<string, string> = {
  Hospital: "282N00000X",
  "Home health agency": "251E00000X",
  "Dialysis facility": "261QE0700X",
};

/** Empty for a specialty that has no code here yet. A guess would send members to the wrong doctor. */
export function taxonomyOf(subject: Subject): string[] {
  const code =
    subject.kind === "organization" ? FACILITY[subject.facilityType]
    : (subject.profession === "NP" ? NURSE_PRACTITIONER : PHYSICIAN)[subject.specialty.trim().toLowerCase()];
  return code ? [code] : [];
}
