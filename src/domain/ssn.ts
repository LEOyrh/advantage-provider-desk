// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * Nine digits in groups of 3, 2 and 4, or one at a time, with anything but letters between them. An amount and then a
 * month, as in "$500 (10/2019)", is not one.
 */
const SSN = /(?<!\d)(\d{3}(?![^\p{L}\d]*[\s(](?:0[1-9]|1[0-2])\/(?:19|20)\d{2}(?!\d))[^\p{L}\d]*\d{2}[^\p{L}\d]*\d{4}|\d([^\p{L}\d]+\d){8})(?!\d)/u;

/** Nothing a person types may hold a Social Security number. This system has no use for one and no safe place for it. */
export const hasSsn = (text: string) => SSN.test(text.normalize("NFKC"));
