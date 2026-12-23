// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * A note from a person to the AI. It goes along with other pages, so it may say where to look or how to read
 * something, and never what the answer is: an answer from this page would be wrong on the next, and it is about a
 * person who has nothing to do with that page.
 */

export const NOTE_LENGTH = { min: 10, max: 200 };

const words = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "OK" is a state and "ok" is not. Longer words count in any spelling. */
const key = (word: string) => (word.length <= 2 ? word : word.toLowerCase());

/** What is wrong with a note, or null. `answers` is every value that anyone read on the page. */
export function wrongWith(note: string, answers: string[]): string | null {
  // Counted the way the database counts, where one emoji is one character.
  if ([...note].length < NOTE_LENGTH.min) return "Say a little more, so that it helps with the next page.";
  if (note.length > NOTE_LENGTH.max) return `Keep it under ${NOTE_LENGTH.max} letters.`;
  if (/[\p{Cc}\u2028\u2029]/u.test(note)) return "Write it on one line.";
  const read = new Set(answers.flatMap(words).map(key));
  const told = words(note).find((word) => read.has(key(word)) && !(word.length === 1));
  if (told) return `Leave out "${told}". It is what this page says, and the next page will say something else. Write where to look.`;
  if (/\d[\d\s-]{3,}\d/.test(note)) return "Leave out long numbers. Write where to look.";
  return null;
}
