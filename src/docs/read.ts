// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync } from "node:fs";
import path from "node:path";
import GithubSlugger from "github-slugger";
import { DOC_PAGES, REPOSITORY, docHref } from "./nav";

/** Reads a Markdown file from `docs`. This runs only during the build and in tests. */

export const readDoc = (page: string) =>
  readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), "docs", `${page}.md`), "utf8").replace(/\r\n/g, "\n");

export interface Heading {
  id: string;
  text: string;
  level: number;
  /** Line number in the file, starting at 1. */
  line: number;
}

const FENCE = /^\s*```/;
/** Removes the Markdown formatting from a line. */
const plain = (markdown: string) =>
  markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<br\s*\/?>/g, " ")
    .replace(/[`*]/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Creates the same heading ids as GitHub, so links to a section work in both places. */
export function headingsOf(source: string): Heading[] {
  const slugger = new GithubSlugger();
  let inCode = false;
  return source.split("\n").flatMap((text, i) => {
    if (FENCE.test(text)) inCode = !inCode;
    const match = inCode ? null : /^(#{1,4}) (.+)$/.exec(text);
    if (!match) return [];
    const words = plain(match[2]);
    return [{ id: slugger.slug(words), text: words, level: match[1].length, line: i + 1 }];
  });
}

export interface Section {
  href: string;
  page: string;
  heading: string;
  text: string;
}

export const searchIndex = (): Section[] =>
  DOC_PAGES.flatMap(({ path: page, title, about, live }): Section[] => {
    if (live) return [{ href: docHref(page), page: title, heading: title, text: about }];
    const source = readDoc(page);
    const lines = source.split("\n");
    const headings = headingsOf(source);
    return headings.map((heading, i) => {
      let inCode = false;
      const body = lines.slice(heading.line, headings[i + 1] ? headings[i + 1].line - 1 : undefined).filter((text) => {
        if (FENCE.test(text)) inCode = !inCode;
        return !inCode && !FENCE.test(text) && !/^\s*\|[\s|:-]+\|\s*$/.test(text);
      });
      return {
        href: docHref(page) + (heading.level === 1 ? "" : `#${heading.id}`),
        page: title,
        heading: heading.level === 1 ? title : heading.text,
        text: body.map((text) => plain(text.replace(/^\s*(>|-|\d+\.)\s/, ""))).filter(Boolean).join(" ").slice(0, 1200),
      };
    });
  });

/** Converts a link in a Markdown file to an address on the site. */
export function siteLink(from: string, href: string): string {
  if (/^([a-z]+:|#|\/)/i.test(href)) return href;
  const [file, hash] = href.split("#");
  const target = path.posix.join("docs", path.posix.dirname(from), file);
  const end = hash ? `#${hash}` : "";
  const page = /^docs\/(.+)\.md$/.exec(target)?.[1];
  return page ? docHref(page) + end : `${REPOSITORY}/blob/main/${target}${end}`;
}
