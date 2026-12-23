// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { withoutAccents, wordsIn } from "./names";

/**
 * The check between the model and the file. A reading counts only if its quote is really in the document
 * and the quote really shows the value. A model that makes something up fails here, not in front of a committee.
 */

const squash = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
/** One number is one word: 12.5 has no 12 in it, 12345-678 no 12345, and 1,000,000.00 is 1000000. */
const wholeNumbers = (text: string) =>
  text
    .replace(/(?<!\d|\d[,.])(\d+)-(?=\d+(?!\d|[,.]\d))/g, "$1")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/(\d)\.0+(?!\d)/g, "$1")
    .replace(/(\d)\.(?=\d)/g, "$1p");
const clean = (text: string) => wholeNumbers(withoutAccents(squash(text)));
/** Letters of every alphabet, or a name in look-alike letters would have no words that could be missing. */
const words = (text: string) => wordsIn(clean(text));
const isNumber = (word: string) => /\d/.test(word);

/** Words our own formats add between values. */
const JOINERS = new Set(["at", "to"]);
const YES_NO = /^(yes|no)$/i;
/** A month from 01 to 12, and no digit next to it, so the years 2019-2021 are two numbers and not a date. */
const DATE = /(?<!\d)\d{4}-(?:0[1-9]|1[0-2])(?:-\d{2})?(?!\d)/g;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NAME = `(${MONTHS.join("|")})[a-z]*\\.?`;

/**
 * Every date the text states, as YYYY-MM-DD and as YYYY-MM. In numbers the month is first, as on every form here. A year
 * in two digits is no year, because nobody can tell which century it is.
 */
export function datesIn(text: string): Set<string> {
  const quote = squash(text);
  const found = new Set<string>();
  const add = (year: string, month: number, day?: string) => {
    const yearMonth = `${year}-${String(month).padStart(2, "0")}`;
    found.add(yearMonth);
    if (day) found.add(`${yearMonth}-${day.padStart(2, "0")}`);
  };
  for (const [, y, m, d] of quote.matchAll(/(?<!\d)(\d{4})-(\d{2})(?:-(\d{2}))?(?!\d)/g)) add(y, Number(m), d);
  for (const [, y, , m, d] of quote.matchAll(/(?<!\d)(\d{4})([/.])(\d{2})\2(\d{2})(?!\d)/g)) add(y, Number(m), d);
  for (const [, m, d, y] of quote.matchAll(/\b(\d{1,2}) ?\/ ?(\d{1,2}) ?\/ ?(\d{4})\b/g)) add(y, Number(m), d);
  for (const [, m, , d, y] of quote.matchAll(/(?<![\d./-])(\d{1,2})([.-])(\d{1,2})\2(\d{4})(?![\d-])/g)) add(y, Number(m), d);
  for (const [, m, y] of quote.matchAll(/(?<![\d/])(\d{1,2})\/(\d{4})\b/g)) add(y, Number(m));
  for (const [, name, d, y] of quote.matchAll(new RegExp(`\\b${NAME} (\\d{1,2})(?:st|nd|rd|th)? ?,? (\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1, d);
  for (const [, d, name, y] of quote.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)?[ -]${NAME},?[ -](\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1, d);
  for (const [, name, y] of quote.matchAll(new RegExp(`\\b${NAME},? (\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1);
  return found;
}

/** Where these words stand on a line, one after the other. */
const placesOf = (part: string[], line: string[]) => line.flatMap((_, i) => (part.every((word, n) => line[i + n] === word) ? [i] : []));
/**
 * Two parts of a value with a comma between them, such as an owner and a share. Both are on one line, and there is no other
 * number that the name could belong to: none between the two, or none on the line at all.
 */
const onOneLine = (quote: string, one: string[], other: string[]) =>
  quote.split("\n").map(words).some((line) => {
    const others = placesOf(other, line);
    return placesOf(one, line).some((at) => others.some((to) => (to > at && !line.slice(at + one.length, to).some(isNumber)) || line.filter(isNumber).length === 1));
  });

export function isGrounded(document: string, reading: { value: string; quote: string }): boolean {
  const quote = squash(reading.quote);
  if (quote.length < 2 || reading.value.trim() === "" || !squash(document).includes(quote)) return false;
  // Without a letter or a digit there is no word that could be missing, so all of it has to be there.
  if (words(reading.value).length === 0) return quote.includes(squash(reading.value));
  if (YES_NO.test(reading.value)) return words(quote).includes(reading.value.toLowerCase());

  const stated = datesIn(reading.quote);
  if (!(reading.value.match(DATE) ?? []).every((date) => stated.has(date))) return false;

  // Every other word and number has to be in the quote as a whole word, however short: "25%" is not "35%".
  const spoken = [words(reading.quote), words(reading.quote.replace(DATE, " "))];
  const said = new Set(spoken.flat());
  const parts = clean(reading.value.replace(DATE, " ")).split(",").map(wordsIn).filter((part) => part.length > 0);
  if (!parts.flat().every((word) => said.has(word) || JOINERS.has(word))) return false;
  // Whatever stands next to a number in the value stands next to it in the quote. A long quote could have the first half
  // of a license number in one line and the second half in another.
  const next = new Set(spoken.flatMap((list) => list.map((word, i) => `${word} ${list[i + 1]}`)));
  const together = (word: string, after: string) => !isNumber(word + after) || JOINERS.has(word) || JOINERS.has(after) || next.has(`${word} ${after}`);
  return parts.every((part, i) => part.every((word, n) => n === 0 || together(part[n - 1], word)) && (i === 0 || together(parts[i - 1].at(-1)!, part[0]) || onOneLine(reading.quote, parts[i - 1], part)));
}
