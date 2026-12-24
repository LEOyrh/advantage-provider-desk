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
  "orthopedic surgery": "207X00000X",
  "obstetrics and gynecology": "207V00000X",
  gastroenterology: "207RG0100X",
  nephrology: "207RN0300X",
  "pulmonary disease": "207RP1001X",
  dermatology: "207N00000X",
  ophthalmology: "207W00000X",
  neurology: "2084N0400X",
  psychiatry: "2084P0800X",
};
const NURSE_PRACTITIONER: Record<string, string> = {
  "family medicine": "363LF0000X",
  "adult primary care": "363LA2200X",
  geriatrics: "363LG0600X",
};
const FACILITY: Record<string, string> = {
  Hospital: "282N00000X",
  "Home health agency": "251E00000X",
  "Skilled nursing facility": "314000000X",
  "Surgery center": "261QA1903X",
  Hospice: "251G00000X",
  "Dialysis facility": "261QE0700X",
};

/** What kind of organization a code stands for, or nothing. The first four characters are the kind, and the rest says which sort of it. */
export const facilityTypeOf = (code: string): string =>
  Object.keys(FACILITY).find((type) => (type === "Hospital" ? code.startsWith("282N") : FACILITY[type] === code)) ?? "";

/** Empty for a specialty that has no code here yet. A guess would send members to the wrong doctor. */
export function taxonomyOf(subject: Subject): string[] {
  const code =
    subject.kind === "organization" ? FACILITY[subject.facilityType]
    : (subject.profession === "NP" ? NURSE_PRACTITIONER : PHYSICIAN)[subject.specialty.trim().toLowerCase()];
  return code ? [code] : [];
}
