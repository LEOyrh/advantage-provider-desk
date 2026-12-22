// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * Nine digits in groups of 3, 2 and 4, with anything but letters between them. An amount and then a month, as in
 * "$500 (10/2019)", is not one.
 */
const SSN = /(?<!\d)\d{3}(?![^\p{L}\d]*[\s(](?:0[1-9]|1[0-2])\/(?:19|20)\d{2}(?!\d))[^\p{L}\d]*\d{2}[^\p{L}\d]*\d{4}(?!\d)/u;

/** Amounts, dates and years, which can add up to nine digits by accident. */
const COUNTED = /\$ ?\d[\d,]*|(?<!\d)(?:\d{1,2}\/){1,2}(?:19|20)\d{2}(?!\d)|(?<!\d)(?:19|20)\d{2}(?:-\d{2}){0,2}(?!\d)/g;

/** Groups next to each other that make nine digits together, such as 12 345 6789. */
function makesNine(text: string): boolean {
  return text.replace(COUNTED, "x").split(/\p{L}+/u).some((part) => {
    const sizes = (part.match(/\d+/g) ?? []).map((group) => group.length);
    return sizes.some((_, from) => {
      let sum = 0;
      for (let i = from; i < sizes.length && sum < 9; i++) sum += sizes[i];
      return sum === 9;
    });
  });
}

/** Nothing a person types may hold a Social Security number. This system has no use for one and no safe place for it. */
export function hasSsn(text: string): boolean {
  const plain = text.normalize("NFKC").replace(/\p{Nd}/gu, (digit) => (/[0-9]/.test(digit) ? digit : "0"));
  return SSN.test(plain) || makesNine(plain);
}
