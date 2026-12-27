// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate } from "./dates";
import { datesIn } from "./ground";
import type { Reading } from "./types";

/**
 * Every value that can be read from a document: its label, and the format it needs before a rule can use it. For
 * example, comparing the text "June 30, 2020" with today's date would never show that it has expired. A value in the
 * wrong format is treated as unread.
 */

const FREE = {
  text: { fits: (v: string) => v.trim() !== "", hint: "Copy it from the document." },
  job: { fits: (v: string) => /^\d{4}-(0[1-9]|1[0-2]) to (\d{4}-(0[1-9]|1[0-2])|present) at \S/i.test(v), hint: "" },
  owner: { fits: (v: string) => readOwner(v) !== null || v.toLowerCase() === NOBODY, hint: "" },
};

/**
 * A document can have several values of these kinds, so a value alone proves little. A "No" could answer any question,
 * and a date could be the issue date. Each field therefore names the words that come before its value, and the quote
 * may have only one such value after them. `all` finds every value in a text, in the format the rules use.
 */
const INTRODUCED = {
  date: { all: (text: string) => [...datesIn(text)].filter(isDate), hint: "Write it as 2027-06-30, and copy the whole line it is on.", such: "October 31, 2027" },
  yes_no: { all: (text: string) => text.match(/\b(yes|no)\b/gi) ?? [], hint: "Answer yes or no, and copy the whole question with its answer.", such: "Yes" },
  money: { all: (text: string) => (text.match(/\d+(,\d{3})*(\.\d+)?/g) ?? []).map((amount) => amount.replace(/\.0+$/, "")), hint: "Write it in full, in dollars, such as $500,000, and copy the whole line it is on.", such: "$500,000" },
  state: { all: (text: string) => text.match(/\b[A-Z]{2}\b/g) ?? [], hint: "Use the two-letter code, such as OK, and copy the whole line it is on.", such: "OK" },
};

/** `beside` matches the printed label next to a name or number. Only scans use it. */
type Field = { label: string } & ({ format: keyof typeof FREE; about?: undefined; beside?: RegExp } | { format: keyof typeof INTRODUCED; about: RegExp });

const ENDS = /expires|ends on|valid until|valid through|accredited through/i;

const FIELDS: Record<string, Field> = {
  full_name: { label: "name", format: "text" },
  legal_name: { label: "legal name", format: "text" },
  changes: { label: "what has changed", format: "text" },
  owner_gone: { label: "former owner", format: "text" },
  taken_back: { label: "question answered yes before", format: "text" },
  attestation_date: { label: "signature date", format: "date", about: /date signed/i },
  discipline_disclosed: { label: "answer about discipline", format: "yes_no", about: /loss of the license\?/i },
  board_certified: { label: "answer about board certification", format: "yes_no", about: /certified by a specialty board\?/i },
  prescribes_controlled: { label: "answer about controlled drugs", format: "yes_no", about: /prescribe controlled drugs\?/i },
  privileges_lost: { label: "answer about privileges", format: "yes_no", about: /renew your privileges\?/i },
  felony: { label: "answer about a felony", format: "yes_no", about: /convicted of a felony\?/i },
  work_limits: { label: "answer about ability to work safely", format: "yes_no", about: /without accommodation\?/i },
  illegal_drugs: { label: "answer about illegal drugs", format: "yes_no", about: /use illegal drugs now\?/i },
  agency_action: { label: "answer about agencies", format: "yes_no", about: /end of an agreement\?/i },
  barred_people: { label: "answer about convictions and exclusions", format: "yes_no", about: /barred from a federal health program\?/i },
  npi: { label: "NPI number", format: "text" },
  license_number: { label: "license number", format: "text", beside: /^license (no|number)$/i },
  license_state: { label: "state", format: "state", about: /state of/i },
  license_expires: { label: "expiry date", format: "date", about: ENDS },
  program: { label: "program", format: "text" },
  completed_on: { label: "completion date", format: "date", about: /completed/i },
  certified_specialty: { label: "specialty", format: "text" },
  certificate_expires: { label: "expiry date", format: "date", about: ENDS },
  dea_number: { label: "DEA number", format: "text" },
  dea_expires: { label: "expiry date", format: "date", about: ENDS },
  registration_number: { label: "registration number", format: "text", beside: /^registration( no| number)?$/i },
  registration_expires: { label: "expiry date", format: "date", about: ENDS },
  insured_name: { label: "insured name", format: "text", beside: /^(named )?insured$/i },
  per_claim: { label: "limit per claim", format: "money", about: /(each|per) claim/i },
  aggregate: { label: "yearly limit", format: "money", about: /aggregate/i },
  policy_expires: { label: "end date", format: "date", about: /policy period.*? to\b/i },
  covered_employer: { label: "employer", format: "text" },
  coverage_basis: { label: "basis for coverage", format: "text" },
  facility_name: { label: "facility name", format: "text", beside: /^facility$/i },
  operator: { label: "operator", format: "text", beside: /^operated by$/i },
  meets_standards: { label: "statement about the state's standards", format: "text" },
  job: { label: "job", format: "job" },
  owner: { label: "owner", format: "owner" },
  ccn: { label: "Medicare number", format: "text" },
  accreditor: { label: "accrediting body", format: "text" },
  accreditation_expires: { label: "expiry date", format: "date", about: ENDS },
  survey_date: { label: "survey date", format: "date", about: /survey completed/i },
  survey_result: { label: "survey result", format: "text" },
  holder: { label: "name", format: "text" },
  school: { label: "school", format: "text" },
  degree: { label: "degree", format: "text" },
  issued_on: { label: "date issued", format: "date", about: /given|issued|dated|this/i },
  signer: { label: "name of the person who signed", format: "text", beside: /^printed name$/i },
  signer_title: { label: "title of the person who signed", format: "text" },
  signed_on: { label: "date next to the signature", format: "date", about: /date/i },
};

export const label = (field: string) => FIELDS[field]?.label ?? field;
export const hint = (field: string) => (FIELDS[field] ? { ...FREE, ...INTRODUCED }[FIELDS[field].format].hint : "");

/**
 * These fields have several readings per document. A single entry can't be corrected manually, so the applicant has to
 * send the list again.
 */
export const isList = (field: string) => field === "job" || field === "owner";

/**
 * True if this field answers a question that the text doesn't contain. Without the question, the answer can't be read.
 */
export const isNotAsked = (field: string, text: string): boolean => {
  const known = FIELDS[field];
  return known?.format === "yes_no" && !known.about.test(text.replace(/\s+/g, " "));
};

/** True if the value has a format the rules can use, and it is the only value after the words for this field. */
export function fits(field: string, { value, quote }: Pick<Reading, "value" | "quote">): boolean {
  const known = FIELDS[field];
  if (known === undefined) return false;
  if (!known.about) return FREE[known.format].fits(value);
  const found = answersOn(field, quote);
  return found.length === 1 && found[0] === plain(value);
}

const plain = (text: string) => text.replace(/[$,]/g, "").replace(/^(yes|no)$/i, (answer) => answer.toLowerCase());

/** Every value that follows this field's words in the text. Empty for a field without such words. */
export function answersOn(field: string, text: string): string[] {
  const known = FIELDS[field];
  if (!known?.about) return [];
  const line = text.replace(/\s+/g, " ");
  const words = known.about.exec(line);
  return words ? [...new Set(INTRODUCED[known.format].all(line.slice(words.index + words[0].length)).map(plain))] : [];
}

/**
 * The label that has to be next to a name or number on a scan. "none" if no label is known, and null for fields that
 * are checked by the words before them.
 */
export const wordsBeside = (field: string): RegExp | "none" | null => (FIELDS[field]?.about ? null : (FIELDS[field]?.beside ?? "none"));

/**
 * Tells a person how to type what a page shows. The rules need the words before a date, so without them the person
 * types the whole line.
 */
export function asWritten(field: string, before: string[]): string {
  const known = FIELDS[field];
  if (!known?.about) return "Type it exactly as it appears on the page.";
  const { such } = INTRODUCED[known.format];
  return before.some((words) => known.about.test(words)) ? `Type it exactly as it appears on the page, such as ${such}.` : `Type the whole line, including the words before the ${known.label}.`;
}

/** The value in text copied from a page, in the format the rules use: "October 31, 2027" becomes 2027-10-31. */
export function valueIn(field: string, written: string): string | null {
  const known = FIELDS[field];
  if (!known) return null;
  if (!known.about) return FREE[known.format].fits(written) ? written.trim() : null;
  const line = written.replace(/\s+/g, " ");
  const words = known.about.exec(line);
  const found = [...new Set(INTRODUCED[known.format].all(words ? line.slice(words.index + words[0].length) : line))];
  return found.length === 1 ? (known.format === "money" ? `$${found[0]}` : found[0]) : null;
}

/** Every rule uses this check: the quote is in the document, and the value can be used. */
export const usable = (reading: Reading) => reading.grounded && fits(reading.field, reading);

/** The value for a form that says there is no owner, such as the form of a nonprofit. */
export const NOBODY = "nobody";

/** Splits "Name, 35%" into a name and a share. */
export function readOwner(value: string): { name: string; share: number } | null {
  const [, name, share] = /^(.*\S)\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%$/.exec(value) ?? [];
  return name && Number(share) > 0 && Number(share) <= 100 ? { name, share: Number(share) } : null;
}

export const money = (value: string) => Number(value.replace(/[$,]/g, ""));
