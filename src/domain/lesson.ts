// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { wordsIn } from "./names";

/**
 * Checks a note that a person writes for the AI. The note is sent along with other pages, so it can say where to look
 * or how to read something. It must not contain a value from this page, because that would be wrong on another page and
 * is about a different person.
 */

export const NOTE_LENGTH = { min: 10, max: 200 };

/** Words of one or two letters are compared with their capitals, because "OK" is a state and "ok" isn't. */
const key = (word: string) => (word.length <= 2 ? word : word.toLowerCase());

/** Returns what is wrong with a note, or null. `answers` has every value that was read on the page. */
export function wrongWith(note: string, answers: string[]): string | null {
  // Count characters as the database does, where one emoji is one character.
  if ([...note].length < NOTE_LENGTH.min) return "Add more detail so that the note helps with similar pages.";
  if (note.length > NOTE_LENGTH.max) return `Keep it under ${NOTE_LENGTH.max} characters.`;
  if (/[\p{Cc}\u2028\u2029]/u.test(note)) return "Write it on one line.";
  const read = new Set(answers.flatMap(wordsIn).map(key));
  const told = wordsIn(note).find((word) => read.has(key(word)) && !(word.length === 1));
  if (told) return `Leave out "${told}", because it is specific to this page. Describe where to look instead.`;
  if (/\d[\d\s-]{3,}\d/.test(note)) return "Leave out long numbers. Describe where to look instead.";
  return null;
}
