// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHash } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import * as accounts from "@/server/accounts";
import { LIMITS, emailMark, type Desk } from "@/server/accounts";
import { RULES, createAuth, type Auth } from "@/server/auth";
import { linksIn, sendWithResend, type Email } from "@/server/email";

/** Real sign-ups against a real Postgres. The inbox and the list of leaked passwords are stood in for. */

const SECRET = "only-for-tests-0123456789-0123456789";
const SITE = "https://desk.example";
const PASSWORD = "correct horse battery staple";
const OTHER = "a different long password";
const LEAKED = "password password password";

let db: Db;
let auth: Auth;
let inbox: Email[] = [];
const asked: string[] = [];
let leaksWork = true;

beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  auth = createAuth(db, linksIn(SITE, async (email) => void inbox.push(email)), {
    secret: SECRET,
    baseURL: SITE,
    onPasswordChanged: async ({ id, email }) => void (await accounts.writeEvent(db, "password_changed", { accountId: id, email: emailMark(SECRET, email) })),
  });
  vi.stubGlobal("fetch", async (url: string | URL) => {
    asked.push(String(url));
    if (!leaksWork) return new Response("down", { status: 503 });
    const hash = createHash("sha1").update(LEAKED).digest("hex").toUpperCase();
    return new Response(String(url).endsWith(hash.slice(0, 5)) ? `${hash.slice(5)}:12` : "0000000000000000000000000000000000A:1");
  });
});
beforeEach(() => {
  inbox = [];
});

/** A visitor with a browser of their own. */
function visitor(address: string | null = `address-${Math.random()}`) {
  const jar = new Map<string, string>();
  const desk = (): Desk => ({ db, auth: keeping(jar), secret: SECRET, addressMark: address, headers: new Headers({ cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") }) });
  return {
    jar,
    signUp: (email: string, password = PASSWORD, name = "Dana Whitfield") => accounts.signUp(desk(), { name, email, password }),
    signIn: (email: string, password = PASSWORD) => accounts.signIn(desk(), { email, password }),
    confirm: (token: string, password = PASSWORD) => accounts.confirm(desk(), { token, password }),
    askReset: (email: string) => accounts.askReset(desk(), email),
    reset: (token: string, password: string) => accounts.reset(desk(), { token, password }),
    signOut: () => accounts.signOut(desk()),
    remove: (password = PASSWORD) => accounts.deleteAccount(desk(), password),
    activity: async () => (await accounts.recentActivity(desk(), (await accounts.findAccount(desk()))!)).map((event) => event.what),
    who: () => accounts.findAccount(desk()),
  };
}

/** Does what Next.js does in the site: puts the cookies from each answer into the browser. */
function keeping(jar: Map<string, string>): Auth {
  const keep = (name: "signInEmail" | "signOut") => async (input: object) => {
    const { headers, response } = await (auth.api[name] as (input: object) => Promise<{ headers: Headers; response: unknown }>)({ ...input, returnHeaders: true });
    for (const cookie of headers.getSetCookie()) {
      const [, key, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value && !/max-age=0/i.test(cookie)) jar.set(key, value);
      else jar.delete(key);
    }
    return response;
  };
  return { ...auth, api: { ...auth.api, signInEmail: keep("signInEmail"), signOut: keep("signOut") } } as unknown as Auth;
}

const token = (email = inbox.at(-1)!) => decodeURIComponent(/token=(\S+)/.exec(email.text)![1]);
const events = async (email: string) =>
  (await db.query<{ what: string }>("select what from credentialing.account_event where email_mark = $1 order by id", [emailMark(SECRET, email)])).map((e) => e.what);
const ok = (result: unknown) => expect(result).toMatchObject({ ok: true });
const no = (result: unknown, words: string) => expect(result).toMatchObject({ ok: false, error: expect.stringContaining(words) });

async function member(email: string) {
  const them = visitor();
  ok(await them.signUp(email));
  ok(await them.confirm(token()));
  return them;
}

describe("signing up", () => {
  it("goes from a form to a confirmed account", async () => {
    const dana = visitor();
    ok(await dana.signUp("Dana@Example.com"));
    expect(inbox).toMatchObject([{ to: "dana@example.com", subject: "Confirm your email" }]);
    expect(inbox[0].text).toContain(`${SITE}/confirm?token=`);
    expect(await dana.who()).toBeNull();

    ok(await dana.confirm(token()));
    expect(await dana.who()).toMatchObject({ name: "Dana Whitfield", email: "dana@example.com" });
    await dana.signOut();
    expect(await dana.who()).toBeNull();
    ok(await dana.signIn("dana@example.com"));
    expect(await events("dana@example.com")).toEqual(["sign_up_asked", "sign_in_tried", "confirmed", "signed_in", "signed_out", "sign_in_tried", "signed_in"]);
  });

  it("keeps no password and no address", async () => {
    await member("plain@example.com");
    const everything = JSON.stringify([
      await db.query("select * from credentialing.credential"),
      await db.query("select * from credentialing.account_session"),
      await db.query("select * from credentialing.account_event"),
    ]);
    expect(everything).not.toContain(PASSWORD);
    expect(everything).not.toContain("plain@example.com");
    expect(await db.query("select id from credentialing.account_session where address <> ''")).toEqual([]);
  });

  it("says the same thing when the email is taken, and tells its owner", async () => {
    await member("taken@example.com");
    const free = await visitor().signUp("free@example.com");
    inbox = [];
    const taken = await visitor().signUp("taken@example.com", OTHER, "Somebody Else");
    expect(JSON.stringify(taken).replace("taken@", "free@")).toBe(JSON.stringify(free));
    expect(inbox).toMatchObject([{ to: "taken@example.com", subject: "You already have an account" }]);
    expect(inbox[0].text).not.toContain("token=");
    no(await visitor().signIn("taken@example.com", OTHER), "do not match");
  });

  it("does not let a stranger use your email and your click", async () => {
    ok(await visitor().signUp("victim@example.com", OTHER, "A Stranger"));
    const victim = visitor();
    no(await victim.confirm(token(), "what the victim would type"), "do not match");
    const [account] = await db.query("select email_confirmed as confirmed from credentialing.account where email = 'victim@example.com'");
    expect(account).toEqual({ confirmed: false });
  });

  it.each([
    ["", PASSWORD, "Enter your name"],
    ["Dana", "too short", "at least 15"],
    ["Dana", "x".repeat(RULES.passwordMax + 1), "at most 128"],
    ["Dana", LEAKED, "data leak"],
  ])("refuses name %j with a bad password or no name", async (name, password, words) => {
    no(await visitor().signUp("bad@example.com", password, name), words);
    expect(await db.query("select id from credentialing.account where email = 'bad@example.com'")).toEqual([]);
  });
  it("refuses something that is not an email", async () => no(await visitor().signUp("not an email"), "email address"));

  it("says so when leaked passwords cannot be looked up, and signs nobody up", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    leaksWork = false;
    no(await visitor().signUp("down@example.com"), "not answering");
    leaksWork = true;
    log.mockRestore();
    expect(await db.query("select id from credentialing.account where email = 'down@example.com'")).toEqual([]);
  });

  it("does not count a refused password as an email", async () => {
    const dana = visitor();
    for (let i = 0; i < LIMITS.mailPerPerson + 1; i++) no(await dana.signUp("picky@example.com", LEAKED), "data leak");
    ok(await dana.signUp("picky@example.com"));
    expect(await events("picky@example.com")).toEqual(["sign_up_asked"]);
  });

  it("lets the owner of an inbox take back an account a stranger started", async () => {
    ok(await visitor().signUp("mine@example.com", OTHER, "A Stranger"));
    const owner = visitor();
    ok(await owner.askReset("mine@example.com"));
    ok(await owner.reset(token(), PASSWORD));
    no(await owner.signIn("mine@example.com"), "We just sent you a new link");
    ok(await owner.confirm(token()));
    no(await visitor().signIn("mine@example.com", OTHER), "do not match");
  });

  it("sends only the first five characters of a password's hash", async () => {
    asked.length = 0;
    await visitor().signUp("hash@example.com");
    expect(asked).toEqual([expect.stringMatching(/^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/)]);
  });

  it("refuses an old, changed or made-up link", async () => {
    const dana = visitor();
    ok(await dana.signUp("link@example.com"));
    const good = token();
    no(await dana.confirm("made-up"), "too old or was already used");
    no(await dana.confirm(`${good.slice(0, -4)}AAAA`), "too old or was already used");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + (RULES.linkMinutes + 1) * 60_000 });
    try {
      no(await dana.confirm(good), "too old or was already used");
    } finally {
      vi.useRealTimers();
    }
    ok(await dana.confirm(good));
  });
});

describe("signing in", () => {
  it("gives a wrong password and an unknown email the same answer", async () => {
    await member("known@example.com");
    expect(await visitor().signIn("known@example.com", OTHER)).toEqual(await visitor().signIn("unknown@example.com", OTHER));
  });

  it("sends a new link to someone who has not confirmed, and only with the right password", async () => {
    await visitor().signUp("later@example.com");
    inbox = [];
    no(await visitor().signIn("later@example.com", OTHER), "do not match");
    expect(inbox).toEqual([]);
    no(await visitor().signIn("later@example.com"), "We just sent you a new link");
    ok(await visitor().confirm(token()));
  });

  it("rests after ten wrong guesses, even from many places, and lets a reset through", async () => {
    await member("guess@example.com");
    for (let i = 0; i < LIMITS.triesPerAccount; i++) no(await visitor().signIn("guess@example.com", `wrong guess number ${i}`), "do not match");
    no(await visitor().signIn("guess@example.com"), "Too many tries");
    ok(await visitor().askReset("guess@example.com"));
    ok(await visitor().reset(token(), OTHER));
    ok(await visitor().signIn("guess@example.com", OTHER));
  });

  it("counts guesses that arrive together", async () => {
    await member("burst@example.com");
    const answers = await Promise.all(Array.from({ length: 25 }, (_, i) => visitor().signIn("burst@example.com", `wrong guess number ${i}`)));
    expect(answers.filter((a) => !a.ok && a.error.includes("do not match")).length).toBeLessThanOrEqual(LIMITS.triesPerAccount);
  });

  it("stops one address that tries many accounts", async () => {
    const stranger = visitor("one-address");
    await db.query("insert into credentialing.account_event (what, email_mark, address_mark) select 'sign_in_tried', 'person-' || n, 'one-address' from generate_series(1, $1::int) n", [LIMITS.triesPerAddress - 1]);
    no(await stranger.signIn("person@example.com", OTHER), "do not match");
    no(await stranger.signIn("person-next@example.com", OTHER), "Too many tries");
    no(await visitor("another-address").signIn("person-next@example.com", OTHER), "do not match");
  });

  it("does not let refused tries lock an account for good", async () => {
    await member("flood@example.com");
    // Two days of old guesses, almost all of them refused at the time.
    await db.query(
      "insert into credentialing.account_event (at, what, email_mark) select now() - interval '2 days', what, $1 from generate_series(1, 500), unnest(array['sign_in_tried', 'try_refused']) as what",
      [emailMark(SECRET, "flood@example.com")],
    );
    ok(await visitor().signIn("flood@example.com"));
  });

  it("does not make a rest longer because of tries made during it", async () => {
    await member("rest@example.com");
    await db.query(
      "insert into credentialing.account_event (at, what, email_mark) select now() - make_interval(mins => $2::int), 'sign_in_tried', $1 from generate_series(1, $3::int)",
      [emailMark(SECRET, "rest@example.com"), LIMITS.restMinutes - 1, LIMITS.triesPerAccount],
    );
    for (let i = 0; i < 5; i++) no(await visitor().signIn("rest@example.com"), "Too many tries");
    const kept = "select coalesce(sum(case what when 'try_refused' then -1 else 1 end), 0)::int as n from credentialing.account_event where email_mark = $1 and what in ('sign_in_tried', 'try_refused') and at > now() - interval '5 minutes'";
    expect((await db.query<{ n: number }>(kept, [emailMark(SECRET, "rest@example.com")]))[0].n).toBeLessThanOrEqual(1);
  });

  it("stops for good after a hundred wrong in a row", async () => {
    await member("long@example.com");
    await db.query(
      "insert into credentialing.account_event (at, what, email_mark) select now() - interval '2 days', 'sign_in_tried', $1 from generate_series(1, $2::int)",
      [emailMark(SECRET, "long@example.com"), LIMITS.wrongInARow],
    );
    no(await visitor().signIn("long@example.com"), "Too many tries");
  });
});

describe("staying signed in", () => {
  const rewind = (column: "last_seen_at" | "expires_at", minutes: number, email: string) =>
    db.query(
      `update credentialing.account_session s set ${column} = ${column} - make_interval(mins => $1::int) from credentialing.account a where a.id = s.account_id and a.email = $2`,
      [minutes, email],
    );

  it("ends after half an hour without a request, for a copied cookie too", async () => {
    const dana = await member("idle@example.com");
    await rewind("last_seen_at", RULES.idleMinutes - 1, "idle@example.com");
    expect(await dana.who()).not.toBeNull();
    await rewind("last_seen_at", RULES.idleMinutes - 1, "idle@example.com");
    expect(await dana.who()).not.toBeNull(); // the last request counted
    await rewind("last_seen_at", RULES.idleMinutes + 1, "idle@example.com");
    expect(await dana.who()).toBeNull();
    expect(await dana.who()).toBeNull();
    expect((await events("idle@example.com")).filter((e) => e === "timed_out")).toHaveLength(1);
  });

  it("ends after a day no matter what", async () => {
    const dana = await member("day@example.com");
    await rewind("expires_at", RULES.sessionHours * 60 - 1, "day@example.com");
    expect(await dana.who()).not.toBeNull();
    await rewind("expires_at", 2, "day@example.com");
    expect(await dana.who()).toBeNull();
  });

  it("does not believe a cookie that was changed", async () => {
    const dana = await member("cookie@example.com");
    for (const [key, value] of dana.jar) dana.jar.set(key, `x${value.slice(1)}`);
    expect(await dana.who()).toBeNull();
  });
});

describe("a forgotten password", () => {
  it("changes it once, and signs out everywhere", async () => {
    const dana = await member("reset@example.com");
    ok(await visitor().askReset("reset@example.com"));
    const link = token();
    expect(JSON.stringify(await db.query("select * from credentialing.one_time_code"))).not.toContain(link);
    no(await visitor().reset(link, "short"), "at least 15");
    no(await visitor().reset(link, LEAKED), "data leak");
    ok(await visitor().reset(link, OTHER)); // a refused password does not use up the link
    no(await visitor().reset(link, PASSWORD), "too old or was already used");
    expect(await dana.who()).toBeNull();
    no(await visitor().signIn("reset@example.com"), "do not match");
    ok(await visitor().signIn("reset@example.com", OTHER));
    expect(await events("reset@example.com")).toContain("password_changed");
  });

  it("says the same thing when there is no such account, and sends nothing", async () => {
    await member("real@example.com");
    const real = await visitor().askReset("real@example.com");
    inbox = [];
    const none = await visitor().askReset("nobody@example.com");
    expect(JSON.stringify(none).replace("nobody@", "real@")).toBe(JSON.stringify(real));
    expect(inbox).toEqual([]);
  });

  it("cannot be used to fill an inbox", async () => {
    await member("inbox@example.com");
    inbox = [];
    for (let i = 0; i < 8; i++) await visitor().askReset("inbox@example.com");
    expect(inbox.length).toBeLessThan(LIMITS.mailPerPerson);
    const address = visitor("one-sender");
    for (let i = 0; i < LIMITS.mailPerAddress; i++) ok(await address.askReset(`many${i}@example.com`));
    no(await address.askReset("many-next@example.com"), "cannot send more emails");
    for (let i = 0; i < LIMITS.mailPerDay; i++) await address.askReset(`more${i}@example.com`);
    ok(await visitor().askReset("somebody-else@example.com")); // one address cannot use up everyone's emails
  });
});

describe("the account page", () => {
  it("shows wrong passwords and leaves right ones as a single line", async () => {
    const dana = await member("activity@example.com");
    await visitor().signIn("activity@example.com", OTHER);
    await dana.signOut();
    ok(await dana.signIn("activity@example.com"));
    expect(await dana.activity()).toEqual(["signed_in", "signed_out", "wrong_password", "signed_in", "confirmed", "sign_up_asked"]);
  });

  it("deletes an account only with its password, and signs it out everywhere", async () => {
    const dana = await member("delete@example.com");
    const phone = visitor();
    ok(await phone.signIn("delete@example.com"));
    no(await visitor().remove(), "signed out");
    no(await dana.remove(OTHER), "not your password");
    ok(await dana.remove());
    expect(await phone.who()).toBeNull();
    no(await visitor().signIn("delete@example.com"), "do not match");
    expect(await db.query("select id from credentialing.account where email = 'delete@example.com'")).toEqual([]);
    expect(await events("delete@example.com")).toContain("deleted");
    ok(await visitor().signUp("delete@example.com")); // and the email can be used again
    expect(inbox.at(-1)!.subject).toBe("Confirm your email");
  });
});

describe("what is kept", () => {
  it.each(["update credentialing.account_event set what = 'signed_in'", "delete from credentialing.account_event", "truncate credentialing.account_event"])("refuses to %s", async (sql) => {
    await expect(db.query(sql)).rejects.toThrow("cannot be changed or removed");
  });
  it("keeps the log when an account goes", async () => {
    await member("gone@example.com");
    await db.query("delete from credentialing.account where email = 'gone@example.com'");
    expect(await events("gone@example.com")).toContain("sign_up_asked");
    expect(await db.query("select c.id from credentialing.credential c left join credentialing.account a on a.id = c.account_id where a.id is null")).toEqual([]);
  });
});

it("stops sending before the email service does", async () => {
  await db.query(
    "insert into credentialing.account_event (what, email_mark, address_mark) select 'sign_up_asked', 'person-' || n, 'address-' || n from generate_series(1, $1::int) n",
    [LIMITS.mailPerDay],
  );
  no(await visitor().signUp("last@example.com"), "cannot send more emails");
});

it("does not put the address in the error when an email fails", async () => {
  vi.stubGlobal("fetch", async () => new Response("no", { status: 422 }));
  const failed = await sendWithResend("key", { to: "private@example.com", subject: "s", text: "t" }).catch((e: Error) => e.message);
  expect(failed).toBe("The email service answered 422");
});
