// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** Nine digits in groups of 3, 2 and 4, or one at a time, with anything but letters between them. */
const SSN = /(?<!\d)(\d{3}[^\p{L}\d]*\d{2}[^\p{L}\d]*\d{4}|\d([^\p{L}\d]+\d){8})(?!\d)/u;

/** Nothing a person types may hold a Social Security number. This system has no use for one and no safe place for it. */
export const hasSsn = (text: string) => SSN.test(text.normalize("NFKC"));
