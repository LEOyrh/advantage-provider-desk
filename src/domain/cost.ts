// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/**
 * Estimates what it costs to have an AI model read a plan's documents.
 *
 * Counts, prices and tokens were looked up or measured. Pages per document are estimates, except for the application
 * form. docs/version-2/costs.md explains each number, and a test compares its tables with these functions.
 */

/** Providers in Oklahoma enrolled in Medicare, October 2026. `npm run count` counts them again. */
export const OKLAHOMA = { clinicians: 24_114, facilities: 1_298 };
/** An example of a plan's network. The numbers don't come from a real plan. */
export const EXAMPLE = { clinicians: 2_500, facilities: 150 };
/** Everyone in Oklahoma with an NPI, including students and technicians. */
export const REGISTERED = { clinicians: 95_124, facilities: OKLAHOMA.facilities };
export type Network = typeof OKLAHOMA;

/**
 * Pages in each document that the model reads. The W-9 and the photo ID are left out, because the model never gets
 * them.
 */
export const FIRST_FILE = {
  clinician: { application: 13, "curriculum vitae": 4, license: 1, "state drug registration": 1, "federal DEA certificate": 1, "malpractice coverage": 2, "training or board certificate": 1, "supervision agreement": 3, "emergency care card": 1 },
  facility: { application: 13, "liability insurance": 2, "state license": 1, "laboratory certificate": 1, "DEA certificate": 1, "pharmacy permit": 1, "accreditation or survey report": 20, "ownership form": 4 },
};
/** Documents that have to be renewed every year. */
export const EVERY_YEAR = {
  clinician: { license: 1, "state drug registration": 1, "malpractice coverage": 2 },
  facility: { "liability insurance": 2, "state license": 1, "laboratory certificate": 1, "DEA certificate": 1, "pharmacy permit": 1 },
};

/**
 * Tokens per page and per document. The first two were measured. The answer is rounded up to about twice the longest
 * measured certificate.
 */
export const TOKENS = { page: 4_806, instructions: 2_000, answerPerPage: 600 };
/** The share of documents that are read twice because the first scan was unclear. */
export const READ_AGAIN = 0.2;
/** Recredentialing is due at least every three years (42 CFR 422.204(b)(2)(ii)). */
export const YEARS_BETWEEN_REVIEWS = 3;
/** Above this many tokens in one request, Haiku costs five times as much. */
export const HAIKU_LONG_REQUEST = 100_000;

/**
 * Dollars per million tokens on Amazon Bedrock with processing in the United States, read on December 23, 2026.
 * Google's cloud charges the same.
 */
export const MODELS = {
  "Claude Haiku 5.5": { in: 0.11, out: 0.55 },
  "Claude Sonnet 5.6": { in: 2.2, out: 11 },
  "Claude Opus 5.6": { in: 4.4, out: 22 },
};
export type Model = keyof typeof MODELS;

/** What the National Practitioner Data Bank charges to monitor one clinician for a year, in dollars. */
export const DATA_BANK_A_YEAR = 2.5;

export const tokensIn = (pages: number) => pages * TOKENS.page + TOKENS.instructions;

export function toRead(papers: Record<string, number>, model: Model): number {
  const price = MODELS[model];
  const once = Object.values(papers).reduce((sum, pages) => sum + tokensIn(pages) * price.in + pages * TOKENS.answerPerPage * price.out, 0);
  return ((1 + READ_AGAIN) * once) / 1_000_000;
}

export const firstYear = (network: Network, model: Model) =>
  network.clinicians * toRead(FIRST_FILE.clinician, model) + network.facilities * toRead(FIRST_FILE.facility, model);

/** Any later year: a third of the providers are due for recredentialing, and everyone renews the yearly documents. */
export const laterYear = (network: Network, model: Model) =>
  firstYear(network, model) / YEARS_BETWEEN_REVIEWS +
  network.clinicians * toRead(EVERY_YEAR.clinician, model) +
  network.facilities * toRead(EVERY_YEAR.facility, model);

/** Rounds to two significant digits, because an estimate isn't more precise than that. */
export function dollars(amount: number): string {
  const rounded = Number(amount.toPrecision(2));
  return `$${rounded.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2, maximumFractionDigits: 3 })}`;
}
