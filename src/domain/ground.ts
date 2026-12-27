// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { withoutAccents, wordsIn } from "./names";

/**
 * Checks that an AI reading is supported by the document. A reading counts only if its quote is in the document and the
 * quote contains the value, so an invented value is rejected here.
 */

const squash = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
/**
 * Makes each number a single word, so that a part of it never matches: 12.5 doesn't contain 12, and 12345-678 doesn't
 * contain 12345. Equal amounts become the same word: 1,000,000.00 is 1000000, and 12.50 is 12.5.
 */
const wholeNumbers = (text: string) =>
  text
    .replace(/(?<!\d|\d[,.])(\d+)-(?=\d+(?!\d|[,.]\d))/g, "$1")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/(\d)\.0+(?!\d)/g, "$1")
    .replace(/(\.\d*[1-9])0+(?!\d)/g, "$1")
    .replace(/(\d)\.(?=\d)/g, "$1p");
const clean = (text: string) => wholeNumbers(withoutAccents(squash(text)));
/** Uses the letters of every alphabet. Otherwise a name in look-alike letters would have no words to compare. */
const words = (text: string) => wordsIn(clean(text));
const isNumber = (word: string) => /\d/.test(word);

/** Separates two dates with a dash between them, because 10/2019-07/2024 doesn't contain the date 2019-07. */
const apart = (text: string) => text.replace(/(\/\d{4})-(?=\d{1,2}\/(?:\d{1,2}\/)?\d{4})/g, "$1 - ");

/** Words that the app's own formats add between values. */
const JOINERS = new Set(["at", "to"]);
const YES_NO = /^(yes|no)$/i;
/**
 * Words that deny what follows, such as "wasn" from "wasn't". A plain "no" is left out, because many documents use it
 * as short for "number".
 */
const DENIED = new Set(["not", "never", "neither", "nor", "cannot", "isn", "wasn", "aren", "weren", "hasn"]);
/** The month has to be 01 to 12 with no digit next to it, so the years 2019-2021 don't count as a date. */
const DATE = /(?<!\d)\d{4}-(?:0[1-9]|1[0-2])(?:-\d{2})?(?!\d)/g;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** Full or abbreviated month names as whole words, so that names such as Augusta and Marion don't match. */
const NAME = `(${MONTHS.map((name) => `${name}|${name.slice(0, 3)}`).join("|")}|sept)\\.?`;
const monthOf = (name: string) => MONTHS.findIndex((one) => one.startsWith(name.slice(0, 3))) + 1;

/**
 * Every date in the text, as YYYY-MM-DD and as YYYY-MM. In numeric dates the month comes first, as on US forms. A
 * two-digit year is ignored, because the century is unknown.
 */
export function datesIn(text: string): Set<string> {
  const quote = apart(squash(text));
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
  for (const [, name, d, y] of quote.matchAll(new RegExp(`\\b${NAME} (\\d{1,2})(?:st|nd|rd|th)? ?,? (\\d{4})\\b`, "g"))) add(y, monthOf(name), d);
  for (const [, d, name, y] of quote.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)?[ -]${NAME},?[ -](\\d{4})\\b`, "g"))) add(y, monthOf(name), d);
  for (const [, name, y] of quote.matchAll(new RegExp(`\\b${NAME},? (\\d{4})\\b`, "g"))) add(y, monthOf(name));
  return found;
}

/** The positions on a line where these words appear in sequence. */
const placesOf = (part: string[], line: string[]) => line.flatMap((_, i) => (part.every((word, n) => line[i + n] === word) ? [i] : []));
/** The words before and after a name, for each time it appears on the line. */
const around = (name: string[], line: string) => {
  const all = words(line);
  return placesOf(name, all).map((at) => ({ before: all.slice(0, at), after: all.slice(at + name.length) }));
};

const OWNER = /\S\s*,\s*\d[\d.]*\s*%$/;
/** The number of a list item, as in "2. Victor Stroud, 35%". */
const ITEM = /(?<!\S)\(?\d{1,2}[.):](?=\s)/;
/**
 * Checks an owner and their share. If two numbers are next to a name, it isn't clear which one is the share. So exactly
 * one number is allowed: on the same line, in the same list item, or directly after the name on the next line.
 */
function isOwner(quote: string, value: string): boolean {
  const name = words(value);
  const share = name.pop();
  const isShare = (numbers: string[]) => numbers.length === 1 && numbers[0] === share;
  const isAlone = (piece: string) => around(name, piece).some(({ before, after }) => isShare([...before, ...after].filter(isNumber)));
  return quote.split("\n").some((line) => [line, ...line.split(ITEM)].some(isAlone)) || around(name, quote).some(({ before, after }) => isNumber(after[0] ?? "") && isShare([...before, ...after].filter(isNumber)));
}

const JOB = /^(\d{4}-\d{2}) to (\d{4}-\d{2}|present) at ([^]+)$/i;
/**
 * Checks a job. The place has to be on one line with its own dates, and no other date that could belong to another job.
 */
function isJob(quote: string, from: string, to: string, place: string): boolean {
  // Both dates are on the page, but in the wrong order.
  if (/^\d/.test(to) && from > to) return false;
  const wanted = [...new Set([from, to.toLowerCase()])].sort().join();
  return quote.split("\n").some((line) => {
    if (around(words(place), line).length === 0) return false;
    // A date inside the name of the place isn't about the job, so the name is removed first.
    const name = squash(place);
    const pieces = squash(line).split(name);
    const rests = pieces.length === 1 ? pieces : pieces.slice(1).map((_, i) => `${pieces.slice(0, i + 1).join(name)} ; ${pieces.slice(i + 1).join(name)}`);
    return rests.some((rest) => [...[...datesIn(rest)].filter((date) => date.length === 7), ...(words(rest).includes("present") ? ["present"] : [])].sort().join() === wanted);
  });
}

/** True if the text contains the quote without cutting off a word or number. "12.5%" doesn't contain "12". */
function standsIn(text: string, quote: string): boolean {
  for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
    const ends = [[text.slice(0, at), quote], [quote, text.slice(at + quote.length)]].map(([left, right]) => `${left.slice(-2)}\n${right.slice(0, 2)}`);
    if (!ends.some((end) => /[\p{L}\p{N}]\n[\p{L}\p{N}]|\d[.,-]?\n[.,-]?\d/u.test(end))) return true;
  }
  return false;
}

export function isGrounded(document: string, reading: { value: string; quote: string }): boolean {
  const quote = squash(reading.quote);
  if (quote.length < 2 || reading.value.trim() === "" || !standsIn(squash(document), quote)) return false;
  // A value without letters or digits has no words to compare, so the quote has to contain it exactly.
  if (words(reading.value).length === 0) return quote.includes(squash(reading.value));
  if (YES_NO.test(reading.value)) return words(quote).includes(reading.value.toLowerCase());

  const job = JOB.exec(reading.value);
  if (job) return isJob(reading.quote, job[1], job[2], job[3]);
  if (OWNER.test(reading.value)) return isOwner(reading.quote, reading.value);

  // Reject "Not found in substantial compliance" as proof of compliance. Only a denial earlier in the same sentence
  // counts. It can be at the end of the line above if the value starts the next line, and a line that starts with a
  // lowercase letter continues the line above.
  const all = reading.quote.replace(/\s*\n\s*(?=[a-z])/g, " ").replace(/\bno longer\b/gi, "never").split(/[.;:](?=\s)/).flatMap((sentence, i) => sentence.split("\n").flatMap((line, l) => words(line).map((word, n) => ({ word, i, l, n }))));
  const places = placesOf(words(reading.value), all.map(({ word }) => word));
  const isDenied = (at: number) => all.slice(0, at).some(({ word, i, l }) => DENIED.has(word) && i === all[at].i && (l === all[at].l || (all[at].n === 0 && l === all[at].l - 1)));
  if (places.length > 0 && places.every(isDenied)) return false;

  const [value, said] = [apart(reading.value), apart(reading.quote)];
  const stated = datesIn(said);
  if (!(value.match(DATE) ?? []).every((date) => stated.has(date))) return false;

  // Every other word and number has to be in the quote as a whole word, however short it is: "25%" isn't "35%".
  const spoken = [words(said), words(said.replace(DATE, " "))];
  const heard = new Set(spoken.flat());
  const parts = clean(value.replace(DATE, " ")).split(",").map(wordsIn).filter((part) => part.length > 0);
  if (!parts.flat().every((word) => heard.has(word) || JOINERS.has(word))) return false;
  // Words next to a number in the value must also be next to it in the quote. Otherwise the two halves of a license
  // number could come from different lines.
  const next = new Set(spoken.flatMap((list) => list.map((word, i) => `${word} ${list[i + 1]}`)));
  const together = (word: string, after: string) => !isNumber(word + after) || JOINERS.has(word) || JOINERS.has(after) || next.has(`${word} ${after}`);
  return parts.every((part, i) => part.every((word, n) => n === 0 || together(part[n - 1], word)) && (i === 0 || together(parts[i - 1].at(-1)!, part[0])));
}
