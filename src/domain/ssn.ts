// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * Nine digits in groups of 3, 2 and 4, with anything except letters between them. An amount followed by a month, as in
 * "$500 (10/2019)", doesn't match.
 */
const SSN = /(?<!\d)\d{3}(?![^\p{L}\d]*[\s(](?:0[1-9]|1[0-2])\/(?:19|20)\d{2}(?!\d))[^\p{L}\d]*\d{2}[^\p{L}\d]*\d{4}(?!\d)/u;

/** Amounts, dates and years, whose digits can add up to nine by coincidence. */
const COUNTED = /\$ ?\d[\d,]*|(?<!\d)(?:\d{1,2}\/){1,2}(?:19|20)\d{2}(?!\d)|(?<!\d)(?:19|20)\d{2}(?:-\d{2}){0,2}(?!\d)/g;

/** True if neighboring groups of digits have nine digits in total, such as 12 345 6789. */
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

/**
 * True if the text may contain a Social Security number. The app rejects such text, because it doesn't need the number
 * and has no safe place to store it.
 */
export function hasSsn(text: string): boolean {
  const plain = text.normalize("NFKC").replace(/\p{Nd}/gu, (digit) => (/[0-9]/.test(digit) ? digit : "0"));
  return SSN.test(plain) || makesNine(plain);
}
