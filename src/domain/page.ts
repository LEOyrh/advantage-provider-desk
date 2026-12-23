// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { answersOn, fits, wordsBeside } from "./fields";
import { isGrounded } from "./ground";

/**
 * Is a value that an AI read off a scan really on the page? A separate text reader, which knows nothing of the
 * question, has listed every word it can make out and where. The value counts only if its words are in that list, next
 * to the words that introduce it, and nothing else on the page answers the same question differently.
 */

export type Box = [left: number, top: number, right: number, bottom: number];
export type Word = [text: string, left: number, top: number, right: number, bottom: number];
/** Line by line, in the pixels of the picture. */
export type PageText = Word[][];

/** What a reader says about one value. */
export interface Said {
  field: string;
  value: string;
  /** The words that introduce the value, such as "Valid until". Empty when there are none. */
  label: string;
  /** The value as it is written on the page. */
  quote: string;
  /** Where the reader says it saw it. Only ever used to point a person at the place. */
  box: Box | null;
}

const tokens = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const union = (boxes: Box[]): Box => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

interface Place {
  line: Word[];
  /** The first and the last word, counted along the line. */
  from: number;
  to: number;
  box: Box;
  /** False if it stops in the middle of a word, like "OBN-DEMO" in "OBN-DEMO-0029". */
  whole: boolean;
}

/** Every place where these words stand one after another on one line. */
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
 * All of it, and nothing but it: right after its label, or in a spot of its own below it, with no word touching it.
 * A date can prove itself. "Joel" next to "Named insured" looks as good as "Joel Marsh, NP", and is not the answer.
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

/** To the right of its label, or directly above or below it, as on a form with a line to write on. */
function belongTogether(label: Box, value: Box): boolean {
  const height = Math.min(label[3] - label[1], value[3] - value[1]);
  const sharedHeight = Math.min(label[3], value[3]) - Math.max(label[1], value[1]);
  if (sharedHeight >= height / 2) return label[0] < value[0];
  const sharedWidth = Math.min(label[2], value[2]) - Math.max(label[0], value[0]);
  const gap = Math.max(label[1], value[1]) - Math.min(label[3], value[3]);
  return sharedWidth > 0 && gap <= 2 * (value[3] - value[1]);
}

/** Where the page shows this value, or null if the text reader does not bear it out. */
export function findOnPage(page: PageText, said: Said): Box | null {
  const { field, value, label, quote } = said;
  if (!isGrounded(quote, { value, quote }) || !fits(field, { value, quote: `${label} ${quote}` })) return null;
  const beside = wordsBeside(field);
  // A name or number that no known label introduces is for a person to look at.
  if (beside === "none" || (beside && !(beside.test(tokens(label).join(" ")) && sameValue(value, quote)))) return null;
  const values = places(page, quote);
  const labels = places(page, label);
  const place = label.trim() ? values.find((v) => labels.some((l) => belongTogether(l.box, v.box) && (!beside || standsAlone(l, v)))) : values[0];
  if (!place) return null;
  // Two dates that both say "expires" are for a person to look at.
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

/** Where these words are, for pointing at them. */
export const placeOf = (page: PageText, words: string): Box | null => places(page, words)[0]?.box ?? null;

/** The words of the page as plain text, for a file. */
export const textOf = (page: PageText) => page.map((line) => line.map(([word]) => word).join(" ")).join("\n");
