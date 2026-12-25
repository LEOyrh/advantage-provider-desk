// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { DocumentKind } from "@/domain/types";
import type { TextReader } from "@/extraction/text";

/** Copies what the paper says, the way a good reader would. It finds each value by itself, so it cannot read what is smudged. */
const LOOKS: Partial<Record<DocumentKind, Record<string, RegExp>>> = {
  license: { license_number: /License No\.\s+(.+)/, license_state: /in the State of \w+ \((\w\w)\)/, license_expires: /Expires\s+(.+)/ },
  training_letter: { program: /^(.+)\n/, completed_on: /completed all requirements of this program on (\w+ \d+, \d{4})/ },
  board_certificate: { certified_specialty: /is certified in\s+(.+)/, certificate_expires: /valid through (\d\S+)/ },
  dea_certificate: { dea_number: /REGISTRATION NUMBER\s+(.+)/, dea_expires: /EXPIRES (.+)/ },
  state_drug_registration: { registration_number: /Registration: (.+)/, registration_expires: /Valid until: (.+)/ },
  insurance: { insured_name: /Named insured:\s+(.+)/, per_claim: /Each claim:\s+(.+)/, aggregate: /Annual aggregate:\s+(.+)/, policy_expires: /Policy period:.* to (\S+)/ },
  federal_tort_letter: { covered_employer: /(?:is an employee of |Covered employer: )(.+?)(?:\. The|\n)/, coverage_basis: /(Federal Tort Claims Act)/ },
  facility_license: { license_number: /License number: (.+)/, license_expires: /ends on (.+?) unless/ },
  license_letter: { facility_name: /Facility: (.+)/, operator: /Operated by: (.+)/, meets_standards: /a license from the Oklahoma State Department of Health\. (.+)/ },
  medicare_agreement: { ccn: /\(CCN\): (.+)/ },
  accreditation: { accreditor: /^(.+)\n/, accreditation_expires: /Accredited through (\w+ \d+, \d{4})/ },
};
export const READS = Object.keys(LOOKS) as DocumentKind[];
const asDate = (text: string) => {
  const spoken = new Date(`${text} UTC`);
  return /^(\w+ \d+, \d{4}|\d\d\/\d\d\/\d{4})$/.test(text) ? spoken.toISOString().slice(0, 10) : text;
};
/** What it was asked to read, in this order. */
export const asked: string[] = [];
export const reader = (change: Partial<TextReader> = {}): TextReader => ({
  model: "a-stand-in",
  ready: () => true,
  async read(kind, body) {
    asked.push(kind);
    const found = Object.entries(LOOKS[kind] ?? {}).flatMap(([field, look]) => {
      const found = look.exec(body);
      return found ? [{ field, value: asDate(found[1].trim()), quote: found[0].replace(/\s+/g, " ").trim() }] : [];
    });
    return { readings: found };
  },
  ...change,
});
