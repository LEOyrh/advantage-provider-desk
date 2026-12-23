// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { withoutAccents, wordsIn } from "./names";

/**
 * The check between the model and the file. A reading counts only if its quote is really in the document
 * and the quote really shows the value. A model that makes something up fails here, not in front of a committee.
 */

const squash = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
/** Letters of every alphabet, or a name in look-alike letters would have no words that could be missing. */
const words = (text: string) => wordsIn(withoutAccents(squash(text)).replace(/(\d),(?=\d{3})/g, "$1"));

/** Words our own formats add between values. */
const JOINERS = new Set(["at", "to"]);
const YES_NO = /^(yes|no)$/i;
/** A month from 01 to 12, and no digit next to it, so the years 2019-2021 are two numbers and not a date. */
const DATE = /(?<!\d)\d{4}-(?:0[1-9]|1[0-2])(?:-\d{2})?(?!\d)/g;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NAME = `(${MONTHS.join("|")})[a-z]*\\.?`;

/** Every date the text states, as YYYY-MM-DD and as YYYY-MM. Slashed dates are month first, as on every form here. */
export function datesIn(text: string): Set<string> {
  const quote = squash(text);
  const found = new Set<string>();
  const add = (year: string, month: number, day?: string) => {
    const yearMonth = `${year}-${String(month).padStart(2, "0")}`;
    found.add(yearMonth);
    if (day) found.add(`${yearMonth}-${day.padStart(2, "0")}`);
  };
  for (const [, y, m, d] of quote.matchAll(/(?<!\d)(\d{4})-(\d{2})(?:-(\d{2}))?(?!\d)/g)) add(y, Number(m), d);
  for (const [, m, d, y] of quote.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) add(y, Number(m), d);
  for (const [, m, y] of quote.matchAll(/(?<![\d/])(\d{1,2})\/(\d{4})\b/g)) add(y, Number(m));
  for (const [, name, d, y] of quote.matchAll(new RegExp(`\\b${NAME} (\\d{1,2}),? (\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1, d);
  for (const [, d, name, y] of quote.matchAll(new RegExp(`\\b(\\d{1,2}) ${NAME} (\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1, d);
  for (const [, name, y] of quote.matchAll(new RegExp(`\\b${NAME} (\\d{4})\\b`, "g"))) add(y, MONTHS.indexOf(name) + 1);
  return found;
}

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
  const value = words(reading.value.replace(DATE, " "));
  if (!value.every((word) => said.has(word) || JOINERS.has(word))) return false;
  // Whatever stands next to a number in the value stands next to it in the quote. A long quote could have the first half
  // of a license number in one line and the second half in another.
  const next = new Set(spoken.flatMap((list) => list.map((word, i) => `${word} ${list[i + 1]}`)));
  return value.every((word, i) => i === 0 || !/\d/.test(value[i - 1] + word) || JOINERS.has(word) || JOINERS.has(value[i - 1]) || next.has(`${value[i - 1]} ${word}`));
}
