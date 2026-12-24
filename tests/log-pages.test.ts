// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";

/** The log and the alerts as people see them, and that the pages write down who looked. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/log",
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
/** Next.js fetches one of these ahead of time, so the test has to tell it from a plain link. */
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: (props: object) => createElement("a", { "data-ahead": "yes", ...props }) };
});
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const { actAs, openDemo } = await import("@/app/actions");
const { GET, HEAD } = await import("@/app/(desk)/log/download/route");
const { LIMITS } = await import("@/server/workspace");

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

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const get = (search = "", headers: Record<string, string> = {}) => GET(new Request(`https://desk.example/log/download${search}`, { headers }));
const manyLooks = (count: number) =>
  db.query(`insert into credentialing.access_event (workspace_id, at, person_id, role, what, summary) select $1::uuid, '2026-12-28T15:00:00Z', 'nora', 'coordinator', 'opened', 'Look ' || n from generate_series(1, $2::int) n`, [browser.cookies.get("desk_workspace"), count]);
const be = (person: string) => void browser.cookies.set("desk_person", person);
const PAGES = {
  log: () => import("@/app/(desk)/log/page"),
  alerts: () => import("@/app/(desk)/alerts/page"),
  "case": () => import("@/app/(desk)/cases/[id]/page"),
  profile: () => import("@/app/(desk)/network/[id]/page"),
  queue: () => import("@/app/(desk)/queue/page"),
  invitations: () => import("@/app/(desk)/invitations/page"),
};
const page = async (name: keyof typeof PAGES, params: Record<string, string> = {}, search: Record<string, string> = {}) => {
  const Page = (await PAGES[name]()).default as (props: object) => Promise<ReactNode>;
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(search) }));
  return html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
};
const lines = () =>
  db.query<{ who: string; what: string; file: string | null; summary: string }>("select person_id as who, what, case_id as file, summary from credentialing.access_event where workspace_id = $1 order by seq", [browser.cookies.get("desk_workspace")]);

describe("looking", () => {
  it("at a file is a line, for staff and for the applicant", async () => {
    be("nora");
    await page("case", { id: "marsh" });
    await page("case", { id: "marsh" }, { line: "npi" });
    be("marsh");
    await page("case", { id: "marsh" });
    expect((await lines()).map((l) => [l.who, l.what, l.file])).toEqual([["nora", "opened", "marsh"], ["marsh", "opened", "marsh"]]);
  });

  it("at a profile is a line, with the file it belongs to", async () => {
    be("ruth");
    await page("profile", { id: "marsh" });
    expect(await lines()).toEqual([{ who: "ruth", what: "opened", file: "marsh", summary: expect.stringMatching(/^Opened the profile of Joel Marsh, NPI \d{10}\.$/) }]);
    expect(await page("log", {}, { file: "marsh", kind: "opened" })).toContain("Opened the profile of Joel Marsh");
  });

  it.each([
    ["tessa", "case", { id: "marsh" }, "/invitations", "marsh", "Tried to open a file they do not have access to."],
    ["tessa", "profile", { id: "marsh" }, "/invitations", "marsh", expect.stringMatching(/^Tried to open the profile of Joel Marsh, NPI \d{10}, which their role does not allow\.$/)],
    ["tessa", "profile", { id: "nobody" }, "/invitations", null, "Tried to open a profile that was not found, which their role does not allow."],
    ["nora", "invitations", {}, "/queue", null, "Tried to open the invitations, which their role does not allow."],
    ["marsh", "invitations", {}, "/cases/marsh", null, "Tried to open the invitations, which their role does not allow."],
    ["tessa", "log", {}, "/invitations", null, "Tried to open the log, which their role does not allow."],
    ["marsh", "profile", { id: "arden" }, "/cases/marsh", "arden", expect.stringMatching(/^Tried to open the profile of Samuel Arden, /)],
    ["marsh", "log", {}, "/cases/marsh", null, "Tried to open the log, which their role does not allow."],
  ] as const)("is refused to %s for a %s, and a line", async (who, name, params, to, file, summary) => {
    be(who);
    await expect(page(name, params)).rejects.toThrow(`went to ${to}`);
    expect(await lines()).toEqual([{ who, what: "refused", file, summary }]);
  });

  it("at one profile after the other is a line for each, also when it is refused", async () => {
    be("tessa");
    for (const id of ["marsh", "lindqvist", "marsh"]) await expect(page("profile", { id })).rejects.toThrow("went to /invitations");
    expect((await lines()).map((l) => /profile of ([^,]+)/.exec(l.summary)![1])).toEqual(["Joel Marsh", "Grace Lindqvist"]);
  });

  it("is no refusal when someone is only shown the way", async () => {
    be("marsh");
    await expect(page("queue")).rejects.toThrow("went to /cases/marsh");
    expect(await lines()).toEqual([]);
  });

  it("at somebody else's file is refused, and a line", async () => {
    be("marsh");
    await expect(page("case", { id: "arden" })).rejects.toThrow("went to /cases/marsh");
    expect(await lines()).toMatchObject([{ who: "marsh", what: "refused", file: "arden" }]);
  });

  it.each([
    ["a file", "nora", () => page("case", { id: "marsh" })],
    ["a profile", "nora", () => page("profile", { id: "marsh" })],
    ["a copy of the log", "ruth", () => get()],
    ["the desk as someone else", "nora", () => actAs(form({ person: "ruth" }))],
  ] as const)("does not give anyone %s when it cannot be written down", async (_, who, look) => {
    be(who);
    await db.script("alter table credentialing.access_event add constraint broken check (false) not valid");
    try {
      await expect(look()).rejects.toThrow("broken");
    } finally {
      await db.script("alter table credentialing.access_event drop constraint broken");
    }
    expect(browser.cookies.get("desk_person")).toBe(who);
  });

  it("does not make a line for a file that is not there", async () => {
    be("nora");
    await expect(page("case", { id: "nobody" })).rejects.toThrow("not found");
    expect(await lines()).toEqual([]);
  });
});

it("writes down who acted as whom, and nothing for staying the same", async () => {
  be("nora");
  await expect(actAs(form({ person: "nora" }))).rejects.toThrow("went to");
  await expect(actAs(form({ person: "ruth" }))).rejects.toThrow("went to");
  await expect(openDemo(form({ as: "recruiter" }))).rejects.toThrow("went to /invitations");
  const [recruiter] = await db.query<{ name: string }>("select name from credentialing.person where workspace_id = $1 and id = 'tessa'", [browser.cookies.get("desk_workspace")]);
  expect(await lines()).toEqual([{ who: "nora", what: "acted_as", file: null, summary: "Switched to Ruth Adair." }, { who: "ruth", what: "acted_as", file: null, summary: `Switched to ${recruiter.name}.` }]);
});

it("says that someone went on as an applicant, because that name can be a colleague's", async () => {
  be("nora");
  await expect(actAs(form({ person: "marsh" }))).rejects.toThrow("went to /cases/marsh");
  expect(await lines()).toMatchObject([{ who: "nora", summary: "Switched to Joel Marsh, applicant." }]);
});

it("writes nothing for someone who comes in as the recruiter, because they were nobody before", async () => {
  browser.cookies.clear();
  await expect(openDemo(form({ as: "recruiter" }))).rejects.toThrow("went to /invitations");
  expect(browser.cookies.get("desk_person")).toBe("tessa");
  expect(await lines()).toEqual([]);
});

describe("the log page", () => {
  it("shows compliance who looked, with a download", async () => {
    be("nora");
    await page("case", { id: "marsh" });
    be("ruth");
    const html = await page("log");
    expect(html).toContain("Opened the file.");
    expect(html).toMatch(/<a href="\/log\/download[^>]+>Download as a spreadsheet/); // and not one that Next.js fetches ahead of time
    expect(html).toContain('data-ahead="yes"');
    const narrowed = await page("log", {}, { who: "nora", kind: "opened" });
    expect(narrowed).toContain('href="/log/download?who=nora&kind=opened"');
    expect(html).toMatch(/Checked \d+ sources/);
    expect(narrowed).not.toMatch(/Checked \d+ sources/);
    expect(await page("log", {}, { who: "marsh", kind: "downloaded" })).toContain("No entries match");
    expect(await page("log", {}, { who: "<script>", kind: "toString", file: "nobody" })).toContain('href="/log/download?"');
  });

  it("shows everyone else the changes, and says that there is more", async () => {
    be("nora");
    await page("case", { id: "marsh" });
    const html = await page("log", {}, { kind: "opened" });
    expect(html).not.toContain("Opened the file.");
    expect(html).not.toContain("Download as a spreadsheet");
    expect(html).toContain("Compliance can also see who opened each file, who was refused access,");
  });

  it("says when a desk has no room for more looks", async () => {
    be("ruth");
    await manyLooks(LIMITS.looks - 2);
    expect(await page("log")).not.toContain("Newer views are not listed.");
    expect(await (await get()).text()).not.toContain("Newer views are not listed."); // this copy is the last line but one
    expect((await (await get()).text()).split("\r\n")[1]).toContain('"The system","","incomplete","","Newer views are not listed.');
    expect(await page("log")).toContain("Newer views are not listed.");
    be("nora");
    expect(await page("log")).not.toContain("Newer views are not listed.");
  });

  it("shows who is an applicant, because they chose their own name", async () => {
    be("marsh");
    await page("case", { id: "marsh" });
    be("ruth");
    expect(await page("log", {}, { kind: "opened" })).toContain("Joel Marsh, applicant");
  });
});

describe("the download", () => {
  it("holds what the page shows, and the line about itself", async () => {
    be("ruth");
    const answer = await get();
    expect(answer.headers.get("content-disposition")).toBe('attachment; filename="log-2026-12-28.csv"');
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await answer.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // or Excel spoils every accent
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('"Ruth Adair","Compliance","downloaded","","Downloaded the log."');
    expect(text).toContain('"Joel Marsh"');
    expect((await (await get("?kind=downloaded")).text()).trim().split("\r\n")).toHaveLength(3); // the head, and a line for each copy
  });

  it("says when it is only a part", async () => {
    be("ruth");
    const answer = await get("?file=marsh");
    expect(answer.headers.get("content-disposition")).toBe('attachment; filename="log-2026-12-28-part.csv"');
    expect(await lines()).toEqual([{ who: "ruth", what: "downloaded", file: "marsh", summary: "Downloaded part of the log." }]);
  });

  it("has every line, also when the page does not show them all", async () => {
    be("ruth");
    await manyLooks(450);
    expect((await (await get("?who=nora&kind=opened")).text()).trim().split("\r\n")).toHaveLength(451);
  });

  it("does not start from another site, and not without giving a copy", async () => {
    be("ruth");
    for (const from of ["cross-site", "same-site"]) expect((await get("", { "sec-fetch-site": from })).status).toBe(403);
    expect(HEAD().status).toBe(405);
    expect(await lines()).toEqual([]);
    for (const from of ["same-origin", "none"]) expect((await get("", { "sec-fetch-site": from })).status).toBe(200);
  });

  it("is closed to everyone else, and trying is a line", async () => {
    for (const person of ["nora", "marsh", "tessa"]) {
      be(person);
      expect((await get()).status).toBe(404);
    }
    expect((await lines()).map((l) => [l.who, l.what])).toEqual([["nora", "refused"], ["marsh", "refused"], ["tessa", "refused"]]);
    browser.cookies.clear();
    expect((await get()).status).toBe(404);
  });
});

describe("the alerts", () => {
  it("say that they are a mock-up, before anything else", async () => {
    be("ruth");
    const html = await page("alerts");
    expect(html).toContain("This page is a mock-up.");
    expect(html.indexOf("This page is a mock-up.")).toBeLessThan(html.indexOf("Open"));
    expect(html).toContain("The alerts below are examples, and automatic alerts are not built yet. Anything you enter here is not saved.");
    expect(html).toContain("Ten wrong passwords on one account in 15 minutes");
    expect(html.split(">Example</p>")).toHaveLength(html.split("<h3>").length); // on each of them, for whoever sees only one
  });

  it("are for staff", async () => {
    be("marsh");
    await expect(page("alerts")).rejects.toThrow("went to /cases/marsh");
    be("tessa");
    await expect(page("alerts")).rejects.toThrow("went to /invitations");
  });
});
