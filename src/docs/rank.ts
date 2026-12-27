// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Section } from "./read";

export interface Found extends Section {
  excerpt: string;
}

/**
 * Finds sections that contain every search word. Matches in the title count most, then in the heading, then in the
 * text.
 */
export function rank(sections: Section[], typed: string, limit = 12): Found[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return sections
    .map((section) => {
      const [page, heading, text] = [section.page, section.heading, section.text].map((s) => s.toLowerCase());
      const scores = words.map((word) => (heading.includes(word) ? 6 : 0) + (page.includes(word) ? 3 : 0) + (text.includes(word) ? 1 : 0));
      return { section, score: scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ section }) => ({ ...section, excerpt: excerpt(section.text, words[0]) }));
}

function excerpt(text: string, word: string): string {
  const at = Math.max(0, text.toLowerCase().indexOf(word));
  const from = at < 60 ? 0 : text.indexOf(" ", at - 50) + 1;
  const end = text.length <= from + 150 ? text.length : text.lastIndexOf(" ", from + 150);
  return `${from > 0 ? "... " : ""}${text.slice(from, end)}${end < text.length ? " ..." : ""}`;
}
