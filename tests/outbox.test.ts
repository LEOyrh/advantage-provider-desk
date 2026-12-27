// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import { SAMPLE_DOCTORS } from "@/domain/application";
import { LIMITS, countingMail, deleteAccount, trialPassword, sentInLastDaySql } from "@/server/accounts";
import { fillInSample, loadDraft, shownMark, sign, startInvited } from "@/server/applications";
import * as commands from "@/server/commands";
import { letter, sendWithResend, type Email } from "@/server/email";
import { invite, noteDecision, noteSent, renew } from "@/server/invitations";
import { deliver, loadNews, loadTray, remind, remindEveryone } from "@/server/notices";
import { OUTBOX, queueMail } from "@/server/outbox";
import { createWorkspace } from "@/server/workspace";
import { PASSWORD, SECRET, SITE, token } from "./support/accounts";
import { NOW, applicant, here, openForApplicants, someone, sql } from "./support/applicants";

/** Emails that go with a notice: each one goes out once, says nothing, and is never lost without somebody hearing of it. */

openForApplicants();

let out: Email[] = [];
let works: boolean | "slow" = true;
const logged = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(async () => {
  logged.mockClear();
  out = [];
  works = true;
  await sql("update credentialing.outbox set gave_up_at = now() where sent_at is null and gave_up_at is null"); // whatever an earlier test left
  await tomorrow();
});
/** Nothing went out yet today. The log refuses this from everyone, so its guard steps aside for a moment. */
const tomorrow = () =>
  here.site.db.script("alter table credentialing.account_event disable trigger user; delete from credentialing.account_event where what in ('mail_sent', 'notice_sent') or about in (select id from credentialing.account_event where what in ('mail_sent', 'notice_sent')); alter table credentialing.account_event enable trigger user");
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
const counted = async (what: "mail_sent" | "notice_sent") => (await sql(`select ${sentInLastDaySql(what)} as n`))[0].n;
/** One more made-up doctor for the same account, so there are two files on one desk. */
const another = async (dana: Awaited<ReturnType<typeof applicant>>) => {
  await fillInSample(here.site.db, dana.id, NOW);
  const result = await dana.sign();
  if (!result.ok) throw new Error(result.error);
  return result.caseId;
};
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
    expect(told).toMatchObject([{ caseId: dana.caseId, says: `We could not send ${dana.file.record.subject.name} an email about this file. Contact them by phone.` }]);
    expect((await loadTray(dana.as(dana.caseId)))[0].email).toBe("failed");
    expect(await run()).toEqual({ sent: 0, failed: 0 });
  });

  it("asks for a call about each file, when one email was about two", async () => {
    const dana = await applicant();
    const second = await another(dana);
    expect(await outbox(dana.id)).toHaveLength(1);
    works = false;
    await run();
    await later(dana.id, OUTBOX.giveUpHours + 1);
    await run();
    const told = (await loadTray(dana.as("nora"))).filter((n) => n.kind === "email_failed");
    expect(told.map((n) => n.caseId).sort()).toEqual([dana.caseId, second].sort());
  });

  it("writes the reason down, and does not count what never went out", async () => {
    const dana = await applicant();
    works = false;
    for (let i = 0; i < 3; i++) {
      await run();
      await later(dana.id, 5);
    }
    expect(logged).toHaveBeenCalledTimes(3);
    expect(await counted("notice_sent")).toBe(0);
    works = true;
    await run();
    expect(await counted("notice_sent")).toBe(1);
  });

});

it("sends it once when two senders run at the same moment", async () => {
  await applicant();
  works = "slow";
  await Promise.all([run(), run(), run()]);
  expect(out).toHaveLength(1);
});

describe("the daily limit", () => {
  const already = (n: number, what: "mail_sent" | "notice_sent") => sql("insert into credentialing.account_event (what) select $2 from generate_series(1, $1::int)", [n, what]);

  it("leaves room for people who cannot get in", async () => {
    const dana = await applicant();
    await queueMail(here.site.db, (await someone()).id, "password");
    await tomorrow();
    await already(LIMITS.noticeMailADay, "notice_sent");
    await run();
    expect(out.map((e) => e.subject)).toEqual(["Your password was changed"]);
    expect(await outbox(dana.id)).toMatchObject([{ tries: 0, sent: false, gone: false }]); // it waits, and nobody has given up on it

    await tomorrow();
    await run();
    expect(out).toHaveLength(2);
  });

  it("takes nothing from the emails for a lost password, however much news there is", async () => {
    await applicant();
    await tomorrow();
    await run();
    expect([await counted("notice_sent"), await counted("mail_sent")]).toEqual([1, 0]);
    await queueMail(here.site.db, (await someone()).id, "password");
    await tomorrow();
    await run();
    expect([await counted("notice_sent"), await counted("mail_sent")]).toEqual([0, 1]);
    expect(LIMITS.mailADay + LIMITS.noticeMailADay).toBeLessThan(100); // where the email service stops
  });

  it("asks for a call when it has held something back for two days", async () => {
    const dana = await applicant();
    await already(LIMITS.noticeMailADay, "notice_sent");
    await sql("update credentialing.outbox set written_at = now() - interval '47 hours' where account_id = $1", [dana.id]);
    expect(await run()).toEqual({ sent: 0, failed: 0 });
    await sql("update credentialing.outbox set written_at = now() - interval '49 hours' where account_id = $1", [dana.id]);
    expect(await run()).toEqual({ sent: 0, failed: 1 });
    expect((await loadTray(dana.as("nora"))).filter((n) => n.kind === "email_failed")).toHaveLength(1);
    expect(await run()).toEqual({ sent: 0, failed: 0 });

    // What comes after that is a new email, and goes out.
    await tomorrow();
    await ask(dana);
    expect(await run()).toEqual({ sent: 1, failed: 0 });
    expect(await outbox(dana.id)).toMatchObject([{ gone: true, tries: 0 }, { says: "asks", sent: true }]);
  });

  it.each(["has sent it", "is sending it"])("sends one that it held back or asks for a call, and never both, when someone else %s", async (when) => {
    const dana = await applicant();
    await already(LIMITS.noticeMailADay, "notice_sent");
    await sql("update credentialing.outbox set written_at = now() - interval '49 hours' where account_id = $1", [dana.id]);
    // The day is over right after the first sender has listed what waits, and a second one is faster.
    let answer = () => {};
    let arrived = () => {};
    const answered = new Promise<void>((done) => (answer = done));
    const withService = new Promise<void>((done) => (arrived = done));
    const slow = countingMail(here.site.db, SECRET, async (email) => {
      arrived();
      await answered;
      await send(email);
    });
    let second: ReturnType<typeof run> | null = null;
    const db: Db = {
      ...here.site.db,
      query: async (text, params) => {
        const rows = await here.site.db.query(text, params);
        if (text.includes("written_at < now() - make_interval(days") && !second) {
          await tomorrow();
          second = deliver(here.site.db, SITE, slow);
          await withService;
          if (when === "has sent it") {
            answer();
            await second;
          }
        }
        return rows as never;
      },
    };
    expect(await deliver(db, SITE, countingMail(here.site.db, SECRET, send))).toEqual({ sent: 0, failed: 0 });
    answer();
    expect(await second).toEqual({ sent: 1, failed: 0 });
    expect((await loadTray(dana.as("nora"))).filter((n) => n.kind === "email_failed")).toEqual([]);
  });

  it("holds when many are sent at the same moment by a slow service", async () => {
    const many = LIMITS.noticeMailADay + 5;
    await sql("insert into credentialing.account (id, name, email, email_confirmed) select 'many-' || n, 'Dana', 'many-' || n || '@example.com', true from generate_series(1, $1::int) n", [many]);
    let answer = () => {};
    let arrived = () => {};
    const answered = new Promise<void>((done) => (answer = done));
    const slow = countingMail(here.site.db, SECRET, async (email) => {
      arrived();
      await answered;
      out.push(email);
    });
    const runs: Promise<unknown>[] = [];
    for (let n = 1; n <= many; n++) {
      await queueMail(here.site.db, `many-${n}`, "news");
      const next = new Promise<void>((done) => (arrived = done));
      runs.push(deliver(here.site.db, SITE, slow));
      await Promise.race([next, runs.at(-1)]); // it is with the service now, or there was nothing to send
    }
    answer();
    await Promise.all(runs);
    expect(out).toHaveLength(LIMITS.noticeMailADay);
  });

  it("stops everything before the email service does", async () => {
    await queueMail(here.site.db, (await someone()).id, "password");
    await tomorrow();
    await already(LIMITS.mailADay, "mail_sent");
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

  it("does not happen without the email about it", async () => {
    const dana = await someone();
    const { email } = (await dana.who())!;
    await dana.askReset(email);
    await here.site.db.script("create function credentialing.broken() returns trigger language plpgsql as $$ begin raise exception 'broken'; end $$; create trigger broken before insert on credentialing.outbox for each row execute function credentialing.broken()");
    await dana.reset(token(here.site.inbox.at(-1)!), "another long password here").catch(() => {});
    await here.site.db.script("drop trigger broken on credentialing.outbox; drop function credentialing.broken()");
    expect((await here.site.visitor().signIn(email, "another long password here")).ok).toBe(false);
    expect((await here.site.visitor().signIn(email, PASSWORD)).ok).toBe(true);
  });

  it("is still told after days without an email service, or without a visitor, and tried about a week", async () => {
    const dana = await someone();
    await queueMail(here.site.db, dana.id, "password");
    works = false;
    await run();
    await later(dana.id, 9 * 24);
    works = true;
    expect(await run()).toEqual({ sent: 1, failed: 0 });

    await queueMail(here.site.db, dana.id, "password");
    works = false;
    await run();
    logged.mockClear();
    await sql("update credentialing.outbox set tries = $2, try_after = now() where account_id = $1 and sent_at is null", [dana.id, OUTBOX.passwordTries]);
    expect(await run()).toEqual({ sent: 0, failed: 1 });
    expect(logged.mock.calls.join()).toContain("Gave up on an email (password");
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

  it("tells about each file when two have the same deadline", async () => {
    const dana = await applicant();
    const second = await another(dana);
    await remindEveryone(here.site.db, day("2027-01-04"));
    const due = (await loadTray(dana.as("nora"))).filter((n) => n.kind === "deadline");
    expect(new Set(due.map((n) => n.says.replace(/^.+: /, ""))).size).toBe(1); // the same words, so only the file sets them apart
    expect(due.map((n) => n.caseId).sort()).toEqual([dana.caseId, second].sort());
  });

  it("leaves people alone who only look around", async () => {
    const visitor = here.site.visitor();
    await visitor.tryOut();
    const account = (await visitor.who())!;
    await fillInSample(here.site.db, account.id, NOW);
    const { answers } = await loadDraft(here.site.db, account.id);
    expect(await sign(visitor.desk(), { typedName: answers.name, password: trialPassword(SECRET, account)!, agreed: true, shown: shownMark(answers) }, NOW)).toMatchObject({ ok: true });
    const [{ id }] = (await sql("select id from credentialing.workspace where account_id = $1", [account.id])) as { id: string }[];
    const before = await mine(id);
    await remindEveryone(here.site.db, day("2027-01-08"));
    expect(await mine(id)).toBe(before);
  });

  it("goes on when one desk makes trouble", async () => {
    const [bad, good] = [await applicant(), await applicant()];
    await ask(bad);
    await sql("update credentialing.workspace set reminded_on = '2026-01-01' where id = $1", [bad.workspaceId]); // the longest ago, so it goes first
    await here.site.db.script(`create function credentialing.broken() returns trigger language plpgsql as $$ begin if new.workspace_id = '${bad.workspaceId}' then raise exception 'broken'; end if; return new; end $$; create trigger broken before insert on credentialing.notice for each row execute function credentialing.broken()`);
    await remindEveryone(here.site.db, day("2027-01-08"));
    expect(logged).toHaveBeenCalledTimes(1);
    await here.site.db.script("drop trigger broken on credentialing.notice; drop function credentialing.broken()");
    expect(await mine(good.workspaceId)).toBe("2027-01-08");
    expect(await mine(bad.workspaceId)).toBe("2026-01-01"); // so the next run tries again
  });
});

describe("whoever invited someone", () => {
  const inviter = async () => {
    const ws = await createWorkspace(here.site.db, null);
    const tessa = { db: here.site.db, workspaceId: ws, person: PEOPLE.find((p) => p.id === "tessa")!, now: NOW };
    const invited = await invite(tessa, null);
    if (!invited.ok) throw new Error(invited.error);
    return { tessa, invited, heard: async () => (await loadTray(tessa)).filter((n) => n.says.includes(invited.name)) };
  };
  const signs = async (code: string) => {
    const robin = await someone();
    expect(await startInvited(here.site.db, robin.id, code, NOW)).toMatchObject({ ok: true });
    await fillInSample(here.site.db, robin.id, NOW);
    expect(await robin.sign()).toMatchObject({ ok: true });
    const [{ workspaceId }] = await robin.signed();
    return { ...robin, workspaceId };
  };

  it("hears nothing more about someone who is gone, and hears about the next one", async () => {
    const { invited, heard } = await inviter();
    const robin = await signs(invited.code);
    await noteDecision(here.site.db, robin.workspaceId, SAMPLE_DOCTORS[0].npi);
    expect(await heard()).toHaveLength(2);
    expect(await deleteAccount(robin.desk(), PASSWORD)).toMatchObject({ ok: true });
    expect(await heard()).toEqual([]);
    await signs(invited.code); // the invitation is open again
    expect(await heard()).toHaveLength(1);
  });

  it("gets the day and not the time", async () => {
    const { invited, heard } = await inviter();
    await sql("update credentialing.workspace set created_at = created_at - interval '95 minutes' where account_id is null");
    await signs(invited.code);
    expect((await heard()).map((n) => n.at)).toEqual([`${DEMO_DATE}T18:00:00Z`]);
  });

  it("does not get an old decision as news", async () => {
    const { invited, heard } = await inviter();
    const robin = await signs(invited.code);
    await sql("update credentialing.invitation_progress set decided = true where account_id = $1", [robin.id]); // before there were notices
    await noteDecision(here.site.db, robin.workspaceId, SAMPLE_DOCTORS[0].npi);
    expect(await heard()).toHaveLength(1);
  });

  it("hears that they sent it and that it was decided, and not how", async () => {
    const { tessa, invited } = await inviter();
    const before = (await loadTray(tessa)).length;
    const { workspaceId, ...robin } = await signs(invited.code);
    await noteDecision(here.site.db, workspaceId, (await robin.draft()).npi || SAMPLE_DOCTORS[0].npi);
    await noteDecision(here.site.db, workspaceId, SAMPLE_DOCTORS[0].npi); // a later review of the same person is not news to them
    const tray = await loadTray(tessa);
    expect(tray).toHaveLength(before + 2);
    expect(tray.map((n) => n.says)).toEqual(expect.arrayContaining([`${invited.name} sent the application you invited them to.`, `There is a decision on ${invited.name}, whom you invited.`]));
    expect(tray.every((n) => n.kind === "invited" && n.caseId === null)).toBe(true);
  });
});

/**
 * The test database takes one connection at a time, so nobody ever waits here. This checks the order of the locks, which
 * is what keeps two people on the hosted one from waiting for each other.
 */
describe("the order in which rows are held", () => {
  const watched = async (work: (db: Db) => Promise<unknown>) => {
    const lines: string[] = [];
    const { db } = here.site;
    await work({
      ...db,
      transaction: (inside) =>
        db.transaction((tx) => {
          const seen: Db = { ...tx, query: (text, params) => (lines.push(text), tx.query(text, params)) };
          return inside({ ...seen, transaction: (nested) => nested(seen) });
        }),
    });
    return lines.filter((line) => /for (key share|update|no key update)|^\s*(update|insert|delete)/.test(line));
  };
  const ACCOUNT = /from credentialing\.account where id = .+ for key share$/;
  const DESK = /from credentialing\.workspace where id = \$1 for key share$/;

  it("goes from the desk to an invitation that gets a new link", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const tessa = { db: here.site.db, workspaceId: ws, person: PEOPLE.find((p) => p.id === "tessa")!, now: NOW };
    const [{ id }] = (await sql("select id::text as id from credentialing.invitation where workspace_id = $1 order by id limit 1", [ws])) as { id: string }[];
    const [first] = await watched((db) => renew({ ...tessa, db }, id));
    expect(first).toMatch(DESK);
  });

  it("starts with the account, its desk and its files, before an email that nobody could send", async () => {
    const dana = await applicant();
    works = false;
    await run();
    await later(dana.id, OUTBOX.giveUpHours + 1);
    const [account, desk, files, email] = await watched((db) => deliver(db, SITE, send));
    expect(account).toMatch(ACCOUNT);
    expect(desk).toMatch(DESK);
    expect(files).toMatch(/from credentialing\.credential_case .+ for no key update$/);
    expect(email).toMatch(/^update credentialing\.outbox set gave_up_at/);
  });

  it("starts with the account and its desk, for a command, the monthly check and a reminder", async () => {
    const dana = await applicant();
    const asks = await watched((db) => commands.askApplicant({ ...dana.as("nora"), db }, dana.caseId, ["license"], "Please send this document to us."));
    const monthly = await watched((db) => commands.runMonthly({ ...dana.as("nora"), db }));
    const reminds = await watched((db) => remind(db, dana.workspaceId, new Date("2027-01-08T18:00:00Z")));
    for (const [first, second] of [asks, monthly, reminds]) {
      expect(first).toMatch(ACCOUNT);
      expect(second).toMatch(DESK);
    }
  });

  it("goes from the inviter's desk to the invitation, for a signature and a decision", async () => {
    const dana = await applicant();
    for (const work of [(tx: Db) => noteSent(tx, dana.id, "1990000011", DEMO_DATE), (tx: Db) => noteDecision(tx, dana.workspaceId, "1990000011")]) {
      const [desk, invitation] = await watched((db) => db.transaction(work));
      expect(desk).toMatch(/from credentialing\.workspace where id in .+ for key share$/);
      expect(invitation).toMatch(/^update credentialing\.invitation_progress/);
    }
  });
});

it("gives the email service a key for each email and its words, so it can drop a second copy and nothing else", async () => {
  const seen: RequestInit[] = [];
  vi.stubGlobal("fetch", async (_: string, options: RequestInit) => {
    seen.push(options);
    return new Response("{}");
  });
  const email = { to: "dana@example.com", subject: "Hi", text: "Hi" };
  for (const one of [{ ...email, key: "row-1" }, { ...email, key: "row-1" }, { ...email, text: "Hello", key: "row-1" }, { ...email, key: "row-2" }, email]) await sendWithResend("secret", one);
  const [first, again, reworded, other, none] = seen.map((o) => new Headers(o.headers).get("idempotency-key"));
  expect(first).toMatch(/^row-1-[0-9a-f]{16}$/);
  expect(again).toBe(first);
  expect(new Set([first, reworded, other]).size).toBe(3);
  expect(none).toBeNull();
});
