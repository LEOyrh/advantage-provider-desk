// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { addressMark } from "@/server/workspace";

/** The step between a form in the browser and the account rules: this site's cookies, settings and emails. */

const PASSWORD = "correct horse battery staple";
const browser = vi.hoisted(() => ({ cookies: new Map<string, { value: string; options: Record<string, unknown> }>(), db: null as unknown, afterwards: [] as Promise<unknown>[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (work: Promise<unknown>) => void browser.afterwards.push(work) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
const nextHeaders = vi.hoisted(() => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7", cookie: [...browser.cookies].map(([name, { value }]) => `${name}=${value}`).join("; ") }),
  cookies: async () => ({
    set: (name: string, value: string, options: Record<string, unknown>) => (options?.maxAge === 0 ? browser.cookies.delete(name) : browser.cookies.set(name, { value, options })),
  }),
}));
vi.mock("next/headers", () => nextHeaders);
vi.mock("next/headers.js", () => nextHeaders); // the sign-in library asks for it by this name
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

let db: Db;
let sent: { url: string; body: { to: string[]; subject: string; text: string; html: string } }[] = [];
let mailWorks = true;
/** Set to make the email service slow. */
let holdMail: Promise<void> | null = null;

beforeAll(async () => {
  browser.db = db = await openEmbedded();
  await migrate(db);
});
beforeEach(() => {
  browser.cookies.clear();
  browser.afterwards.length = 0;
  sent = [];
  mailWorks = true;
  vi.unstubAllEnvs();
  vi.stubGlobal("fetch", async (url: string | URL, options?: { body?: string }) => {
    if (!String(url).includes("resend")) return new Response("0000000000000000000000000000000000A:1");
    await holdMail;
    sent.push({ url: String(url), body: JSON.parse(options!.body!) });
    return new Response("{}", { status: mailWorks ? 200 : 500 });
  });
});

/** The site as it starts with these settings. They are read once, when it starts. */
async function site(settings: Record<string, string>) {
  for (const name of ["VERCEL", "AUTH_SECRET", "RESEND_API_KEY", "SITE_URL"]) vi.stubEnv(name, settings[name]);
  vi.resetModules();
  delete (globalThis as { deskAuth?: unknown }).deskAuth;
  return { ...(await import("@/app/(account)/actions")), ...(await import("@/server/desk")) };
}
const LIVE = { VERCEL: "1", AUTH_SECRET: "a-secret-for-tests-0123456789-0123456789", RESEND_API_KEY: "key" };

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const finish = async () => {
  await Promise.all(browser.afterwards.splice(0));
};
const token = () => decodeURIComponent(/#(\S+)/.exec(sent.at(-1)!.body.text)![1]);

describe("a site that cannot finish a sign-up", () => {
  it.each([
    ["no secret", { VERCEL: "1", RESEND_API_KEY: "key" }],
    ["an empty secret", { VERCEL: "1", RESEND_API_KEY: "key", AUTH_SECRET: "" }],
    ["no email service", { VERCEL: "1", AUTH_SECRET: LIVE.AUTH_SECRET }],
  ])("takes nobody's details with %s", async (_, settings) => {
    const { signUp, signIn, tryOut, accountsOpen, currentAccount } = await site(settings);
    expect(accountsOpen()).toBe(false);
    expect(await signUp(null, form({ name: "Dana", email: "closed@example.com", password: PASSWORD }))).toMatchObject({ ok: false, error: expect.stringContaining("not open yet") });
    expect(await signIn(null, form({ email: "closed@example.com", password: PASSWORD }))).toMatchObject({ ok: false });
    expect(await tryOut()).toMatchObject({ ok: false, error: expect.stringContaining("not open yet") });
    expect(await currentAccount()).toBeNull();
    expect(await db.query("select id from credentialing.account")).toEqual([]);
    expect(await db.query("select id from credentialing.account_event")).toEqual([]);
  });
});

describe("the live site", () => {
  it("goes from the form to the account page, with a cookie scripts cannot read", async () => {
    const { signUp, confirm, signOut, getDesk } = await site(LIVE);
    let release = () => {};
    holdMail = new Promise((done) => (release = done));
    expect(await signUp(null, form({ name: "Dana", email: "dana@example.com", password: PASSWORD }))).toMatchObject({ ok: true });
    expect(sent).toEqual([]); // the answer does not wait for the email, so its timing says nothing
    release();
    holdMail = null;
    await finish();
    expect(sent[0].body).toMatchObject({ to: ["dana@example.com"], subject: "Confirm your email" });
    expect(sent[0].body.text).toContain("https://advantage-provider-desk.vercel.app/confirm#");
    expect(sent[0].body.html).toContain(`<a href="https://advantage-provider-desk.vercel.app/confirm#${encodeURIComponent(token())}"`);
    const [event] = await db.query<{ address_mark: string }>("select address_mark from credentialing.account_event order by id limit 1");
    expect(event.address_mark).toBe(addressMark("203.0.113.7"));

    await expect(confirm(null, form({ token: token(), password: PASSWORD }))).rejects.toThrow("went to /apply");
    expect([...browser.cookies]).toEqual([["__Secure-desk.session_token", { value: expect.any(String), options: expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", path: "/" }) }]]);
    const { findAccount } = await import("@/server/accounts");
    expect(await findAccount(await getDesk())).toMatchObject({ email: "dana@example.com" });

    await expect(signOut()).rejects.toThrow("went to /sign-in");
    expect([...browser.cookies]).toEqual([]);
    expect(await db.query("select id from credentialing.account_session")).toEqual([]);
  });

  it("logs a changed password, and deletes the account when asked", async () => {
    const { askReset, reset, signIn, deleteAccount } = await site(LIVE);
    expect(await askReset(null, form({ email: "dana@example.com" }))).toMatchObject({ ok: true });
    await finish();
    expect(await reset(null, form({ token: token(), password: "a different long password" }))).toMatchObject({ ok: true });
    expect(await db.query("select id from credentialing.account_event where what = 'password_changed' and account_id is not null")).toHaveLength(1);
    await expect(signIn(null, form({ email: "dana@example.com", password: "a different long password" }))).rejects.toThrow("went to /apply");
    await expect(deleteAccount(null, form({ password: "a different long password" }))).rejects.toThrow("went to /sign-in?note=deleted");
    expect(await db.query("select id from credentialing.account")).toEqual([]);
    expect([...browser.cookies]).toEqual([]);
    await expect(deleteAccount(null, form({ password: PASSWORD }))).rejects.toThrow("went to /sign-in?note=ended");
  });

  it("lets someone look around with one press, sends nothing, and opens no second account", async () => {
    const { tryOut, signOut, currentAccount } = await site(LIVE);
    const guests = () => db.query("select id from credentialing.account where email like '%@trial.invalid'");
    await expect(tryOut()).rejects.toThrow("went to /apply");
    await finish();
    expect(sent).toEqual([]);
    expect([...browser.cookies.keys()]).toEqual(["__Secure-desk.session_token"]);
    expect(await currentAccount()).toMatchObject({ email: expect.stringMatching(/@trial\.invalid$/) });
    await expect(tryOut()).rejects.toThrow("went to /apply");
    expect(await guests()).toHaveLength(1);
    await expect(signOut()).rejects.toThrow("went to /sign-in");
  });

  it("answers the same when the email service is down, and says so only in the system log", async () => {
    const { signUp } = await site(LIVE);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mailWorks = false;
    expect(await signUp(null, form({ name: "Dana", email: "down@example.com", password: PASSWORD }))).toMatchObject({ ok: true });
    await finish();
    expect(JSON.stringify(log.mock.calls.map((call) => call.map(String)))).toContain("The email service answered 500");
    expect(JSON.stringify(log.mock.calls.map((call) => call.map(String)))).not.toContain("down@example.com");
    log.mockRestore();
  });

  it.each([
    ["a field is missing", { email: "x@example.com" }, "Enter your name"],
    ["a field has a null byte", { name: "Da\0na", email: "x@example.com", password: PASSWORD }, "not complete"],
    ["a field is a file", { name: "Dana", email: "x@example.com", password: new File(["x"], "x") as unknown as string }, "not complete"],
    ["a field is absurdly long", { name: "Dana", email: "x@example.com", password: "x".repeat(5001) }, "not complete"],
    ["the password is far too long", { name: "Dana", email: "x@example.com", password: "x".repeat(5000) }, "at most 128"],
    ["the name is too long", { name: "x".repeat(300), email: "x@example.com", password: PASSWORD }, "at most 200"],
  ])("says what to do when %s", async (_, fields, words) => {
    const { signUp } = await site(LIVE);
    expect(await signUp(null, form(fields as unknown as Record<string, string>))).toMatchObject({ ok: false, error: expect.stringContaining(words) });
  });
});

it("prints the email in the terminal on your own computer", async () => {
  const { signUp, accountsOpen } = await site({ SITE_URL: "http://localhost:4000" });
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(accountsOpen()).toBe(true);
  expect(await signUp(null, form({ name: "Dana", email: "local@example.com", password: PASSWORD }))).toMatchObject({ ok: true });
  await finish();
  expect(sent).toEqual([]);
  expect(log.mock.calls.flat().join()).toContain("http://localhost:4000/confirm#");
  log.mockRestore();
});
