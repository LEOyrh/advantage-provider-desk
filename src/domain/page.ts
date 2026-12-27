// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { answersOn, fits, wordsBeside } from "./fields";
import { isGrounded } from "./ground";
import { wordsIn } from "./names";

/**
 * Checks whether a value that an AI read from a scan is really on the page. Separate text recognition software, which
 * doesn't know the question, lists every word and its position. The value counts only if its words are in that list
 * next to their label, and nothing else on the page answers the same question differently.
 */

export type Box = [left: number, top: number, right: number, bottom: number];
export type Word = [text: string, left: number, top: number, right: number, bottom: number];
/** The words of each line, with positions in pixels of the image. */
export type PageText = Word[][];

/** What an AI reader returned for one value. */
export interface Said {
  field: string;
  value: string;
  /** The words next to the value, such as "Valid until". Empty if there are none. */
  label: string;
  quote: string;
  /** Where the reader says the value is. It is only used to show a person where to look. */
  box: Box | null;
}

const tokens = (text: string) => wordsIn(text.toLowerCase());
const union = (boxes: Box[]): Box => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

interface Place {
  line: Word[];
  from: number;
  to: number;
  box: Box;
  /** False if the match ends in the middle of a longer value, such as "OBN-DEMO" in "OBN-DEMO-0029". */
  whole: boolean;
}

function places(page: PageText, text: string): Place[] {
  const wanted = tokens(text);
  if (wanted.length === 0) return [];
  return page.flatMap((line) => {
    const seen = line.flatMap(([word, ...box], at) => tokens(word).map((token, part, all) => ({ token, at, box: box as Box, starts: part === 0, ends: part === all.length - 1 })));
    return seen.flatMap((_, at): Place[] => {
      const found = seen.slice(at, at + wanted.length);
      if (found.length < wanted.length || !wanted.every((token, i) => found[i].token === token)) return [];
      return [{ line, from: found[0].at, to: found.at(-1)!.at, box: union(found.map((s) => s.box)), whole: found[0].starts && found.at(-1)!.ends }];
    });
  });
}

/**
 * True if the value is complete: directly after its label or on another line, with no other word close to it. A date
 * can be checked by its format, but a name can't. "Joel" next to "Named insured" looks as valid as the full "Joel
 * Marsh, NP".
 */
function standsAlone(label: Place, value: Place): boolean {
  if (!value.whole) return false;
  const [left, top, right, bottom] = value.box;
  const near = bottom - top;
  const [before, after] = [value.line[value.from - 1], value.line[value.to + 1]];
  if (after && after[1] - right < near) return false;
  if (label.line === value.line) return label.to === value.from - 1;
  return !before || left - before[3] >= near;
}

/** True if the value is to the right of its label, or directly above or below it, as on a printed form. */
function belongTogether(label: Box, value: Box): boolean {
  const height = Math.min(label[3] - label[1], value[3] - value[1]);
  const sharedHeight = Math.min(label[3], value[3]) - Math.max(label[1], value[1]);
  if (sharedHeight >= height / 2) return label[0] < value[0];
  const sharedWidth = Math.min(label[2], value[2]) - Math.max(label[0], value[0]);
  const gap = Math.max(label[1], value[1]) - Math.min(label[3], value[3]);
  return sharedWidth > 0 && gap <= 2 * (value[3] - value[1]);
}

/** Where the page shows this value, or null if the text recognition doesn't confirm it. */
export function findOnPage(page: PageText, said: Said): Box | null {
  const { field, value, label, quote } = said;
  if (!isGrounded(quote, { value, quote }) || !fits(field, { value, quote: `${label} ${quote}` })) return null;
  const beside = wordsBeside(field);
  // A person has to check a name or number that has no known label.
  if (beside === "none" || (beside && !(beside.test(tokens(label).join(" ")) && sameValue(value, quote)))) return null;
  const values = places(page, quote);
  const labels = places(page, label);
  const place = label.trim() ? values.find((v) => labels.some((l) => belongTogether(l.box, v.box) && (!beside || standsAlone(l, v)))) : values[0];
  if (!place) return null;
  // If the page has a different value for the same field, such as a second expiry date, a person has to check it.
  const others = page.flatMap((line) => answersOn(field, line.map(([word]) => word).join(" "))).filter((other) => !answersOn(field, `${label} ${quote}`).includes(other));
  return others.length === 0 ? place.box : null;
}

const TITLES = /^(dr|mr|mrs|ms|miss|the)$/;
const plain = (value: string) => tokens(value).filter((t) => !TITLES.test(t)).join(" ");
export const sameValue = (a: string, b: string) => plain(a) === plain(b);

/**
 * What is known about one value after the readers are done.
 * - seen: the text reader found it on the page too
 * - agree: two AI readers say the same, but the text reader cannot make it out
 * - differ: two AI readers say different things
 * - one: only one of the two found it
 * - none: no reader found it
 */
export type Standing = "seen" | "agree" | "differ" | "one" | "none";

export function standing(page: PageText, first: Said | undefined, second: Said | undefined): Standing {
  if (first && findOnPage(page, first)) return "seen";
  if (first && second) return sameValue(first.value, second.value) ? "agree" : "differ";
  return first || second ? "one" : "none";
}

/** Where these words are in the scan, used to show a person the place. */
export const placeOf = (page: PageText, words: string): Box | null => places(page, words)[0]?.box ?? null;

export const textOf = (page: PageText) => page.map((line) => line.map(([word]) => word).join(" ")).join("\n");
