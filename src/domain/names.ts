// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * How the app compares names and other text. Accents, capitals, punctuation and invisible characters are ignored. Only
 * the accents of Latin, Greek and Cyrillic letters are removed. Vowel signs in other scripts are kept, because in Hindi
 * they are the only difference between Mona and Mina.
 */
const NO_DIFFERENCE = /[\u0300-\u036f\p{Cf}\p{DI}]/gu;
const BETWEEN = /[^\p{L}\p{M}\p{N}]+/u;

export const withoutAccents = (text: string) => text.normalize("NFKD").replace(NO_DIFFERENCE, "");
/** The words of a text, with their original capitals. */
export const wordsIn = (text: string) => withoutAccents(text).split(BETWEEN).filter(Boolean);
/** Empty when the text has no letters or digits. */
export const plain = (text: string) => wordsIn(text).join(" ").toLowerCase();

const TITLE = "(?:m\\.?d|d\\.?o|c?np|aprn|fnp|dnp|ph\\.?d|mph|mba|msn|facs|facp|faafp|facog|facc|facep)\\.?";
const TITLES = new RegExp(`,\\s*${TITLE}(?:[\\s,-]+${TITLE})*$`, "i");
/**
 * A person's name without "Dr." or titles after a comma. Don't use it for a company, because those words can be part of
 * its name.
 */
export const normalizePersonName = (name: string) => plain(withoutAccents(name).trim().replace(TITLES, "")).replace(/^dr /, "");

/** True if two names or numbers match. Two empty values don't match, because there is nothing to compare. */
export const same = (a: string, b: string) => plain(a) === plain(b) && plain(a) !== "";
