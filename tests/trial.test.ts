// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LIMITS, isTrial, trialPassword } from "@/server/accounts";
import { fillInSample, loadDraft, loadSigned, shownMark, sign } from "@/server/applications";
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
  ok(await signWith(visitor, trialPassword(SECRET, visitor.account)!));
  expect(await loadSigned(site.db, visitor.account.id)).toHaveLength(1);
  expect(await loadSigned(site.db, other.account.id)).toEqual([]);
});

it("knows no password for a person", async () => {
  const dana = (await (await site.member("dana@example.com")).who())!;
  expect(trialPassword(SECRET, dana)).toBeNull();
  expect(trialPassword(SECRET, { email: "trial.invalid@example.com" })).toBeNull();
});

it("does not let anyone choose such an address", async () => {
  const visitor = site.visitor();
  ok(await visitor.signUp("me@trial.invalid"));
  expect(site.inbox).toEqual([]);
  no(await visitor.signIn("me@trial.invalid"), "not confirmed");
  ok(await visitor.askReset("me@trial.invalid"));
  expect(site.inbox).toEqual([]);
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

  it("lets no one through who comes at the same moment", async () => {
    await site.past("trial_opened", { address: "crowd", minutes: 5, times: LIMITS.trialsPerAddress - 2 });
    const answers = await Promise.all(Array.from({ length: 6 }, () => site.visitor("crowd").tryOut()));
    expect(answers.filter((answer) => answer.ok).length).toBeLessThanOrEqual(2);
  });

  it("stops everyone at 300, and someone with an account still gets in. Last, because the log cannot be emptied", async () => {
    await site.member("has-one@example.com");
    const today = (await site.db.query("select id from credentialing.account_event where what = 'trial_opened' and at > now() - interval '1 day'")).length;
    await site.past("trial_opened", { minutes: 5, times: LIMITS.trialsADay - 1 - today });
    await guest();
    no(await site.visitor().tryOut(), "Create an account");
    ok(await site.visitor().signIn("has-one@example.com"));
  });
});
