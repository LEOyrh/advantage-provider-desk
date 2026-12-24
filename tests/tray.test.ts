// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dayIn } from "@/domain/dates";
import { countUnread } from "@/server/notices";
import { PASSWORD, openSite } from "./support/accounts";

/** The tray in the browser, the list on the application pages, and the hourly call from the host. */

type Site = Awaited<ReturnType<typeof openSite>>;
const browser = vi.hoisted(() => ({ visitor: null as unknown, db: null as unknown, cookies: new Map<string, string>(), renewed: [] as string[][], path: "/queue", mail: { runs: 0, fails: false } }));
const visitor = () => browser.visitor as ReturnType<Site["visitor"]> | null;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: (...what: string[]) => browser.renewed.push(what) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => browser.path,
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
const deliver = async () => {
  browser.mail.runs += 1;
  if (browser.mail.fails) throw new Error("no mail today");
  return { sent: 2, failed: 0 };
};
vi.mock("@/server/desk", () => ({
  siteAddress: "https://desk.example",
  accountsOpen: () => true,
  currentAccount: async () => visitor()?.who() ?? null,
  getDesk: async () => visitor()!.desk(),
  deliverMail: () => deliver(),
  deliverSoon: () => void deliver().catch(() => {}),
}));

const desk = await import("@/app/actions");
const apply = await import("@/app/(apply)/actions");
const { fillInSample, loadDraft, shownMark } = await import("@/server/applications");
const { findSession } = await import("@/server/session");
const { GET } = await import("@/app/api/sweep/route");

let site: Site;
beforeAll(async () => {
  site = await openSite();
  browser.db = site.db;
});
beforeEach(() => {
  Object.assign(browser, { visitor: null, path: "/queue", mail: { runs: 0, fails: false } });
  browser.cookies.clear();
  browser.renewed.length = 0;
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const PAGES = {
  notices: () => import("@/app/(desk)/notices/page"),
  "case": () => import("@/app/(desk)/cases/[id]/page"),
  apply: () => import("@/app/(apply)/apply/page"),
};
const page = async (name: keyof typeof PAGES, params: Record<string, string> = {}) => {
  const Page = (await PAGES[name]()).default as (props: object) => Promise<ReactNode>;
  return clean(renderToStaticMarkup(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) })));
};
const clean = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
const bar = async () => {
  const { default: Layout } = await import("@/app/(desk)/layout");
  return clean(renderToStaticMarkup(await (Layout as (props: object) => Promise<ReactNode>)({ children: null })));
};
const open = async (person = "nora") => {
  await expect(desk.openDemo()).rejects.toThrow("went to /overview");
  browser.cookies.set("desk_person", person);
};
const ws = () => browser.cookies.get("desk_workspace")!;
const notices = (person: string) => site.db.query<{ id: string; kind: string }>("select id, kind from credentialing.notice where workspace_id = $1 and person_id = $2 and read_at is null order by at desc, seq desc", [ws(), person]);

describe("the bar on top", () => {
  it("shows how many are new, for the person and for everyone they can act as", async () => {
    await open();
    const html = await bar();
    expect(html).toMatch(/Notices<span[^>]*>3<span class="sr-only"> new<\/span>/);
    expect(html).toMatch(/Dr\. Helen Brandt<span[^>]*>1<span/);
    expect(html).toMatch(/Dr\. Marcus Osei<\/span>/); // nothing new, so no number at all
    expect(html).toContain("Joel Marsh: notify the applicant of missing items by Dec 31, 2026.");
  });

  it("shows an applicant theirs, and no one else's", async () => {
    await open("marsh");
    const html = await bar();
    expect(html).toContain("We received your application.");
    const [{ says }] = await site.db.query<{ says: string }>("select says from credentialing.notice where workspace_id = $1 and person_id = 'nora' and kind = 'signed' limit 1", [ws()]);
    expect(says).toContain("The file is assigned to you.");
    expect(html).not.toContain("The file is assigned to you.");
  });
});

describe("opening a notice", () => {
  it("goes to the file, marks it as read, and counts again", async () => {
    await open();
    const [first] = await notices("nora");
    await expect(desk.openNotice(form({ notice: first.id }))).rejects.toThrow(/went to \/cases\/(marsh|arden)$/);
    expect((await countUnread(site.db, ws())).nora).toBe(2);
    expect(browser.renewed).toEqual([["/(desk)", "layout"]]);
  });

  it("takes whoever recruits to the invitations, because they have no part in the file", async () => {
    await open("tessa");
    const [first] = await notices("tessa");
    await expect(desk.openNotice(form({ notice: first.id }))).rejects.toThrow("went to /invitations");
  });

  it("shows whoever recruits the day and not the time", async () => {
    await open("tessa");
    const html = await page("notices");
    expect(html).toContain("the application you invited them to.");
    expect(html).not.toMatch(/\d:\d\d (AM|PM)/);
  });

  it.each(["", "nonsense", "00000000-0000-4000-8000-000000000000"])("does nothing with %j", async (id) => {
    await open();
    await expect(desk.openNotice(form({ notice: id }))).rejects.toThrow("went to /notices");
    expect((await countUnread(site.db, ws())).nora).toBe(3);
  });

  it("does not open somebody else's", async () => {
    await open("marsh");
    const [theirs] = await notices("nora");
    await expect(desk.openNotice(form({ notice: theirs.id }))).rejects.toThrow("went to /notices");
    expect((await countUnread(site.db, ws())).nora).toBe(3);
  });

  it("can mark the ones on the page, for this person alone", async () => {
    await open();
    const ids = (await notices("nora")).map((n) => n.id);
    expect(await bar()).toContain(`name="shown" value="${ids.join(",")}"`);
    const [theirs] = await notices("marsh");
    await desk.readNotices(form({ shown: [...ids.slice(0, 2), theirs.id].join(",") }));
    expect(await countUnread(site.db, ws())).toMatchObject({ nora: 1, marsh: 1, brandt: 1 });
    await desk.readNotices(form({}));
    expect(await countUnread(site.db, ws())).toMatchObject({ nora: 1 });
  });

  it("offers to mark only what the bar shows", async () => {
    await open();
    await site.db.query(
      `insert into credentialing.notice (workspace_id, id, person_id, kind, about, says, at) select $1::uuid, gen_random_uuid(), 'nora', 'answered', 'x' || n, 'Something came.', '2026-12-28T15:00:00Z' from generate_series(1, 5) n`,
      [ws()],
    );
    const ids = (await notices("nora")).map((n) => n.id);
    expect(ids).toHaveLength(8);
    expect(await bar()).toContain(`name="shown" value="${ids.slice(0, 5).join(",")}"`);
  });
});

describe("the page with all of them", () => {
  it("shows the email as it goes out, and says that nobody gets it", async () => {
    await open();
    const html = await page("notices");
    expect(html).toContain("We need something from you");
    expect(html).toContain("https://desk.example/sign-in");
    expect(html).toContain("Nora Pell is a sample person, so no emails are sent.");
    expect(html).toContain("Mark these as read");
    await desk.readNotices(form({ shown: (await notices("nora")).map((n) => n.id).join(",") }));
    expect(await page("notices")).not.toContain("Mark these as read");
  });

  it("is open to every role", async () => {
    await open();
    for (const person of ["tessa", "marsh", "osei", "ruth"]) {
      browser.cookies.set("desk_person", person);
      expect(await page("notices")).toContain("<h1>Notices</h1>");
    }
  });
});

it("shows on the file who was told, and whether they opened it", async () => {
  await open("marsh");
  await desk.readNotices(form({ shown: (await notices("marsh")).map((n) => n.id).join(",") }));
  browser.cookies.set("desk_person", "nora");
  const html = await page("case", { id: "marsh" });
  const part = html.slice(html.indexOf("Notifications sent"));
  expect(part).toMatch(/Joel Marsh<\/span><span>We received your application\..*?Opened Dec/);
  expect(part).toMatch(/Nora Pell<\/span><span>Joel Marsh sent an application.*?Not opened yet\./);
});

it("tries the outbox after every change", async () => {
  await open();
  const asked = new FormData();
  for (const [name, value] of [["caseId", "marsh"], ["message", "Please send this document to us."], ["line", "state_drug_registration"]]) asked.append(name, value);
  expect(await desk.askApplicant(null, asked)).toMatchObject({ ok: true });
  expect(browser.mail.runs).toBe(1);
  expect(await desk.askApplicant(null, asked)).toMatchObject({ ok: false });
  expect(browser.mail.runs).toBe(1);
});

describe("the application pages", () => {
  const signed = async (email: string) => {
    const them = await site.member(email);
    browser.visitor = them;
    const { id } = (await them.who())!;
    await fillInSample(site.db, id);
    const { answers } = await loadDraft(site.db, id);
    await expect(apply.signApplication(null, form({ typedName: answers.name, password: PASSWORD, agreed: "yes", shown: shownMark(answers) }))).rejects.toThrow("went to /apply/sent/");
    return them;
  };

  it("show what is new before a file is open, and open it as the applicant", async () => {
    await signed("dana@example.com");
    expect(browser.mail.runs).toBe(1);
    const html = await page("apply");
    expect(html).toContain("New updates");
    expect(html).toMatch(/New: <\/span><span[^>]*>We received your application\./);
    const [, id] = /value="([^"]+)"[^>]*name="notice"/.exec(html)!;
    await expect(apply.openNews(form({ notice: id }))).rejects.toThrow(/went to \/cases\/application-/);
    expect(browser.cookies.get("desk_person")).toMatch(/^application-/);
    expect(await page("apply")).not.toContain("New updates");
    expect(await page("notices")).toContain("Yours go to dana@example.com.");
  });

  it("open nothing for someone else", async () => {
    await signed("sam@example.com");
    const [, id] = /value="([^"]+)"[^>]*name="notice"/.exec(await page("apply"))!;
    browser.visitor = await site.member("eve@example.com");
    await expect(apply.openNews(form({ notice: id }))).rejects.toThrow(/went to \/apply$/);
    expect(browser.cookies.size).toBe(0);
    browser.visitor = null;
    await expect(apply.openNews(form({ notice: id }))).rejects.toThrow("went to /sign-in?note=ended");
  });
});

describe("the first look of the day", () => {
  const forget = () => site.db.query("update credentialing.workspace set reminded_on = '2026-12-01' where id = $1", [ws()]);
  const reminded = async () => (await site.db.query<{ on: string }>("select reminded_on::text as on from credentialing.workspace where id = $1", [ws()]))[0].on;

  it("looks a desk over for deadlines", async () => {
    await open();
    await forget();
    const session = (await findSession())!;
    expect(await reminded()).toBe(dayIn(session.now));
  });

  it("shows the page even when that fails", async () => {
    await open();
    await forget();
    await site.db.script("alter table credentialing.workspace add constraint broken check (reminded_on < '2026-12-02') not valid");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await findSession())!.person.id).toBe("nora");
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    await site.db.script("alter table credentialing.workspace drop constraint broken");
  });
});

describe("the hourly call", () => {
  const call = (authorization?: string) => GET(new Request("https://desk.example/api/sweep", { headers: authorization ? { authorization } : {} }));

  it("answers nobody who does not know the secret", async () => {
    vi.stubEnv("CRON_SECRET", "a-secret-between-two");
    for (const wrong of [undefined, "", "a-secret-between-two", "Bearer ", "Bearer a-secret-between-tw", "Bearer a-secret-between-two2"]) expect((await call(wrong)).status, wrong).toBe(401);
    expect(browser.mail.runs).toBe(0);
  });

  it("is closed when no secret is set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    for (const guess of [undefined, "Bearer ", "Bearer undefined"]) expect((await call(guess)).status).toBe(401);
  });

  it("looks for deadlines, sends what waits, and cleans up", async () => {
    vi.stubEnv("CRON_SECRET", "a-secret-between-two");
    const guest = site.visitor();
    await guest.tryOut();
    await site.db.query("update credentialing.account set created_at = now() - interval '2 days' where email like '%trial.invalid'");
    await site.db.query("update credentialing.workspace set reminded_on = null where account_id is not null");
    const answer = await call("Bearer a-secret-between-two");
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ reminded: 2, claims: 0, mail: { sent: 2, failed: 0 }, failed: [] });
    expect(await site.db.query("select id from credentialing.account where email like '%trial.invalid'")).toEqual([]);
  });

  it("goes on after a step that fails, and says so to the host", async () => {
    vi.stubEnv("CRON_SECRET", "a-secret-between-two");
    browser.mail.fails = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await site.visitor().tryOut();
    await site.db.query("update credentialing.account set created_at = now() - interval '2 days' where email like '%trial.invalid'");
    const answer = await call("Bearer a-secret-between-two");
    expect([answer.status, (await answer.json()).failed]).toEqual([500, ["sending of mail"]]);
    expect(await site.db.query("select id from credentialing.account where email like '%trial.invalid'")).toEqual([]);
    log.mockRestore();
  });
});
