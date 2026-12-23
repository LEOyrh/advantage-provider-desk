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
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const { actAs, openDemo } = await import("@/app/actions");
const { GET } = await import("@/app/(desk)/log/download/route");

let db: Db;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  browser.cookies.clear();
  await expect(openDemo()).rejects.toThrow("went to /queue");
});

const be = (person: string) => void browser.cookies.set("desk_person", person);
const PAGES = {
  log: () => import("@/app/(desk)/log/page"),
  alerts: () => import("@/app/(desk)/alerts/page"),
  "case": () => import("@/app/(desk)/cases/[id]/page"),
  profile: () => import("@/app/(desk)/network/[id]/page"),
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

  it("at a profile is a line", async () => {
    be("ruth");
    await page("profile", { id: "lindqvist" });
    expect(await lines()).toMatchObject([{ who: "ruth", what: "opened", file: null, summary: "Opened the profile of Grace Lindqvist." }]);
  });

  it("at somebody else's file is refused, and a line", async () => {
    be("marsh");
    await expect(page("case", { id: "arden" })).rejects.toThrow("went to /cases/marsh");
    expect(await lines()).toMatchObject([{ who: "marsh", what: "refused", file: "arden" }]);
  });

  it("shows nothing when it cannot be written down", async () => {
    be("nora");
    await db.script("alter table credentialing.access_event add constraint broken check (what <> 'opened') not valid");
    await expect(page("case", { id: "marsh" })).rejects.toThrow("broken");
    await db.script("alter table credentialing.access_event drop constraint broken");
  });

  it("does not make a line for a file that is not there", async () => {
    be("nora");
    await expect(page("case", { id: "nobody" })).rejects.toThrow("not found");
    expect(await lines()).toEqual([]);
  });
});

it("writes down who acted as whom, and nothing for staying the same", async () => {
  be("nora");
  const form = (person: string) => {
    const data = new FormData();
    data.set("person", person);
    return data;
  };
  await expect(actAs(form("nora"))).rejects.toThrow("went to");
  await expect(actAs(form("ruth"))).rejects.toThrow("went to");
  expect(await lines()).toEqual([{ who: "nora", what: "acted_as", file: null, summary: "Went on as Ruth Adair." }]);
});

describe("the log page", () => {
  it("shows compliance who looked, with a download", async () => {
    be("nora");
    await page("case", { id: "marsh" });
    be("ruth");
    const html = await page("log");
    expect(html).toContain("Opened the file.");
    expect(html).toContain("Download as a spreadsheet");
    const narrowed = await page("log", {}, { who: "nora", kind: "opened" });
    expect(narrowed).toContain('href="/log/download?who=nora&kind=opened"');
    expect(narrowed).not.toContain("Asked 9");
    expect(await page("log", {}, { who: "marsh", kind: "downloaded" })).toContain("Nothing matches.");
    expect(await page("log", {}, { who: "<script>", kind: "toString", file: "nobody" })).toContain('href="/log/download?"');
  });

  it("shows everyone else the changes, and says that there is more", async () => {
    be("nora");
    await page("case", { id: "marsh" });
    const html = await page("log", {}, { kind: "opened" });
    expect(html).not.toContain("Opened the file.");
    expect(html).not.toContain("Download as a spreadsheet");
    expect(html).toContain("Compliance also sees who opened which file.");
  });
});

describe("the download", () => {
  const get = (search = "") => GET(new Request(`https://desk.example/log/download${search}`));

  it("holds what the page shows, and the line about itself", async () => {
    be("ruth");
    const answer = await get();
    expect(answer.headers.get("content-disposition")).toBe('attachment; filename="log-2026-12-28.csv"');
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
    const text = await answer.text();
    expect(text).toContain('"Ruth Adair","downloaded","","Downloaded the log."');
    expect(text).toContain('"Joel Marsh"');
    expect((await (await get("?kind=downloaded")).text()).trim().split("\r\n")).toHaveLength(2);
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
    expect(html.indexOf("This page is a mock-up.")).toBeLessThan(html.indexOf("Waiting for someone"));
    expect(html).toContain("Ten wrong passwords on one account in 15 minutes");
  });

  it("are for staff", async () => {
    be("marsh");
    await expect(page("alerts")).rejects.toThrow("went to /cases/marsh");
    be("tessa");
    await expect(page("alerts")).rejects.toThrow("went to /invitations");
  });
});
