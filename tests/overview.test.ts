// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFiles, loadMemberships, loadSubjects } from "@/db/load";
import { insert, personRow } from "@/db/rows";
import { evaluate } from "@/domain/evaluate";
import type { Moment } from "@/domain/evaluate/line";
import { waitsForPerson, workLeft, WORK } from "@/domain/overview";
import type { Location, Subject } from "@/domain/types";
import { COUNTIES, MAP } from "@/geo/counties";
import { countBy, countiesOf, spotsOf } from "@/geo/coverage";
import { countyOf } from "@/geo/towns";
import { restOfTheNetwork, MORE_CONTACTS, MORE_LISTINGS } from "@/seed/network";
import { CASES, DEMO_DATE, INVITED, MEMBERS, PEOPLE } from "@/seed/world";

/** The two pages that count: the overview, and the network with its map. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/network", redirect: (to: string) => { throw new Error(`went to ${to}`); } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.11" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("next/link", async () => ({ default: ({ prefetch, scroll, ...props }: { prefetch?: boolean; scroll?: boolean }) => (void prefetch, void scroll, createElement("a", props)) }));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const { createWorkspace } = await import("@/server/workspace");
const { countInvited } = await import("@/server/invitations");
const { default: NetworkPage } = await import("@/app/(desk)/network/page");
const { default: OverviewPage } = await import("@/app/(desk)/overview/page");
const { default: QueuePage } = await import("@/app/(desk)/queue/page");
const { runMonthly } = await import("@/server/commands");

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  ws = await createWorkspace(db, null);
  browser.cookies.clear();
  browser.cookies.set("desk_workspace", ws);
});

const person = (id: string) => PEOPLE.find((p) => p.id === id)!;
const MONTHLY = { dueOn: "2026-12-31", daysLeft: 3 };
const itemsNow = async (): Promise<Moment[]> => (await loadFiles(db, ws)).map((file) => ({ file, state: evaluate(file, DEMO_DATE) }));

describe("the open work", () => {
  it("has every line of the open files that waits for something, once", async () => {
    const items = await itemsNow();
    const left = workLeft(items);
    const waiting = items.filter(({ state }) => state.stage !== "decided").flatMap(({ state }) => state.lines.filter((line) => WORK.some(([kind]) => kind === line.state)));
    expect(waiting.length).toBeGreaterThan(10);
    expect(left.reduce((sum, { lines }) => sum + lines, 0)).toBe(waiting.length);
    expect(left.every(({ lines, files }) => files > 0 && files <= lines)).toBe(true);
    expect(left.find(({ state }) => state === "settle")).toMatchObject({ name: "Resolve an issue" });
  });

  it("leaves a decided file out", async () => {
    const decided = (await itemsNow()).map((item): Moment => ({ ...item, state: { ...item.state, stage: "decided" } }));
    expect(workLeft(decided)).toEqual([]);
  });
});

describe("what waits for one person", () => {
  it("is the file with the first deadline for a coordinator", async () => {
    const items = await itemsNow();
    const mine = items.filter(({ file, state }) => state.stage === "working" && file.record.assignedTo === "nora");
    const first = [...mine].sort((a, b) => a.state.clock!.dueOn.localeCompare(b.state.clock!.dueOn))[0];
    expect(waitsForPerson(person("nora"), items, MONTHLY)).toMatch(new RegExp(`^${mine.length} files?\\. Next is ${first.file.record.subject.name}`));
  });

  it("is a file to decide for the medical director, and nothing when there is none", async () => {
    const items = await itemsNow();
    expect(waitsForPerson(person("brandt"), items, MONTHLY)).toMatch(/^1 file to decide\. Next is Alice Fenwick/);
    expect(waitsForPerson(person("brandt"), items.filter(({ file }) => file.record.id !== "fenwick"), MONTHLY)).toBeNull();
  });

  it("is the monthly run for compliance", () => {
    expect(waitsForPerson(person("ruth"), [], MONTHLY)).toMatch(/^Monthly monitoring, /);
  });
});

describe("a review that was never finished", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  it("is for the chair to end, on the overview and in the queue", async () => {
    await db.query("update credentialing.membership set next_review_on = '2027-03-05' where workspace_id = $1 and provider_id = 'lindqvist'", [ws]);
    await runMonthly({ db, workspaceId: ws, person: person("ruth"), now: new Date(`${DEMO_DATE}T18:00:00Z`) });
    // 68 days later it is past March 5.
    await db.query("update credentialing.workspace set created_at = created_at - interval '68 days' where id = $1", [ws]);
    browser.cookies.set("desk_person", "osei");
    const overview = text(renderToStaticMarkup((await OverviewPage()) as ReactNode));
    const said = Number(/(\d+) files? to decide/.exec(overview)![1]);
    const [, ready, ...others] = renderToStaticMarkup((await QueuePage()) as ReactNode).split(/<h2[^>]*>/);
    expect(ready).toMatch(/^Ready for your decision/);
    expect(ready).toContain("Grace Lindqvist");
    expect(new Set([...ready.matchAll(/href="\/cases\/([\w-]+)"/g)].map(([, id]) => id)).size).toBe(said);
    expect(others.length).toBeGreaterThan(0);
    expect(others.join("")).not.toContain("Grace Lindqvist");
    // The medical director cannot end it, so for them it is still in progress.
    browser.cookies.set("desk_person", "brandt");
    const [, theirs, ...rest] = renderToStaticMarkup((await QueuePage()) as ReactNode).split(/<h2[^>]*>/);
    expect([theirs.includes("Grace Lindqvist"), rest.join("").includes("Grace Lindqvist")]).toEqual([false, true]);
  });
});

describe("a provider in the network with an open file", () => {
  const said = async () => /(?:One of them has|\d+ of them have) an open file ([^.]*)\./.exec(renderToStaticMarkup((await OverviewPage()) as ReactNode).replace(/<!-- -->/g, ""))?.[1];
  it("is listed with the reason, whichever it is", async () => {
    browser.cookies.set("desk_person", "ruth");
    expect(await said()).toBe("for recredentialing");
    await runMonthly({ db, workspaceId: ws, person: person("ruth"), now: new Date(`${DEMO_DATE}T18:00:00Z`) });
    expect(await said()).toBe("for recredentialing or because of a new finding");
  });
});

describe("a workspace without files", () => {
  it("does not say that files are waiting, or name a county", async () => {
    ws = randomUUID();
    await db.query("insert into credentialing.workspace (id) values ($1)", [ws]);
    await insert(db, "person", PEOPLE.filter(({ role }) => role !== "applicant").map((one) => personRow(ws, one)));
    browser.cookies.set("desk_workspace", ws);
    browser.cookies.set("desk_person", "nora");
    const overview = renderToStaticMarkup((await OverviewPage()) as ReactNode);
    expect(overview).toContain("There is no open work.");
    expect(overview).not.toContain("waiting for a decision");
    const network = renderToStaticMarkup((await NetworkPage({ searchParams: Promise.resolve({}) })) as ReactNode);
    expect(network).toContain("There are no providers in the network yet.");
  });
});

describe("the number of invited providers", () => {
  it("counts whoever has not sent the form, and is about one workspace", async () => {
    const other = await createWorkspace(db, null);
    const before = await countInvited(db, ws);
    expect(before.waiting).toBeGreaterThan(0);
    expect(before.waiting).toBeLessThanOrEqual(INVITED.length);
    expect(before.quiet).toBeLessThanOrEqual(before.waiting);
    await db.query("update credentialing.invitation set invited_on = invited_on - 90 where workspace_id = $1", [other]);
    expect(await countInvited(db, ws)).toEqual(before);
  });
});

describe("the sample network", () => {
  const all = [...CASES.map((c) => c.subject), ...MEMBERS.map((m) => m.subject)];
  const rest = restOfTheNetwork(DEMO_DATE);

  it("uses each id, name and NPI number for one provider only", () => {
    const subjects = [...new Map<string, Subject>(all.map((s) => [s.id, s])).values()];
    for (const what of ["id", "name", "npi"] as const) expect(new Set(subjects.map((s) => s[what])).size, what).toBe(subjects.length);
    expect(MEMBERS.length).toBe(new Set(MEMBERS.map((m) => m.subject.id)).size);
  });

  it("knows the county of every location, and the street and the listing of every new one", () => {
    const places = all.flatMap((s): Location[] => s.locations);
    expect(places.filter((place) => countyOf(place) === null)).toEqual([]);
    expect(rest.flatMap(({ subject }) => subject.locations).filter(({ id }) => !MORE_CONTACTS[id])).toEqual([]);
    expect(rest.filter(({ subject }) => !MORE_LISTINGS[subject.id])).toEqual([]);
  });

  it("gives every new street the word Sample, and every new phone number a range for fiction", () => {
    for (const { street, phone } of Object.values(MORE_CONTACTS)) {
      expect(street).toContain("Sample");
      expect(phone).toMatch(/^\d{3}55501\d{2}$/);
    }
    expect(new Set(Object.values(MORE_CONTACTS).map(({ phone }) => phone)).size).toBe(Object.keys(MORE_CONTACTS).length);
  });

  it("has nobody new whose next review falls into the demo", () => {
    for (const { since, nextReviewOn } of rest) {
      expect(since < DEMO_DATE).toBe(true);
      // Six months before that day the monthly run would open a review, and there is a run a month after the demo opens.
      expect(nextReviewOn > "2027-08-01", nextReviewOn).toBe(true);
    }
  });
});

describe("the map", () => {
  it("has the 77 counties of Oklahoma, each with an outline and a label inside the drawing", () => {
    expect(COUNTIES).toHaveLength(77);
    expect(new Set(COUNTIES.map(({ name }) => name)).size).toBe(77);
    for (const { name, at: [x, y], path } of COUNTIES) {
      const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
      const xs = numbers.filter((_, i) => i % 2 === 0);
      const ys = numbers.filter((_, i) => i % 2 === 1);
      expect([Math.min(...numbers) >= 0, Math.max(...xs) <= MAP.width, Math.max(...ys) <= MAP.height], name).toEqual([true, true, true]);
      expect([x > Math.min(...xs), x < Math.max(...xs), y > Math.min(...ys), y < Math.max(...ys)], name).toEqual([true, true, true, true]);
    }
  });

  it("puts the counties where they are: Cimarron in the west, Love in the south, Tulsa above McAlester's Pittsburg", () => {
    const at = Object.fromEntries(COUNTIES.map(({ name, at: middle }) => [name, middle]));
    expect(COUNTIES.reduce((a, b) => (a.at[0] < b.at[0] ? a : b)).name).toBe("Cimarron");
    expect(COUNTIES.reduce((a, b) => (a.at[1] > b.at[1] ? a : b)).name).toBe("Love");
    expect(at.Tulsa[1]).toBeLessThan(at.Pittsburg[1]);
    expect(at.Oklahoma[0]).toBeLessThan(at.Tulsa[0]);
  });

  it("only knows towns in counties that exist, and none outside Oklahoma", () => {
    for (const { locations } of [...CASES, ...MEMBERS].map((entry) => entry.subject)) for (const place of locations) expect(COUNTIES.map(({ name }) => name)).toContain(countyOf(place));
    expect(countyOf({ city: " broken ARROW ", state: "OK" })).toBe("Tulsa");
    expect(countyOf({ city: "Tulsa", state: "TX" })).toBeNull();
    expect(countyOf({ city: "Nowhere", state: "OK" })).toBeNull();
  });

  it("counts a provider once in a county, in each county where they work, and only while they are in the network", async () => {
    const [subjects, memberships] = [await loadSubjects(db, ws), await loadMemberships(db, ws)];
    const active = new Set(memberships.map((m) => m.providerId));
    const { spots, notPlaced } = spotsOf([...subjects.values()], active);
    expect(notPlaced).toEqual([]);
    const demir = subjects.get("demir")!;
    expect(countiesOf(demir)).toEqual(["Pontotoc", "Pottawatomie"]);
    expect(spots.filter(({ id }) => id === "demir")).toHaveLength(2);
    expect(countBy(spots, "kind").find(([name]) => name === "Nephrology")).toEqual(["Nephrology", 1]);
    // The group itself is no provider that a member can see.
    expect([active.has("cottonwood"), spots.some(({ id }) => id === "cottonwood")]).toEqual([true, false]);
    active.delete("demir");
    expect(spotsOf([...subjects.values()], active).spots.some(({ id }) => id === "demir")).toBe(false);
    const elsewhere = { ...demir, locations: [{ ...demir.locations[0], city: "Nowhere" }] };
    expect(spotsOf([elsewhere], new Set(["demir"]))).toEqual({ spots: [], notPlaced: ["Nowhere, OK"] });
  });
});

describe("the network page", () => {
  const show = async (query: Record<string, string | string[]> = {}) => renderToStaticMarkup((await NetworkPage({ searchParams: Promise.resolve(query) })) as ReactNode);
  const status = (html: string) => /<p role="status"[^>]*>(.*?)<\/p>/.exec(html)![1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const listed = (html: string) => [...html.matchAll(/href="\/network\/([\w-]+)"/g)].map(([, id]) => id);

  it("adds up: the numbers on the map are the providers in the lists", async () => {
    const html = await show();
    const counties = [...html.matchAll(/aria-label="([^"]+) County: (\d+) providers?"/g)].map(([, name, count]) => [name, Number(count)] as const);
    expect(status(html)).toBe(`${MEMBERS.length - 1} approved providers in ${counties.length} of 77 counties`);
    for (const [name, count] of counties) {
      const page = await show({ county: name });
      expect(status(page)).toBe(`${count} approved provider${count === 1 ? "" : "s"} in ${name} County`);
      const approved = listed(page).filter((id) => MEMBERS.some((m) => m.subject.id === id) && id !== "cottonwood");
      expect(new Set(approved).size, name).toBe(count);
    }
  });

  it("shows one specialty, and both choices together", async () => {
    expect(status(await show({ specialty: "Nephrology" }))).toBe("1 approved provider for nephrology in 2 of 77 counties");
    const both = await show({ specialty: "Nephrology", county: "Pontotoc" });
    expect(status(both)).toBe("1 approved provider for nephrology in Pontotoc County");
    expect(listed(both)).toEqual(["demir"]);
  });

  it("has a way back to the whole map as soon as a county or a specialty is chosen", async () => {
    const button = /<a [^>]*href="\/network"[^>]*>Reset the map<\/a>/;
    expect(await show({})).not.toContain("Reset the map");
    const chosen: Record<string, string>[] = [{ county: "Tulsa" }, { specialty: "Nephrology" }, { specialty: "Nephrology", county: "Pontotoc" }];
    for (const query of chosen) expect(await show(query)).toMatch(button);
  });
  it("takes no notice of a county or a specialty that does not exist", async () => {
    const whole = status(await show());
    for (const query of [{ county: "Atlantis" }, { specialty: "<script>" }, { county: ["Tulsa", "Creek"] }, { county: "__proto__" }]) expect(status(await show(query as unknown as Record<string, string>))).toBe(whole);
    const empty = await show({ county: "Cimarron" });
    expect(status(empty)).toBe("0 approved providers in Cimarron County");
    expect(empty).toContain("There are no providers in this county yet.");
  });
});
