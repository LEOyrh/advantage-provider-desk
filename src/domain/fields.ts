// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate } from "./dates";
import type { Reading } from "./types";

/**
 * Every value that can be copied from a document: what to call it, and what it has to look like before a rule may
 * use it. "June 30, 2020" is really on the page, but a rule that compares it with today's date as text would never
 * see it expire. So a value in the wrong form is treated like one nobody has read.
 */

const FORMATS = {
  text: { fits: (v: string) => v.trim() !== "", hint: "Copy it from the document." },
  date: { fits: isDate, hint: "Write dates as 2027-06-30." },
  yes_no: { fits: (v: string) => /^(yes|no)$/i.test(v), hint: "Answer yes or no, and copy the whole question with its answer." },
  money: { fits: (v: string) => /^\$?(\d+|\d{1,3}(,\d{3})+)$/.test(v), hint: "Write amounts in full, in dollars, such as $500,000." },
  state: { fits: (v: string) => /^[A-Z]{2}$/.test(v), hint: "Use the two-letter code, such as OK." },
  job: { fits: (v: string) => /^\d{4}-(0[1-9]|1[0-2]) to (\d{4}-(0[1-9]|1[0-2])|present) at \S/i.test(v), hint: "" },
  owner: { fits: (v: string) => readOwner(v) !== null, hint: "" },
} as const;

interface Field {
  label: string;
  format: keyof typeof FORMATS;
  /** Words the quote has to contain. A bare "No" could be the answer to any question on the form. */
  about?: RegExp;
}

const FIELDS: Record<string, Field> = {
  full_name: { label: "name", format: "text" },
  legal_name: { label: "legal name", format: "text" },
  attestation_date: { label: "signature date", format: "date" },
  discipline_disclosed: { label: "answer about discipline", format: "yes_no", about: /licensing board/i },
  board_certified: { label: "answer about board certification", format: "yes_no", about: /specialty board/i },
  prescribes_controlled: { label: "answer about controlled drugs", format: "yes_no", about: /controlled drugs/i },
  privileges_lost: { label: "answer about privileges", format: "yes_no", about: /privileges/i },
  felony: { label: "answer about a felony", format: "yes_no", about: /felony/i },
  work_limits: { label: "answer about doing the work safely", format: "yes_no", about: /limits your ability/i },
  illegal_drugs: { label: "answer about illegal drugs", format: "yes_no", about: /illegal drugs/i },
  npi: { label: "NPI number", format: "text" },
  license_number: { label: "license number", format: "text" },
  license_state: { label: "state", format: "state" },
  license_expires: { label: "expiry date", format: "date" },
  program: { label: "program", format: "text" },
  completed_on: { label: "completion date", format: "date" },
  certified_specialty: { label: "specialty", format: "text" },
  certificate_expires: { label: "expiry date", format: "date" },
  dea_number: { label: "DEA number", format: "text" },
  dea_expires: { label: "expiry date", format: "date" },
  registration_number: { label: "registration number", format: "text" },
  registration_expires: { label: "expiry date", format: "date" },
  insured_name: { label: "insured name", format: "text" },
  per_claim: { label: "limit per claim", format: "money" },
  aggregate: { label: "yearly limit", format: "money" },
  policy_expires: { label: "end date", format: "date" },
  covered_employer: { label: "employer", format: "text" },
  coverage_basis: { label: "basis for cover", format: "text" },
  job: { label: "job", format: "job" },
  owner: { label: "owner", format: "owner" },
  ccn: { label: "Medicare number", format: "text" },
  accreditor: { label: "accrediting body", format: "text" },
  accreditation_expires: { label: "expiry date", format: "date" },
  survey_date: { label: "survey date", format: "date" },
  survey_result: { label: "survey result", format: "text" },
};

export const label = (field: string) => FIELDS[field]?.label ?? field;
export const hint = (field: string) => (FIELDS[field] ? FORMATS[FIELDS[field].format].hint : "");
export const isDateField = (field: string) => FIELDS[field]?.format === "date";

/** Lists have several readings for one document. One line of a list cannot be corrected by hand, only sent again. */
export const isList = (field: string) => field === "job" || field === "owner";

/** Is this in a form the rules can use? */
export function fits(field: string, { value, quote }: Pick<Reading, "value" | "quote">): boolean {
  const known = FIELDS[field];
  return known !== undefined && FORMATS[known.format].fits(value) && (known.about === undefined || known.about.test(quote));
}

/** The one test every rule goes through: the words are on the page, and the value can be used. */
export const usable = (reading: Reading) => reading.grounded && fits(reading.field, reading);

/** "Name, 35%" as a name and a share. */
export function readOwner(value: string): { name: string; share: number } | null {
  const [, name, share] = /^(.*\S)\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%$/.exec(value) ?? [];
  return name && Number(share) > 0 && Number(share) <= 100 ? { name, share: Number(share) } : null;
}

export const money = (value: string) => Number(value.replace(/[$,]/g, ""));
