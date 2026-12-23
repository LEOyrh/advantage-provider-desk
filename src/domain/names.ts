// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * How names and other words are compared, everywhere in the app. Accents, capitals and punctuation make no difference
 * between two names, and neither do characters that show nothing. The vowel signs of other scripts do: in Hindi they are
 * all that Mona and Mina differ by. So only the accents that Latin, Greek and Cyrillic letters carry are taken off.
 */
const NO_DIFFERENCE = /[\u0300-\u036f\p{Cf}\p{DI}]/gu;
const BETWEEN = /[^\p{L}\p{M}\p{N}]+/u;

export const withoutAccents = (text: string) => text.normalize("NFKD").replace(NO_DIFFERENCE, "");
/** The words of a text, in the capitals it has. */
export const wordsIn = (text: string) => withoutAccents(text).split(BETWEEN).filter(Boolean);
/** Empty when there is no letter and no number in it. */
export const plain = (text: string) => wordsIn(text).join(" ").toLowerCase();

const TITLE = "(?:m\\.?d|d\\.?o|c?np|aprn|fnp|dnp|ph\\.?d|mph|mba|msn|facs|facp|faafp|facog|facc|facep)\\.?";
const TITLES = new RegExp(`,\\s*${TITLE}(?:[\\s,-]+${TITLE})*$`, "i");
/** Without the titles behind a comma, as in "Dana Reyes, MD". */
export const withoutTitles = (name: string) => name.trim().replace(TITLES, "");
/** The name of a person, with or without "Dr." in front of it and titles behind a comma. A company can have the same in its name, and there it counts. */
export const person = (name: string) => plain(withoutTitles(withoutAccents(name))).replace(/^dr /, "");
