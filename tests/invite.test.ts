// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_DOCTORS } from "@/domain/application";
import { INVITED, PEOPLE } from "@/seed/world";
import { loadDraft } from "@/server/applications";
import { invite, loadInvitations } from "@/server/invitations";
import { openSite } from "./support/accounts";

/** The pages around an invitation: the list, the letter somebody opens, and the way through signing up. */

type Site = Awaited<ReturnType<typeof openSite>>;
const browser = vi.hoisted(() => ({ visitor: null as unknown, db: null as unknown, cookies: new Map<string, string>(), path: "/invitations" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => browser.path,
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
    delete: (name: string) => browser.cookies.delete(name),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));
vi.mock("@/server/desk", () => ({
  siteAddress: "https://desk.example",
  accountsOpen: () => true,
  currentAccount: async () => (browser.visitor as ReturnType<Site["visitor"]> | null)?.who() ?? null,
}));

const demo = await import("@/app/actions");
const { acceptInvitation, openInvitation } = await import("@/app/(apply)/actions");
const { default: Invitations } = await import("@/app/(desk)/invitations/page");
const { default: Invite } = await import("@/app/(apply)/invite/page");
const { Letter } = await import("@/components/letter");
const { default: Apply } = await import("@/app/(apply)/apply/page");
const { default: SignUp } = await import("@/app/(account)/sign-up/page");
const { Shell } = await import("@/components/shell");

const ROBIN = SAMPLE_DOCTORS[0];
let site: Site;
let count = 0;
const someone = () => site.member(`guest-${(count += 1)}@example.com`);
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const html = async (element: Promise<React.ReactNode>) => renderToStaticMarkup(await element);
const letter = async (code: string) => renderToStaticMarkup(Letter({ code, opened: await openInvitation(code) }));
const desk = () => ({ db: site.db, workspaceId: browser.cookies.get("desk_workspace")!, person: PEOPLE.find((p) => p.id === "tessa")!, now: new Date() });
const robin = async (at = desk()) => (await loadInvitations(at)).find((i) => i.npi === ROBIN.npi)!;
async function invited() {
  const made = await invite(desk(), null);
  if (!made.ok) throw new Error(made.error);
  return made.code;
}

beforeAll(async () => {
  site = await openSite();
  browser.db = site.db;
});
beforeEach(async () => {
  Object.assign(browser, { visitor: null, path: "/invitations" });
  browser.cookies.clear();
  await expect(demo.openDemo(form({ as: "recruiter" }))).rejects.toThrow("went to /invitations");
});

describe("the desk of whoever recruits", () => {
  it("opens from the front door, on the invitations", async () => {
    const page = await html(Invitations());
    expect(browser.cookies.get("desk_person")).toBe("tessa");
    for (const { name } of INVITED) expect(page).toContain(name);
    expect(page.indexOf("Follow up first")).toBeLessThan(page.indexOf("In progress"));
    expect(page.indexOf("Nadia Petrov")).toBeLessThan(page.indexOf("In progress"));
  });

  it.each(["queue", "network", "monitoring", "rules", "log"])("has no %s", async (name) => {
    const { default: Page } = await import(`@/app/(desk)/${name}/page.tsx`);
    await expect(Page({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).rejects.toThrow("went to /invitations");
  });

  it("has no files", async () => {
    const { default: File } = await import("@/app/(desk)/cases/[id]/page");
    await expect(File({ params: Promise.resolve({ id: "marsh" }), searchParams: Promise.resolve({}) })).rejects.toThrow("went to /invitations");
  });

  it("shows only the page they have", () => {
    const bar = (id: string) => renderToStaticMarkup(Shell({ person: PEOPLE.find((p) => p.id === id)!, people: PEOPLE, today: "2026-12-28", owned: false, latest: [], unread: {} } as never));
    expect([bar("tessa").includes('href="/invitations"'), bar("tessa").includes('href="/network"'), bar("tessa").includes('href="/log"')]).toEqual([true, false, false]);
    expect([bar("ruth").includes('href="/invitations"'), bar("ruth").includes('href="/log"')]).toEqual([true, true]);
    expect([bar("nora").includes('href="/invitations"'), bar("nora").includes('href="/log"')]).toEqual([false, true]);
  });

  it("says that the date is the date of the demo, except on a desk with an account", () => {
    const bar = (owned: boolean) => renderToStaticMarkup(Shell({ person: PEOPLE[0], people: PEOPLE, today: "Dec 31, 2026", owned, latest: [], unread: {} } as never));
    expect(bar(false)).toMatch(/<span data-help="This demo has its own calendar[^"]*"[^>]*>Demo date: Dec 31, 2026<\/span>/);
    expect(bar(true)).toContain(">Dec 31, 2026</span>");
    expect(bar(true)).not.toContain("Demo date");
  });

  it.each([["nora", "/queue"], ["ike", "/queue"], ["marsh", "/cases/marsh"]])("sends %s back to %s", async (id, to) => {
    browser.cookies.set("desk_person", id);
    await expect(Invitations()).rejects.toThrow(`went to ${to}`);
  });

  it("follows someone who changes places", async () => {
    await expect(demo.actAs(form({ person: "nora", from: "/invitations" }))).rejects.toThrow(/went to \/queue$/);
    await expect(demo.actAs(form({ person: "ruth", from: "/invitations" }))).rejects.toThrow(/went to \/invitations$/);
    await expect(demo.actAs(form({ person: "tessa", from: "/log" }))).rejects.toThrow(/went to \/invitations$/);
  });

  it("gives the link once, on this site's own address, with the code where no request log sees it", async () => {
    const made = await demo.inviteProvider(null, form({ npi: "" }));
    expect(made).toMatchObject({ ok: true, name: ROBIN.name, from: "Tessa Boone", link: expect.stringMatching(/^https:\/\/desk\.example\/invite#[\w-]{22}$/) });
    expect(await html(Invitations())).not.toContain("/invite#");
    expect(await demo.newLink(null, form({ invitation: (await robin()).id }))).toMatchObject({ ok: true, link: expect.not.stringContaining((made as { link: string }).link) });
  });

  it("is still there after a look at one's own desk", async () => {
    const samples = browser.cookies.get("desk_workspace");
    const { rememberWorkspace } = await import("@/server/session");
    const own = crypto.randomUUID();
    await site.db.query("insert into credentialing.workspace (id, account_id) values ($1, $2)", [own, (await (await someone()).who())!.id]);
    await site.db.query("insert into credentialing.person (workspace_id, id, name, role) values ($1, 'nora', 'Nora', 'coordinator')", [own]);
    await rememberWorkspace(own);
    expect(browser.cookies.get("desk_workspace")).toBe(own);
    await expect(demo.openDemo()).rejects.toThrow("went to /overview");
    expect(browser.cookies.get("desk_workspace")).toBe(samples);
  });
});

describe("the invitation somebody opens", () => {
  it("says who it is from and what is known, and starts nothing by being opened", async () => {
    const code = await invited();
    const page = await letter(code);
    for (const words of [ROBIN.name, ROBIN.npi, "Tessa Boone", "but not your answers", "This is a prototype, not a real plan", "Start my application"]) expect(page).toContain(words);
    expect(page.indexOf("This is a prototype")).toBeLessThan(page.indexOf("Start my application"));
    // Mail filters open every link. That must not look like a doctor who has started.
    expect(await robin()).toMatchObject({ part: null, movedOn: null });
    expect(browser.cookies.has("desk_invitation")).toBe(false);
  });

  it("has nothing in it before the browser has asked with the code", async () => {
    await invited();
    const page = renderToStaticMarkup(Invite());
    expect(page).toContain("Opening your invitation");
    expect(page).not.toContain(ROBIN.name);
    expect(renderToStaticMarkup(Letter({ code: "", opened: null }))).toContain("Reload this page");
  });

  it.each([undefined, null, 5, {}, ["x"], "", "x".repeat(5000)])("has no letter for %j in place of a code", async (code) => expect(await openInvitation(code as string)).toEqual({ state: "gone" }));

  it("explains a link that is wrong or was replaced", async () => {
    const page = await letter("x".repeat(22));
    expect(page).toContain("This link is no longer valid");
    expect(page).toContain('href="/apply"');
    expect(await acceptInvitation(null, form({ code: "x".repeat(22) }))).toMatchObject({ ok: false, error: expect.stringContaining("is no longer valid") });
    expect(browser.cookies.has("desk_invitation")).toBe(false);
  });

  it("waits while someone makes an account, with their name filled in", async () => {
    const code = await invited();
    await expect(acceptInvitation(null, form({ code }))).rejects.toThrow("went to /sign-up");
    const page = await html(SignUp());
    expect(page).toContain(`value="${ROBIN.name}"`);
    expect(page).toContain("You can continue with your invitation from Tessa Boone");
    expect(await robin()).toMatchObject({ part: null });

    const guest = await someone();
    browser.visitor = guest;
    const welcome = await html(Apply());
    expect(welcome).toContain("Tessa Boone invited you");
    expect(welcome).toContain(`value="${code}"`);
    await expect(acceptInvitation(null, form({ code }))).rejects.toThrow("went to /apply/you");
    expect(browser.cookies.has("desk_invitation")).toBe(false);
    expect((await loadDraft(site.db, (await guest.who())!.id)).answers).toMatchObject({ npi: ROBIN.npi, name: ROBIN.name });
    const after = await html(Apply());
    expect(after).toContain("Welcome back");
    expect(after).toContain("Tessa Boone invited you and can see your progress but not your answers.");
  });

  it("tells the one who started from everybody else", async () => {
    const code = await invited();
    const guest = await someone();
    browser.visitor = guest;
    await expect(acceptInvitation(null, form({ code }))).rejects.toThrow("went to /apply/you");
    expect(await letter(code)).toContain("You have already started");
    for (const other of [null, await someone()]) {
      browser.visitor = other;
      const page = await letter(code);
      expect(page).toContain("This invitation is in use");
      expect(page).not.toContain(ROBIN.name);
      expect(page).not.toContain(ROBIN.npi);
      expect(await openInvitation(code)).toEqual({ state: "used", from: "Tessa Boone" });
    }
    // A new link is for whoever gets it next.
    const again = (await demo.newLink(null, form({ invitation: (await robin()).id }))) as { link: string };
    const fresh = again.link.split("#")[1];
    expect(await letter(fresh)).toContain("Start my application");
    browser.visitor = guest;
    expect(await letter(fresh)).toContain("You have already started");
    await expect(acceptInvitation(null, form({ code: fresh }))).rejects.toThrow("went to /apply/you");
  });

  it("does not greet anyone with an invitation that is taken", async () => {
    const code = await invited();
    browser.cookies.set("desk_invitation", code);
    const guest = await someone();
    browser.visitor = guest;
    await expect(acceptInvitation(null, form({ code }))).rejects.toThrow("went to /apply/you");
    browser.cookies.set("desk_invitation", code);
    browser.visitor = await someone();
    expect(await html(Apply())).not.toContain("invited you");
  });
});
