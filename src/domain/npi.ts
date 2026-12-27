// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * True if the number passes the official check digit (Luhn, with 80840 in front), so it can belong to a real person.
 * The app must never show fictional data about such a number.
 */
export function couldBeReal(npi: string): boolean {
  if (!/^\d{10}$/.test(npi)) return false;
  const digits = `80840${npi}`.split("").map(Number).reverse();
  return digits.reduce((sum, digit, i) => sum + (i % 2 === 0 ? digit : digit * 2 > 9 ? digit * 2 - 9 : digit * 2), 0) % 10 === 0;
}

export const npiProblem = (npi: string) => (/^\d{10}$/.test(npi) ? null : `An NPI number has 10 digits.${/^\d+$/.test(npi) ? ` This one has ${npi.length}.` : ""}`);
