// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { initials } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { TERMS, termAt, termsIn } from "@/guide/glossary";
import { STOPS } from "@/guide/stops";
import { PAGE_HELP } from "@/guide/texts";

/** The tour, the overview and the help on hover: all three have to keep up with the pages they explain. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>(), path: "/overview" }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => browser.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: () => {} }),
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("next/link", async () => ({ default: ({ prefetch, scroll, ...props }: { prefetch?: boolean; scroll?: boolean }) => (void prefetch, void scroll, createElement("a", props)) }));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const { leaveTour, openDemo, showStop } = await import("@/app/actions");
const { decide } = await import("@/server/commands");
const { getSession } = await import("@/server/session");
const { Shell } = await import("@/components/shell");

const PAGES: Record<string, () => Promise<{ default: unknown }>> = {
  "/overview": () => import("@/app/(desk)/overview/page"),
  "/queue": () => import("@/app/(desk)/queue/page"),
  "/problems": () => import("@/app/(desk)/problems/page"),
  "/scans": () => import("@/app/(desk)/scans/page"),
  "/network": () => import("@/app/(desk)/network/page"),
  "/monitoring": () => import("@/app/(desk)/monitoring/page"),
  "/feed": () => import("@/app/(desk)/feed/page"),
  "/rules": () => import("@/app/(desk)/rules/page"),
  "/log": () => import("@/app/(desk)/log/page"),
  "/alerts": () => import("@/app/(desk)/alerts/page"),
  "/invitations": () => import("@/app/(desk)/invitations/page"),
  "/cases": () => import("@/app/(desk)/cases/[id]/page"),
};

let db: Db;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  browser.cookies.clear();
  await expect(openDemo()).rejects.toThrow("went to /overview");
});

/** A page of the desk as one person sees it. */
async function show(address: string, person: string | null): Promise<string> {
  if (person) browser.cookies.set("desk_person", person);
  const { pathname, searchParams } = new URL(address, "https://desk.example");
  const [, first, id] = pathname.split("/");
  const Page = (await PAGES[`/${first}`]()).default as (props: object) => Promise<ReactNode>;
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(Object.fromEntries(searchParams)) }));
}
/** The words of a page without the tags and without the sample documents, which have their own capitals and numbers. */
const words = (html: string) => html.replace(/<div class="[^"]*whitespace-pre-wrap[\s\S]*?<\/div>|<q class="quoted">[\s\S]*?<\/q>|\b[A-Z]+-[A-Z\d-]+\b/g, " ").replace(/<[^>]+>/g, " ").replace(/&\w+;/g, " ");

describe("the tour", () => {
  it.each(STOPS.map((stop, i) => [i, stop.title, stop] as const))("stop %i, %s: that person can open the page, and what it points at is there", async (_, __, stop) => {
    const html = await show(stop.page, stop.as);
    if (stop.at) expect(html).toContain(`data-guide="${stop.at}"`);
    if (stop.as) expect((await getSession()).person.id).toBe(stop.as);
  });

  it("still points at the decision once somebody has signed it", async () => {
    const stop = STOPS.find((one) => one.at === "decision")!;
    await show(stop.page, stop.as);
    const { workspaceId, person, now } = await getSession();
    const id = stop.page.split("/")[2];
    const [file] = await loadFiles(db, workspaceId, id);
    const signed = await decide({ db, workspaceId, person, now }, id, {
      outcome: "approved", reason: "Every item is complete and reviewed.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: true, fairnessReviewer: null,
      fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, dayIn(now)))),
    });
    expect(signed).toMatchObject({ ok: true });
    const html = await show(stop.page, stop.as);
    expect(html).toContain("<h2>Approved</h2>");
    expect(html.match(/data-guide="decision"/g)).toHaveLength(1);
  });

  it("shows the desk as every role there is", async () => {
    const { people } = await getSession();
    const met = new Set(STOPS.map((stop) => people.find((p) => p.id === stop.as)?.role).filter(Boolean));
    expect(met).toEqual(new Set(people.map((p) => p.role)));
    expect(new Set(STOPS.flatMap((stop) => stop.as ?? [])).size).toBe(7);
  });

  it("goes to a stop as its person, and nowhere when there is no such stop", async () => {
    const brandt = STOPS.findIndex((stop) => stop.as === "brandt");
    await expect(showStop(brandt)).rejects.toThrow(`went to ${STOPS[brandt].page}`);
    expect(browser.cookies.get("desk_person")).toBe("brandt");
    // A browser can send anything, also the name of something that every list has.
    for (const none of [-1, STOPS.length, 0.5, NaN, "map", "length"]) await expect(showStop(none as number)).resolves.toBeUndefined();
    expect(browser.cookies.get("desk_person")).toBe("brandt");
  });

  it.each([["osei", "/overview"], ["tessa", "/invitations"], ["marsh", "/cases/marsh"]])("ends as %s, if that is who took it, on a page they can open", async (before, page) => {
    await expect(showStop(1)).rejects.toThrow("went to /overview");
    await expect(leaveTour(before)).rejects.toThrow(`went to ${page}`);
    expect((await getSession()).person.id).toBe(before);
    await expect(leaveTour("nobody")).resolves.toBeUndefined();
    expect((await getSession()).person.id).toBe(before);
  });
});

describe("the rules page", () => {
  it("says once that a rule is for each location or each owner", async () => {
    const text = words(await show("/rules", "nora")).replace(/\s+/g, " ");
    expect(text).toContain("State license for each location");
    expect(text).toContain("Exclusion list, each owner");
    expect(text).not.toMatch(/each \w+ for each/);
  });
});

describe("help on hover", () => {
  it("finds a term at a place in a text, with its plural and a capital letter", () => {
    const text = "Its NPI number, two primary sources and a DEA registration.";
    expect(termAt(text, 5)).toMatchObject({ start: 4, end: 14, term: { name: "NPI" } });
    expect(termAt(text, text.indexOf("sources") + 7)?.term.name).toBe("Primary source");
    expect(termAt("Recredentialing form", 3)?.term.name).toBe("Recredentialing");
    expect(termAt(text, 1)).toBeNull();
  });
  it("takes the longest name, and none inside another word", () => {
    expect(termsIn("The credentialing committee met.").map((s) => s.term.name)).toEqual(["Credentialing committee"]);
    expect(termsIn("DOE, PAT. Do, Linh. OIGA. dea. re-credentialing")).toEqual([]);
  });
  it("has one explanation for each word", () => {
    const all = TERMS.flatMap((term) => term.words.map((word) => word.toLowerCase()));
    expect(new Set(all).size).toBe(all.length);
    for (const term of TERMS) for (const word of term.words) expect(termAt(word, 0)?.term.name, word).toBe(term.name);
  });
  it("says the same as the glossary in the docs", () => {
    const page = readFileSync("docs/reference/glossary.md", "utf8").replaceAll("\r\n", "\n");
    const rows = [...page.matchAll(/^\| (.+?) \| (.+) \|$/gm)].map(([, name, says]) => ({ name, says })).slice(1);
    expect(rows).toEqual([...TERMS].sort((a, b) => a.name.localeCompare(b.name, "en")).map(({ name, says }) => ({ name, says })));
  });
  it("explains every page in the menu", async () => {
    const { people } = await getSession();
    const menu = people.map((person) => renderToStaticMarkup(createElement(Shell, { person, people, today: "", owned: false, latest: [], unread: {} }))).join("");
    const links = [...menu.matchAll(/<a href="(\/[a-z]+)" data-help="([^"]+)"/g)];
    expect(new Set(links.map(([, href]) => href))).toEqual(new Set(Object.keys(PAGE_HELP)));
  });
  it("knows every abbreviation on the pages staff use", async () => {
    // Not trade terms: the state, times, file formats and letters after a company's name.
    const { people } = await getSession();
    const PLAIN = new Set(["AI", "US", "OK", "AM", "PM", "LLC", "ZIP", "CSV", "JSON", "CR", ...people.map(({ name }) => initials(name))]);
    const unknown = new Map<string, string>();
    const pages = [...Object.keys(PAGE_HELP).map((page) => [page, page === "/invitations" ? "tessa" : "ruth"]), ["/cases/fenwick", "nora"], ["/cases/kessler?line=discipline", "nora"], ["/cases/tillery", "ike"], ["/cases/marsh", "marsh"]];
    for (const [page, person] of pages) {
      const text = words(await show(page, person));
      const known = termsIn(text);
      for (const { 0: word, index } of text.matchAll(/\b[A-Z][A-Za-z]*[A-Z]\b/g)) if (!PLAIN.has(word) && !known.some((spot) => spot.start <= index && index < spot.end)) unknown.set(word, `${page}: ${text.slice(Math.max(0, index - 30), index + 30)}`);
    }
    expect(Object.fromEntries(unknown)).toEqual({});
  });
});
