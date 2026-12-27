// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHash } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { deleteAccount, emailMark, signIn, signUp, writeEvent } from "@/server/accounts";
import { RULES } from "@/server/auth";
import { linksIn, sendWithResend, withButtons, type Email } from "@/server/email";
import { LEAKED, OTHER, PASSWORD, SECRET, SITE, no, ok, openSite, token } from "./support/accounts";

/** Signing up and in, a forgotten password, staying signed in, and what is kept. The limits have a file of their own. */

let site: Awaited<ReturnType<typeof openSite>>;
beforeAll(async () => {
  site = await openSite();
});
beforeEach(() => {
  site.inbox.length = 0;
  site.asked.length = 0;
});
const last = () => token(site.inbox.at(-1)!);
const rows = (sql: string, params: unknown[] = []) => site.db.query(sql, params);

describe("signing up", () => {
  it("goes from a form to a confirmed account", async () => {
    const dana = site.visitor();
    ok(await dana.signUp(" Dana@Example.com "));
    expect(site.inbox).toMatchObject([{ to: "dana@example.com", subject: "Confirm your email" }]);
    expect(site.inbox[0].text).toContain(`${SITE}/confirm#`);
    expect(await dana.who()).toBeNull();

    ok(await dana.confirm());
    expect(await dana.who()).toMatchObject({ name: "Dana Whitfield", email: "dana@example.com" });
    await dana.signOut();
    expect(await dana.who()).toBeNull();
    ok(await dana.signIn("DANA@example.com"));
    expect(await site.events("dana@example.com")).toEqual(["sign_up_asked", "mail_sent", "sign_in_tried", "confirmed", "signed_in", "signed_out", "sign_in_tried", "signed_in"]);
  });

  it("keeps no password, no browser and no address", async () => {
    await site.member("plain@example.com");
    const everything = JSON.stringify([await rows("select * from credentialing.credential"), await rows("select * from credentialing.account_session"), await rows("select * from credentialing.account_event")]);
    expect(everything).not.toContain(PASSWORD);
    expect(everything).not.toContain("plain@example.com");
    expect(everything).not.toContain("Some Browser");
    expect(await rows("select id from credentialing.account_session where address is not null or browser is not null")).toEqual([]);
  });

  it("makes the mark of an email with the secret", async () => {
    await site.member("marked@example.com");
    const plain = createHash("sha256").update("marked@example.com").digest("hex");
    expect(await rows("select id from credentialing.account_event where email_mark = $1", [plain])).toEqual([]);
    expect(emailMark("one secret", "marked@example.com")).not.toBe(emailMark("another secret", "marked@example.com"));
  });

  it("says the same thing when the email is taken, and tells its owner", async () => {
    await site.member("taken@example.com");
    const free = await site.visitor().signUp("free@example.com");
    site.inbox.length = 0;
    const taken = await site.visitor().signUp("taken@example.com", OTHER, "Somebody Else");
    expect(JSON.stringify(taken).replace("taken@", "free@")).toBe(JSON.stringify(free));
    expect(site.inbox).toMatchObject([{ to: "taken@example.com", subject: "You already have an account" }]);
    expect(site.inbox[0].text).not.toContain("#");
    no(await site.visitor().signIn("taken@example.com", OTHER), "do not match");
  });

  it("does not say whether the email was free to someone who signs up with it and then signs in", async () => {
    await site.member("owned@example.com");
    const stranger = site.visitor();
    await stranger.signUp("owned@example.com", OTHER);
    await stranger.signUp("unowned@example.com", OTHER);
    expect(await stranger.signIn("owned@example.com", OTHER)).toEqual(await stranger.signIn("unowned@example.com", OTHER));
  });

  it("answers before it does anything that depends on whether there is an account", async () => {
    const jobs: Promise<unknown>[] = [];
    let release = () => {};
    const gate = new Promise<void>((open) => (release = open));
    const slow = { ...site.visitor().desk(), later: (work: Promise<unknown>) => void jobs.push(work) };
    const held = { ...slow, auth: { ...slow.auth, api: { ...slow.auth.api, signUpEmail: () => gate, sendVerificationEmail: () => gate } } } as unknown as typeof slow;
    ok(await signUp(held, { name: "Dana", email: "slow@example.com", password: PASSWORD }));
    await site.visitor().signUp("waiting@example.com");
    no(await signIn(held, { email: "waiting@example.com", password: PASSWORD }), "not confirmed yet");
    expect(jobs).toHaveLength(2);
    release();
    await Promise.all(jobs);
  });

  it("does not let a stranger use your email and your click", async () => {
    ok(await site.visitor().signUp("victim@example.com", OTHER, "A Stranger"));
    no(await site.visitor().confirm(last(), "what the victim would type"), "not the password you chose when you signed up");
    expect(await rows("select email_confirmed as confirmed from credentialing.account where email = 'victim@example.com'")).toEqual([{ confirmed: false }]);
  });

  it("lets the owner of an inbox start over after a stranger, with their own name", async () => {
    ok(await site.visitor().signUp("mine@example.com", OTHER, "A Stranger"));
    const old = last();
    const owner = site.visitor();
    ok(await owner.signUp("mine@example.com", PASSWORD, "The Owner"));
    no(await site.visitor().confirm(old), "too old");
    ok(await owner.confirm());
    expect(await owner.who()).toMatchObject({ name: "The Owner" });
    no(await site.visitor().signIn("mine@example.com", OTHER), "do not match");
  });

  it("never replaces an account that is confirmed", async () => {
    const dana = await site.member("kept@example.com");
    ok(await site.visitor().signUp("kept@example.com", OTHER, "Somebody Else"));
    expect(await dana.who()).toMatchObject({ name: "Dana Whitfield" });
    ok(await dana.signIn("kept@example.com"));
  });

  it("makes one account when two sign-ups arrive together", async () => {
    const both = await Promise.all([site.visitor().signUp("twice@example.com"), site.visitor().signUp("twice@example.com")]);
    both.forEach(ok);
    expect(await rows("select id from credentialing.account where email = 'twice@example.com'")).toHaveLength(1);
  });

  it.each([
    ["", PASSWORD, "Enter your name"],
    ["x".repeat(201), PASSWORD, "at most 200"],
    ["Dana 123-45-6789", PASSWORD, "looks like a Social Security number"],
    ["Dana", "fourteen chars", "at least 15"],
    ["Dana", "🙂".repeat(8), "at least 15"],
    ["Dana", "x".repeat(129), "at most 128"],
    ["Dana", LEAKED, "data breach"],
  ])("refuses name %j with password %j", async (name, password, words) => {
    no(await site.visitor().signUp("bad@example.com", password, name), words);
    expect(await rows("select id from credentialing.account where email = 'bad@example.com'")).toEqual([]);
  });
  it.each(["not an email", "a@b", `${"x".repeat(250)}@example.com`])("refuses %j as an email", async (email) => {
    no(await site.visitor().signUp(email), "email address");
    no(await site.visitor().askReset(email), "email address");
  });
  it("takes a password of exactly 15 characters, and one with spaces around it", async () => {
    ok(await site.visitor().signUp("fifteen@example.com", "fifteen chars.."));
    const spaced = site.visitor();
    ok(await spaced.signUp("spaced@example.com", `  ${PASSWORD}  `));
    no(await spaced.confirm(last(), PASSWORD), "not the password");
    ok(await spaced.confirm(last(), `  ${PASSWORD}  `));
  });

  it("sends only the first five characters of a password's hash", async () => {
    await site.visitor().signUp("hash@example.com");
    expect(site.asked).toEqual([expect.stringMatching(/^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/)]);
  });

  it.each(["down", "silent"] as const)("signs nobody up when the list of leaked passwords is %s", async (answer) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    site.leaks.answer = answer;
    try {
      const waiting = site.visitor().signUp("down@example.com");
      await vi.advanceTimersByTimeAsync(5000);
      no(await waiting, "not responding");
    } finally {
      site.leaks.answer = "works";
      vi.useRealTimers();
      log.mockRestore();
    }
    expect(await rows("select id from credentialing.account where email = 'down@example.com'")).toEqual([]);
  });

  it("refuses an old, changed or made-up link", async () => {
    const dana = site.visitor();
    ok(await dana.signUp("link@example.com"));
    const good = last();
    const [head, body] = good.split(".");
    for (const bad of ["", "made-up", `${good.slice(0, -4)}AAAA`, `${head}.${body}.`]) no(await dana.confirm(bad), "too old or was already used");
    await at(61, async () => no(await dana.confirm(good), "too old or was already used"));
    await at(59, async () => ok(await dana.confirm(good)));
  });

  it("does not take a link it did not make, even to say no", async () => {
    // Otherwise the answer would differ for an email that has an account.
    await site.member("real-one@example.com");
    const { SignJWT } = await import("jose");
    const forged = (email: string) => new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode("not our secret, but long enough"));
    for (const email of ["real-one@example.com", "nobody-here@example.com"]) no(await site.visitor().confirm(await forged(email)), "too old");
    expect(await site.events("nobody-here@example.com")).toEqual([]);
  });
});

/** Runs something as if it were `minutes` from now, for the parts that ask this computer and not the database. */
async function at(minutes: number, work: () => Promise<void>) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + minutes * 60_000 });
  try {
    await work();
  } finally {
    vi.useRealTimers();
  }
}

describe("signing in", () => {
  it("gives a wrong password and an unknown email the same answer", async () => {
    await site.member("known@example.com");
    expect(await site.visitor().signIn("known@example.com", OTHER)).toEqual(await site.visitor().signIn("unknown@example.com", OTHER));
  });

  it("sends a new link to someone who has not confirmed, and only with the right password", async () => {
    await site.visitor().signUp("later@example.com");
    site.inbox.length = 0;
    no(await site.visitor().signIn("later@example.com", OTHER), "Check your inbox");
    expect(site.inbox).toEqual([]);
    no(await site.visitor().signIn("later@example.com"), "Check your inbox");
    expect(site.inbox).toMatchObject([{ to: "later@example.com", subject: "Confirm your email" }]);
    ok(await site.visitor().confirm());
  });

  it("does not outlive a password that changed while it was under way", async () => {
    await site.member("race@example.com");
    const thief = site.visitor();
    const desk = thief.desk();
    const api = { ...desk.auth.api };
    // The old password was right a moment ago. Then the owner changed it.
    const slow = async (input: Parameters<typeof api.signInEmail>[0]) => {
      const entered = await api.signInEmail(input);
      await writeEvent(site.db, "password_changed", { mark: emailMark(SECRET, "race@example.com") });
      return entered;
    };
    no(await signIn({ ...desk, auth: { ...desk.auth, api: { ...api, signInEmail: slow } } as unknown as typeof desk.auth }, { email: "race@example.com", password: PASSWORD }), "do not match");
    expect(await thief.who()).toBeNull();
  });
});

describe("staying signed in", () => {
  const rewind = (column: "last_seen_at" | "expires_at", minutes: number, email: string) =>
    rows(`update credentialing.account_session s set ${column} = ${column} - make_interval(mins => $1::int) from credentialing.account a where a.id = s.account_id and a.email = $2`, [minutes, email]);

  it("ends after half an hour without a request, for a copied cookie too", async () => {
    const dana = await site.member("idle@example.com");
    await rewind("last_seen_at", 29, "idle@example.com");
    expect(await dana.who()).not.toBeNull();
    await rewind("last_seen_at", 29, "idle@example.com");
    expect(await dana.who()).not.toBeNull(); // the last request counted
    await rewind("last_seen_at", 31, "idle@example.com");
    expect(await dana.who()).toBeNull();
    expect(await dana.who()).toBeNull();
    expect((await site.events("idle@example.com")).filter((e) => e === "timed_out")).toHaveLength(1);
  });

  it("ends after a day no matter what", async () => {
    const dana = await site.member("day@example.com");
    await site.member("cleared@example.com");
    await rewind("expires_at", 24 * 60 - 1, "day@example.com");
    expect(await dana.who()).not.toBeNull();
    await rewind("expires_at", 2, "day@example.com");
    expect(await dana.who()).toBeNull();
    await rewind("last_seen_at", 31, "cleared@example.com");
    await site.visitor().signIn("day@example.com"); // whoever signs in next clears away what has ended
    expect(await rows("select id from credentialing.account_session where expires_at < now() or last_seen_at < now() - interval '30 minutes'")).toEqual([]);
  });

  it("does not believe a cookie that was changed", async () => {
    const dana = await site.member("cookie@example.com");
    const [[key, good]] = [...dana.jar];
    for (const changed of [`${good.startsWith("x") ? "y" : "x"}${good.slice(1)}`, good.replace(".", ".A")]) {
      dana.jar.set(key, changed);
      expect(await dana.who()).toBeNull();
    }
    dana.jar.set(key, good);
    expect(await dana.who()).not.toBeNull();
  });

  it("clears away old sessions, used-up links and accounts nobody confirmed", async () => {
    await site.member("old-session@example.com");
    await rewind("last_seen_at", 31, "old-session@example.com");
    await site.visitor().askReset("old-session@example.com");
    await rows("update credentialing.one_time_code set expires_at = now() - interval '1 minute'");
    await site.visitor().signUp("forgotten@example.com");
    await rows("update credentialing.account set created_at = now() - interval '8 days' where email in ('forgotten@example.com', 'old-session@example.com')");
    await site.visitor().signUp("somebody@example.com");
    expect(await rows("select s.id from credentialing.account_session s join credentialing.account a on a.id = s.account_id where a.email = 'old-session@example.com'")).toEqual([]);
    expect(await rows("select id from credentialing.one_time_code")).toEqual([]);
    expect(await rows("select email from credentialing.account where email in ('forgotten@example.com', 'old-session@example.com')")).toEqual([{ email: "old-session@example.com" }]);
  });
});

describe("a forgotten password", () => {
  it("changes it once, and signs out everywhere", async () => {
    const dana = await site.member("reset@example.com");
    ok(await site.visitor().askReset("reset@example.com"));
    const older = last();
    ok(await site.visitor().askReset(" Reset@example.com"));
    const link = last();
    expect(site.inbox.at(-1)).toMatchObject({ to: "reset@example.com", subject: "Reset your password", text: expect.stringContaining(`${SITE}/reset#`) });
    expect(JSON.stringify(await rows("select * from credentialing.one_time_code"))).not.toContain(link);
    no(await site.visitor().reset(link, "short"), "at least 15");
    no(await site.visitor().reset(link, LEAKED), "data breach");
    ok(await site.visitor().reset(link, OTHER)); // a refused password does not use up the link
    no(await site.visitor().reset(link, PASSWORD), "too old or was already used");
    no(await site.visitor().reset(older, PASSWORD), "too old or was already used"); // and neither does an earlier one work
    expect(await dana.who()).toBeNull();
    no(await site.visitor().signIn("reset@example.com"), "do not match");
    ok(await site.visitor().signIn("reset@example.com", OTHER));
    expect(await site.events("reset@example.com")).toContain("password_changed");
  });

  it("needs a link from the last hour", async () => {
    await site.member("slow@example.com");
    ok(await site.visitor().askReset("slow@example.com"));
    await at(59, async () => ok(await site.visitor().reset(last(), OTHER)));
    ok(await site.visitor().askReset("slow@example.com"));
    await at(61, async () => no(await site.visitor().reset(last(), PASSWORD), "too old"));
  });

  it("says the same thing when there is no such account, and sends nothing", async () => {
    await site.member("real@example.com");
    const real = await site.visitor().askReset("real@example.com");
    site.inbox.length = 0;
    const none = await site.visitor().askReset("nobody@example.com");
    expect(JSON.stringify(none).replaceAll("nobody@", "real@")).toBe(JSON.stringify(real));
    expect(site.inbox).toEqual([]);
  });

  it("takes only a real link", async () => {
    await site.member("swap@example.com");
    no(await site.visitor().reset("", OTHER), "too old");
    await site.visitor().signUp("swap-two@example.com");
    no(await site.visitor().reset(last(), OTHER), "too old"); // a link for confirming is not one for resetting
    await site.visitor().askReset("swap@example.com");
    no(await site.visitor().confirm(last()), "too old"); // nor the other way around
  });
});

describe("the account page", () => {
  it("shows wrong passwords and leaves right ones as a single line", async () => {
    const dana = await site.member("activity@example.com");
    await site.visitor().signIn("activity@example.com", OTHER);
    await dana.signOut();
    ok(await dana.signIn("activity@example.com"));
    expect(await dana.activity()).toEqual(["signed_in", "signed_out", "wrong_password", "signed_in", "confirmed", "sign_up_asked"]);
  });

  it("keeps a sign-in on the list however many wrong guesses follow", async () => {
    const dana = await site.member("busy@example.com");
    await site.past("signed_out", { email: "busy@example.com", minutes: 5, times: 5 });
    ok(await dana.signIn("busy@example.com"));
    await site.past("sign_in_tried", { email: "busy@example.com", minutes: 5, times: 40 });
    const shown = await dana.activity();
    expect(shown.filter((what) => what === "wrong_password")).toHaveLength(6);
    expect(shown.filter((what) => what !== "wrong_password")).toEqual(["signed_in", ...Array(5).fill("signed_out")]);
  });

  it("deletes an account only with its password, and signs it out everywhere", async () => {
    const dana = await site.member("delete@example.com");
    const phone = site.visitor();
    ok(await phone.signIn("delete@example.com"));
    await site.visitor().askReset("delete@example.com");
    const link = last();
    no(await site.visitor().remove(), "signed out");
    no(await dana.remove(OTHER), "not your password");
    ok(await dana.remove());
    expect(await phone.who()).toBeNull();
    no(await site.visitor().signIn("delete@example.com"), "do not match");
    no(await site.visitor().reset(link, OTHER), "too old");
    expect(await rows("select id from credentialing.account where email = 'delete@example.com'")).toEqual([]);
    expect(await rows("select c.id from credentialing.credential c left join credentialing.account a on a.id = c.account_id where a.id is null")).toEqual([]);
    expect(await site.events("delete@example.com")).toContain("deleted");
  });

  it("keeps the account when the line in the log cannot be written", async () => {
    const dana = await site.member("half@example.com");
    const failing = (db: Db): Db => ({
      ...db,
      query: async (sql, params) => {
        if (sql.includes("insert into credentialing.account_event") && params?.[0] === "deleted") throw new Error("no room for this line");
        return db.query(sql, params);
      },
      transaction: (work) => db.transaction((tx) => work(failing(tx))),
    });
    const desk = dana.desk();
    await expect(deleteAccount({ ...desk, db: failing(desk.db) }, PASSWORD)).rejects.toThrow("no room for this line");
    expect(await rows("select email from credentialing.account where email = 'half@example.com'")).toHaveLength(1);
    expect(await site.events("half@example.com")).not.toContain("deleted");

    // They are signed out, and can sign in and try again.
    expect(await dana.who()).toBeNull();
    ok(await dana.signIn("half@example.com"));
    ok(await dana.remove());
    expect(await rows("select email from credentialing.account where email = 'half@example.com'")).toEqual([]);
    expect(await site.events("half@example.com")).toContain("deleted");
  });

  it("shows nothing of an earlier account with the same email", async () => {
    const dana = await site.member("again@example.com");
    ok(await dana.remove());
    const again = await site.member("again@example.com");
    expect(await again.activity()).toEqual(["signed_in", "confirmed", "sign_up_asked"]);
  });
});

describe("the log", () => {
  it.each(["update credentialing.account_event set what = 'signed_in'", "delete from credentialing.account_event", "truncate credentialing.account_event"])("refuses to %s", async (sql) => {
    await expect(site.db.query(sql)).rejects.toThrow("cannot be changed or removed");
  });
  it("takes no refusal that does not say what it refused", async () => {
    await expect(writeEvent(site.db, "refused", {})).rejects.toThrow("violates check constraint");
  });
});

it("does not put the address in the error when an email fails", async () => {
  const fetch = globalThis.fetch;
  vi.stubGlobal("fetch", async () => new Response("no", { status: 422 }));
  const failed = await sendWithResend("key", { to: "private@example.com", subject: "s", text: "t" }).catch((e: Error) => e.message);
  vi.stubGlobal("fetch", fetch);
  expect(failed).toBe("The email service answered 422");
});

it("puts a button in an email where the text has a link", async () => {
  const emails: Email[] = [];
  const links = linksIn(SITE, async (email) => void emails.push(email));
  const dana = { email: "dana@example.com" };
  await Promise.all([links.confirm(dana, "a.b-c"), links.alreadyHere(dana), links.reset(dana, "a.b-c")]);
  expect(emails).toHaveLength(3);
  for (const { text } of emails) {
    const page = withButtons(text);
    const inText = text.split("\n").filter((line) => line.startsWith("http"));
    expect(inText.length).toBeGreaterThan(0);
    expect([...page.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href)).toEqual(inText);
    expect(page.replace(/<[^>]*>/g, "")).not.toContain("http"); // no long link left to read
    expect(page).not.toContain("undefined");
  }
});

it("shows words in an email as words", () => {
  expect(withButtons('<img src="x"> & more')).toContain("&#60;img src=&#34;x&#34;&#62; &#38; more");
});

it("has the rules the documentation promises", () => {
  expect(RULES).toEqual({ passwordMin: 15, passwordMax: 128, linkMinutes: 60, idleMinutes: 30, sessionHours: 24 });
});
