// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LIMITS, trialPassword } from "@/server/accounts";
import { fillInSample, loadDraft, loadSigned, shownMark, sign } from "@/server/applications";
import { isTrial } from "@/server/email";
import { PASSWORD, SECRET, no, ok, openSite } from "./support/accounts";

/** Looking around the application without an email. It has to be easy to get in, and open nothing else. */

let site: Awaited<ReturnType<typeof openSite>>;
beforeAll(async () => {
  site = await openSite();
});
beforeEach(() => {
  site.inbox.length = 0;
});
const lines = async (what: string) => (await site.db.query("select id from credentialing.account_event where what = $1", [what])).length;
const guest = async (address?: string) => {
  const visitor = site.visitor(address);
  ok(await visitor.tryOut());
  return { ...visitor, account: (await visitor.who())! };
};
/** Fills in the made-up doctor and signs with this password. */
const signWith = async ({ desk, account }: Awaited<ReturnType<typeof guest>>, password: string) => {
  await fillInSample(site.db, account.id);
  const { answers } = await loadDraft(site.db, account.id);
  return sign(desk(), { typedName: answers.name, password, agreed: true, shown: shownMark(answers) });
};

it("lets someone in at once, and sends no email", async () => {
  const visitor = await guest();
  expect(isTrial(visitor.account)).toBe(true);
  expect(await visitor.activity()).toEqual(["signed_in"]);
  expect(site.inbox).toEqual([]);
  expect(await lines("mail_sent")).toBe(0); // so that looking around takes no email away from anyone
});

it("signs like anyone else: with the password of this account and no other", async () => {
  const [visitor, other] = [await guest(), await guest()];
  no(await signWith(visitor, PASSWORD), "not your password");
  no(await signWith(visitor, trialPassword(SECRET, other.account)!), "not your password");
  no(await signWith(visitor, trialPassword("another secret", visitor.account)!), "not your password");
  ok(await signWith(visitor, trialPassword(SECRET, visitor.account)!));
  expect(await loadSigned(site.db, visitor.account.id)).toHaveLength(1);
  expect(await loadSigned(site.db, other.account.id)).toEqual([]);
});

it("knows no password for a person", async () => {
  const dana = (await (await site.member("dana@example.com")).who())!;
  expect(trialPassword(SECRET, dana)).toBeNull();
  expect(trialPassword(SECRET, { email: "trial.invalid@example.com" })).toBeNull();
});

it("takes no such address from anyone", async () => {
  const visitor = site.visitor();
  for (const typed of ["me@trial.invalid", " Me@Trial.Invalid "]) {
    no(await visitor.signUp(typed), "does not look like an email");
    no(await visitor.askReset(typed), "does not look like an email");
  }
  expect(await site.db.query("select id from credentialing.account where email like 'me@%'")).toEqual([]);
});

it("confirms nobody else who waits for their email", async () => {
  ok(await site.visitor().signUp("waiting@example.com"));
  await guest();
  no(await site.visitor().signIn("waiting@example.com"), "not confirmed");
});

it("leaves no password in the log, whatever someone types as an email", async () => {
  const { account } = await guest();
  for (const word of ["", "trial ", "Trial ", "TRIAL "]) await site.visitor().signIn(word + account.email, "anything at all here");
  const marks = await site.db.query<{ mark: string }>("select email_mark as mark from credentialing.account_event where email_mark is not null");
  expect(marks.length).toBeGreaterThan(4);
  expect(marks.map(({ mark }) => Buffer.from(mark, "hex").toString("base64url"))).not.toContain(trialPassword(SECRET, account));
});

it("does not lock out a class that shares an address, and still stops guesses at one account", async () => {
  await site.member("teacher@example.com");
  await site.past("sign_in_tried", { address: "class", minutes: 5, times: LIMITS.triesPerAddress - 1 });
  for (let i = 0; i < 2; i++) {
    const visitor = await guest("class");
    ok(await signWith(visitor, trialPassword(SECRET, visitor.account)!));
    ok(await visitor.remove(trialPassword(SECRET, visitor.account)!));
  }
  ok(await site.visitor("class").signIn("teacher@example.com"));
  const visitor = await guest();
  for (let i = 0; i < LIMITS.triesPerAccount; i++) no(await visitor.remove(PASSWORD), "not your password");
  no(await visitor.remove(trialPassword(SECRET, visitor.account)!), "Too many attempts");
});

it("is gone after a day with everything in it, and takes nobody along", async () => {
  const [old, recent, dana] = [await guest(), await guest(), await site.member("stays@example.com")];
  ok(await signWith(old, trialPassword(SECRET, old.account)!));
  const [{ workspaceId }] = await loadSigned(site.db, old.account.id);
  const age = (id: string, hours: number) => site.db.query("update credentialing.account set created_at = now() - make_interval(hours => $2::int) where id = $1", [id, hours]);
  const danaId = (await dana.who())!.id;
  await Promise.all([age(old.account.id, 25), age(recent.account.id, 23), age(danaId, 25)]);
  await guest();
  const left = (await site.db.query<{ id: string }>("select id from credentialing.account where id = any($1)", [[old.account.id, recent.account.id, danaId]])).map((a) => a.id);
  expect(left.sort()).toEqual([recent.account.id, danaId].sort());
  expect(await site.db.query("select id from credentialing.workspace where id = $1", [workspaceId])).toEqual([]);
  expect(await old.who()).toBeNull();
});

describe("how many", () => {
  it("stops one address after thirty in a day, and writes nothing more down", async () => {
    await site.past("trial_opened", { address: "busy", minutes: 5, times: LIMITS.trialsPerAddress - 1 });
    await guest("busy");
    const before = await lines("trial_opened");
    no(await site.visitor("busy").tryOut(), "Create an account");
    expect(await lines("trial_opened")).toBe(before);
    await guest("next door");
  });

  it("lets up the day after", async () => {
    await site.past("trial_opened", { address: "yesterday", minutes: 24 * 60 + 1, times: LIMITS.trialsPerAddress });
    await guest("yesterday");
  });

  it("lets in exactly as many as there is room for, when a crowd comes at once, and writes down only those", async () => {
    await site.past("trial_opened", { address: "crowd", minutes: 5, times: LIMITS.trialsPerAddress - 2 });
    const before = await lines("trial_opened");
    const answers = await Promise.all(Array.from({ length: 40 }, () => site.visitor("crowd").tryOut()));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(2);
    expect(await lines("trial_opened")).toBe(before + 2);
  });

  it("stops everyone at 300, and someone with an account still gets in. Last, because the log cannot be emptied", async () => {
    await site.member("has-one@example.com");
    const today = (await site.db.query("select id from credentialing.account_event where what = 'trial_opened' and at > now() - interval '1 day'")).length;
    await site.past("trial_opened", { minutes: 5, times: LIMITS.trialsADay - 2 - today });
    const answers = await Promise.all(Array.from({ length: 6 }, () => site.visitor().tryOut()));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(2);
    no(await site.visitor().tryOut(), "Create an account");
    ok(await site.visitor().signIn("has-one@example.com"));
  });
});
