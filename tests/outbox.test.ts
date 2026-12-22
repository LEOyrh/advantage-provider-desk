// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import { SAMPLE_DOCTORS } from "@/domain/application";
import { LIMITS, countingMail, deleteAccount, trialPassword } from "@/server/accounts";
import { fillInSample, loadDraft, shownMark, sign, startInvited } from "@/server/applications";
import * as commands from "@/server/commands";
import { letter, sendWithResend, type Email } from "@/server/email";
import { invite, noteDecision } from "@/server/invitations";
import { deliver, loadNews, loadTray, remindEveryone } from "@/server/notices";
import { OUTBOX, queueMail } from "@/server/outbox";
import { createWorkspace } from "@/server/workspace";
import { PASSWORD, SECRET, SITE, token } from "./support/accounts";
import { NOW, applicant, here, openForApplicants, someone, sql } from "./support/applicants";

/** Emails that go with a notice: each one goes out once, says nothing, and is never lost without somebody hearing of it. */

openForApplicants();

let out: Email[] = [];
let works: boolean | "slow" = true;
beforeEach(async () => {
  out = [];
  works = true;
  await sql("update credentialing.outbox set gave_up_at = now() where sent_at is null and gave_up_at is null"); // whatever an earlier test left
  await tomorrow();
});
/** Nothing went out yet today. The log refuses this from everyone, so its guard steps aside for a moment. */
const tomorrow = () =>
  here.site.db.script("alter table credentialing.account_event disable trigger user; delete from credentialing.account_event where what = 'mail_sent'; alter table credentialing.account_event enable trigger user");
const send = async (email: Email) => {
  if (works === "slow") await new Promise((done) => setTimeout(done, 20));
  if (!works) throw new Error("The email service answered 500");
  out.push(email);
};
const run = () => deliver(here.site.db, SITE, countingMail(here.site.db, SECRET, send));
type Row = { id: string; says: string; tries: number; sent: boolean; gone: boolean; because: string | null; wait: number };
const outbox = (accountId: string) =>
  sql(
    `select id, says, tries, sent_at is not null as sent, gave_up_at is not null as gone, failed_because as because, round(extract(epoch from try_after - now()) / 60)::int as wait
     from credentialing.outbox where account_id = $1 order by written_at`,
    [accountId],
  ) as Promise<unknown> as Promise<Row[]>;
/** As if this much time had passed. */
const later = (accountId: string, hours: number) =>
  sql("update credentialing.outbox set try_after = try_after - make_interval(hours => $2::int), first_tried_at = first_tried_at - make_interval(hours => $2::int), sent_at = sent_at - make_interval(hours => $2::int) where account_id = $1", [accountId, hours]);
const ask = async ({ as, caseId }: Awaited<ReturnType<typeof applicant>>, line = 0) => {
  const lines = ["license", "malpractice_cover", "state_drug_registration", "drug_registration", "board_certification"];
  for (const id of lines.slice(line)) {
    const [target] = (await sql("select location_id as id from credentialing.provider_location where workspace_id = $1 and provider_id = $2", [as("nora").workspaceId, caseId])) as { id: string }[];
    for (const one of [id, `${id}:${target.id}`]) if ((await commands.askApplicant(as("nora"), caseId, [one], "Please send this document to us.")).ok) return;
  }
  throw new Error("There was nothing to ask for.");
};

it("writes an email with the signature, and sends it after", async () => {
  const dana = await applicant();
  expect(await outbox(dana.id)).toMatchObject([{ says: "news", tries: 0, sent: false }]);
  expect(out).toEqual([]);
  expect((await loadTray(dana.as(dana.caseId))).map((n) => [n.kind, n.email])).toEqual([["signed", "waiting"]]);

  expect(await run()).toEqual({ sent: 1, failed: 0 });
  const [row] = await outbox(dana.id);
  expect(out).toMatchObject([{ to: (await dana.who())!.email, key: row.id }]);
  expect(row).toMatchObject({ tries: 1, sent: true });
  expect((await loadTray(dana.as(dana.caseId)))[0].email).toBe("sent");
  expect(await run()).toEqual({ sent: 0, failed: 0 });
  expect(out).toHaveLength(1);
});

it("says nothing about the file, whatever it is about", async () => {
  for (const says of ["news", "asks", "password"] as const) {
    const { subject, text } = letter(SITE, says);
    expect(`${subject} ${text}`).not.toMatch(/decision|decided|approved|declined|license|malpractice|exclu|npi|credential|dr\.|deadline/i);
    expect(text).toContain(`${SITE}/${says === "password" ? "forgot" : "sign-in"}`);
  }
  const dana = await applicant();
  await ask(dana);
  await run();
  expect(out).toHaveLength(1);
  expect(JSON.stringify(out)).not.toContain(dana.file.record.subject.name);
});

it("sends one email for two things that happened before it went out, and a new one for what comes after", async () => {
  const dana = await applicant();
  await ask(dana);
  expect(await outbox(dana.id)).toMatchObject([{ says: "asks" }]); // the one that needs something decides the words
  await run();
  expect(out.map((e) => e.subject)).toEqual(["We need something from you"]);
  expect((await loadTray(dana.as(dana.caseId))).map((n) => n.email)).toEqual(["sent", "sent"]);
  await ask(dana, 1);
  await run();
  expect(out).toHaveLength(2);
});

it("does not add to an email that is on its way", async () => {
  const dana = await applicant();
  works = false;
  await run();
  await ask(dana);
  expect(await outbox(dana.id)).toMatchObject([{ says: "news", tries: 1 }, { says: "asks", tries: 0 }]);
});

it("sends nothing to the staff, who are made up", async () => {
  const dana = await applicant();
  await run();
  expect((await loadTray(dana.as("nora"))).map((n) => [n.kind, n.email])).toEqual([["signed", null]]);
  expect(out.map((e) => e.to)).toEqual([(await dana.who())!.email]);
});

describe("when the email service does not answer", () => {
  it("keeps the email, waits longer each time, and uses the same key", async () => {
    const dana = await applicant();
    works = false;
    expect(await run()).toEqual({ sent: 0, failed: 1 });
    expect(await outbox(dana.id)).toMatchObject([{ tries: 1, sent: false, gone: false, because: "The email service answered 500", wait: 5 }]);
    expect(await run()).toEqual({ sent: 0, failed: 0 }); // not yet
    await later(dana.id, 1);
    await run();
    expect(await outbox(dana.id)).toMatchObject([{ tries: 2, wait: 10 }]);

    works = true;
    await later(dana.id, 1);
    expect(await run()).toEqual({ sent: 1, failed: 0 });
    const [row] = await outbox(dana.id);
    expect(row).toMatchObject({ tries: 3, sent: true, because: null });
    expect(out[0].key).toBe(row.id);
  });

  it("never waits longer than four hours", async () => {
    const dana = await applicant();
    works = false;
    await run();
    await sql("update credentialing.outbox set tries = 30, try_after = now() where account_id = $1", [dana.id]);
    await run();
    expect(await outbox(dana.id)).toMatchObject([{ wait: OUTBOX.longestWaitMinutes }]);
  });

  it("asks a person to call, before the service forgets the key", async () => {
    const dana = await applicant();
    works = false;
    await run();
    await later(dana.id, OUTBOX.giveUpHours + 1);
    works = true; // it answers again, and a second copy could go out now
    expect(await run()).toEqual({ sent: 0, failed: 1 });
    expect(out).toEqual([]);
    expect(await outbox(dana.id)).toMatchObject([{ sent: false, gone: true }]);
    const told = (await loadTray(dana.as("nora"))).filter((n) => n.kind === "email_failed");
    expect(told).toMatchObject([{ caseId: dana.caseId, says: `We could not send ${dana.file.record.subject.name} an email about this file. Call them.` }]);
    expect((await loadTray(dana.as(dana.caseId)))[0].email).toBe("failed");
    expect(await run()).toEqual({ sent: 0, failed: 0 });
  });
});

it("sends it once when two senders run at the same moment", async () => {
  await applicant();
  works = "slow";
  await Promise.all([run(), run(), run()]);
  expect(out).toHaveLength(1);
});

describe("the daily limit", () => {
  const already = (n: number) => sql("insert into credentialing.account_event (what) select 'mail_sent' from generate_series(1, $1::int)", [n]);

  it("leaves room for people who cannot get in", async () => {
    const dana = await applicant();
    await queueMail(here.site.db, (await someone()).id, "password");
    await tomorrow();
    await already(LIMITS.noticeMailADay);
    await run();
    expect(out.map((e) => e.subject)).toEqual(["Your password was changed"]);
    expect(await outbox(dana.id)).toMatchObject([{ tries: 0, sent: false, gone: false }]); // it waits, and nobody has given up on it

    await tomorrow();
    await run();
    expect(out).toHaveLength(2);
  });

  it("stops everything before the email service does", async () => {
    await queueMail(here.site.db, (await someone()).id, "password");
    await tomorrow();
    await already(LIMITS.mailADay);
    expect(await run()).toEqual({ sent: 0, failed: 0 });
  });

  it("does not let one person use it up", async () => {
    const dana = await someone();
    for (let i = 0; i < OUTBOX.perPersonADay + 3; i++) {
      await queueMail(here.site.db, dana.id, "news");
      await run();
    }
    expect(out).toHaveLength(OUTBOX.perPersonADay);
    expect((await outbox(dana.id)).filter((row) => !row.sent)).toHaveLength(1); // everything since then, in one
    await later(dana.id, 25);
    await run();
    expect(out).toHaveLength(OUTBOX.perPersonADay + 1);
  });
});

describe("a new password", () => {
  it("always tells the owner", async () => {
    const dana = await someone();
    const { email } = (await dana.who())!;
    await dana.askReset(email);
    await dana.reset(token(here.site.inbox.at(-1)!), "another long password here");
    await run();
    expect(out).toMatchObject([{ to: email, subject: "Your password was changed" }]);
  });
});

describe("looking around without an email", () => {
  it("fills the tray and sends nothing", async () => {
    const visitor = here.site.visitor();
    await visitor.tryOut();
    const account = (await visitor.who())!;
    await fillInSample(here.site.db, account.id, NOW);
    const { answers } = await loadDraft(here.site.db, account.id);
    const result = await sign(visitor.desk(), { typedName: answers.name, password: trialPassword(SECRET, account)!, agreed: true, shown: shownMark(answers) }, NOW);
    expect(result).toMatchObject({ ok: true });
    expect(await loadNews(here.site.db, account.id)).toMatchObject([{ kind: "signed", email: null }]);
    expect(await outbox(account.id)).toEqual([]);
    expect(await queueMail(here.site.db, account.id, "password")).toBeNull();
  });
});

it("shows what is new to the owner of the account and to nobody else", async () => {
  const [dana, sam] = [await applicant(), await applicant()];
  expect(await loadNews(here.site.db, dana.id)).toMatchObject([{ workspaceId: dana.workspaceId, to: dana.caseId, kind: "signed" }]);
  expect((await loadNews(here.site.db, sam.id)).map((n) => n.workspaceId)).toEqual([sam.workspaceId]);
});

it("takes the emails and the notices along when an account goes", async () => {
  const dana = await applicant();
  expect(await deleteAccount(dana.desk(), PASSWORD)).toMatchObject({ ok: true });
  expect(await outbox(dana.id)).toEqual([]);
  expect(await sql("select id from credentialing.notice where workspace_id = $1", [dana.workspaceId])).toEqual([]);
});

describe("the hourly look for deadlines", () => {
  const day = (date: string) => new Date(`${date}T18:00:00Z`);
  const mine = async (ws: string) => ((await sql("select reminded_on::text as on from credentialing.workspace where id = $1", [ws])) as { on: string | null }[])[0].on;

  it("reaches people who are not here, once a day, and leaves sample desks alone", async () => {
    const dana = await applicant();
    await ask(dana);
    await run();
    const sample = await createWorkspace(here.site.db, null);
    await remindEveryone(here.site.db, day("2027-01-08"));
    expect(await mine(dana.workspaceId)).toBe("2027-01-08");
    expect(await mine(sample)).toBe(DEMO_DATE);
    const [first] = await loadTray(dana.as(dana.caseId));
    expect(first).toMatchObject({ kind: "deadline", email: "waiting" });
    await run();
    const { email } = (await dana.who())!;
    expect(out.filter((e) => e.to === email).map((e) => e.subject)).toEqual(["We need something from you", "We need something from you"]);
    expect(await remindEveryone(here.site.db, day("2027-01-08"))).toBe(0);
  });

  it("goes on when one desk makes trouble", async () => {
    const [bad, good] = [await applicant(), await applicant()];
    await ask(bad);
    await sql("update credentialing.workspace set reminded_on = '2026-01-01' where id = $1", [bad.workspaceId]); // the longest ago, so it goes first
    await here.site.db.script(`create function credentialing.broken() returns trigger language plpgsql as $$ begin if new.workspace_id = '${bad.workspaceId}' then raise exception 'broken'; end if; return new; end $$; create trigger broken before insert on credentialing.notice for each row execute function credentialing.broken()`);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await remindEveryone(here.site.db, day("2027-01-08"));
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    await here.site.db.script("drop trigger broken on credentialing.notice; drop function credentialing.broken()");
    expect(await mine(good.workspaceId)).toBe("2027-01-08");
    expect(await mine(bad.workspaceId)).toBe("2026-01-01"); // so the next run tries again
  });
});

describe("whoever invited someone", () => {
  it("hears that they sent it and that it was decided, and not how", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const tessa = { db: here.site.db, workspaceId: ws, person: PEOPLE.find((p) => p.id === "tessa")!, now: NOW };
    const invited = await invite(tessa, null);
    if (!invited.ok) throw new Error(invited.error);
    const before = (await loadTray(tessa)).length;

    const robin = await someone();
    expect(await startInvited(here.site.db, robin.id, invited.code, NOW)).toMatchObject({ ok: true });
    await fillInSample(here.site.db, robin.id, NOW);
    expect(await robin.sign()).toMatchObject({ ok: true });
    const [{ workspaceId }] = await robin.signed();
    await noteDecision(here.site.db, workspaceId, (await robin.draft()).npi || SAMPLE_DOCTORS[0].npi);
    await noteDecision(here.site.db, workspaceId, SAMPLE_DOCTORS[0].npi); // a later review of the same person is not news to them
    const tray = await loadTray(tessa);
    expect(tray).toHaveLength(before + 2);
    expect(tray.map((n) => n.says)).toEqual(expect.arrayContaining([`${invited.name} sent the application you invited them to.`, `There is a decision on ${invited.name}, whom you invited.`]));
    expect(tray.every((n) => n.kind === "invited" && n.caseId === null)).toBe(true);
  });
});

it("gives the email service the key, so it can drop a second copy", async () => {
  const seen: RequestInit[] = [];
  vi.stubGlobal("fetch", async (_: string, options: RequestInit) => {
    seen.push(options);
    return new Response("{}");
  });
  await sendWithResend("secret", { to: "dana@example.com", subject: "Hi", text: "Hi", key: "row-1" });
  await sendWithResend("secret", { to: "dana@example.com", subject: "Hi", text: "Hi" });
  expect(seen.map((o) => new Headers(o.headers).get("idempotency-key"))).toEqual(["row-1", null]);
});
