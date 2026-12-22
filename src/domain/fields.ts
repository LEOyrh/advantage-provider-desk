// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate } from "./dates";
import { datesIn } from "./ground";
import type { Reading } from "./types";

/**
 * Every value that can be copied from a document: what to call it, and what it has to look like before a rule may
 * use it. "June 30, 2020" is really on the page, but a rule that compares it with today's date as text would never
 * see it expire. So a value in the wrong form is treated like one nobody has read.
 */

interface Format {
  fits(value: string): boolean;
  hint: string;
  /** Every value of this kind in a piece of text, for the kinds a document can hold several of. */
  all?(text: string): string[];
}

const FORMATS = {
  text: { fits: (v: string) => v.trim() !== "", hint: "Copy it from the document." },
  date: { fits: isDate, all: (text) => [...datesIn(text)].filter(isDate), hint: "Write it as 2027-06-30, and copy the whole line it is on." },
  yes_no: { fits: (v: string) => /^(yes|no)$/i.test(v), all: (text) => text.match(/\b(yes|no)\b/gi) ?? [], hint: "Answer yes or no, and copy the whole question with its answer." },
  money: { fits: (v: string) => /^\$?(\d+|\d{1,3}(,\d{3})+)$/.test(v), all: (text) => text.match(/\d+(,\d{3})*/g) ?? [], hint: "Write it in full, in dollars, such as $500,000, and copy the whole line it is on." },
  state: { fits: (v: string) => /^[A-Z]{2}$/.test(v), all: (text) => text.match(/\b[A-Z]{2}\b/g) ?? [], hint: "Use the two-letter code, such as OK, and copy the whole line it is on." },
  job: { fits: (v: string) => /^\d{4}-(0[1-9]|1[0-2]) to (\d{4}-(0[1-9]|1[0-2])|present) at \S/i.test(v), hint: "" },
  owner: { fits: (v: string) => readOwner(v) !== null, hint: "" },
} satisfies Record<string, Format>;

interface Field {
  label: string;
  format: keyof typeof FORMATS;
  /**
   * The words right in front of the value. A bare "No" could be the answer to any question on the form, and a bare
   * date could be the day something was issued. After these words, the quote may hold this one value and no other.
   */
  about?: RegExp;
}

const ENDS = /expires|ends on|valid until|valid through|accredited through/i;

const FIELDS: Record<string, Field> = {
  full_name: { label: "name", format: "text" },
  legal_name: { label: "legal name", format: "text" },
  attestation_date: { label: "signature date", format: "date", about: /date signed/i },
  discipline_disclosed: { label: "answer about discipline", format: "yes_no", about: /loss of the license\?/i },
  board_certified: { label: "answer about board certification", format: "yes_no", about: /certified by a specialty board\?/i },
  prescribes_controlled: { label: "answer about controlled drugs", format: "yes_no", about: /prescribe controlled drugs\?/i },
  privileges_lost: { label: "answer about privileges", format: "yes_no", about: /renew your privileges\?/i },
  felony: { label: "answer about a felony", format: "yes_no", about: /convicted of a felony\?/i },
  work_limits: { label: "answer about doing the work safely", format: "yes_no", about: /without accommodation\?/i },
  illegal_drugs: { label: "answer about illegal drugs", format: "yes_no", about: /use illegal drugs now\?/i },
  npi: { label: "NPI number", format: "text" },
  license_number: { label: "license number", format: "text" },
  license_state: { label: "state", format: "state", about: /state of/i },
  license_expires: { label: "expiry date", format: "date", about: ENDS },
  program: { label: "program", format: "text" },
  completed_on: { label: "completion date", format: "date", about: /completed/i },
  certified_specialty: { label: "specialty", format: "text" },
  certificate_expires: { label: "expiry date", format: "date", about: ENDS },
  dea_number: { label: "DEA number", format: "text" },
  dea_expires: { label: "expiry date", format: "date", about: ENDS },
  registration_number: { label: "registration number", format: "text" },
  registration_expires: { label: "expiry date", format: "date", about: ENDS },
  insured_name: { label: "insured name", format: "text" },
  per_claim: { label: "limit per claim", format: "money", about: /(each|per) claim/i },
  aggregate: { label: "yearly limit", format: "money", about: /aggregate/i },
  policy_expires: { label: "end date", format: "date", about: /policy period.*? to\b/i },
  covered_employer: { label: "employer", format: "text" },
  coverage_basis: { label: "basis for cover", format: "text" },
  job: { label: "job", format: "job" },
  owner: { label: "owner", format: "owner" },
  ccn: { label: "Medicare number", format: "text" },
  accreditor: { label: "accrediting body", format: "text" },
  accreditation_expires: { label: "expiry date", format: "date", about: ENDS },
  survey_date: { label: "survey date", format: "date", about: /survey completed/i },
  survey_result: { label: "survey result", format: "text" },
};

export const label = (field: string) => FIELDS[field]?.label ?? field;
export const hint = (field: string) => (FIELDS[field] ? FORMATS[FIELDS[field].format].hint : "");
export const isDateField = (field: string) => FIELDS[field]?.format === "date";

/** Lists have several readings for one document. One line of a list cannot be corrected by hand, only sent again. */
export const isList = (field: string) => field === "job" || field === "owner";

/** Is this in a form the rules can use, and is it the value that belongs to these words? */
export function fits(field: string, { value, quote }: Pick<Reading, "value" | "quote">): boolean {
  const known = FIELDS[field];
  if (known === undefined) return false;
  const format: Format = FORMATS[known.format];
  if (!format.fits(value)) return false;
  if (!known.about) return true;
  const line = quote.replace(/\s+/g, " ");
  const words = known.about.exec(line);
  if (!words) return false;
  if (!format.all) return true;
  const plain = (text: string) => text.replace(/[$,]/g, "").toLowerCase();
  const found = new Set(format.all(line.slice(words.index + words[0].length)).map(plain));
  return found.size === 1 && found.has(plain(value));
}

/** The one test every rule goes through: the words are on the page, and the value can be used. */
export const usable = (reading: Reading) => reading.grounded && fits(reading.field, reading);

/** "Name, 35%" as a name and a share. */
export function readOwner(value: string): { name: string; share: number } | null {
  const [, name, share] = /^(.*\S)\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%$/.exec(value) ?? [];
  return name && Number(share) > 0 && Number(share) <= 100 ? { name, share: Number(share) } : null;
}

export const money = (value: string) => Number(value.replace(/[$,]/g, ""));
