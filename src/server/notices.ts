// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadPeople } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { ASKS, EMAILED, newsOn, remindersOn, type Moment, type Notice, type NoticeKind } from "@/domain/notices";
import { LIMITS } from "./accounts";
import type { Context } from "./commands";
import { TRIALS, letter, type Email } from "./email";
import { giveUpOn, heldBack, holdOwner, nextMail, noteMailFailed, noteMailSent, OUTBOX, queueMail } from "./outbox";
import { deskClock } from "./workspace";

/** Tells people, keeps what they were told, and sends the emails that go with it. Who hears what is in domain/notices.ts. */

/** Part of the change it is about: call it inside the same transaction. */
export async function tell(tx: Db, ws: string, notices: Notice[], now: Date): Promise<void> {
  if (notices.length === 0) return;
  const told = await tx.query<{ id: string; kind: NoticeKind; accountId: string | null }>(
    `with new as (
       insert into credentialing.notice (workspace_id, id, person_id, kind, case_id, about, says, at)
       select $1::uuid, n.id, n."to", n.kind, n."caseId", n.about, n.says, $3::timestamptz
       from jsonb_to_recordset($2::text::jsonb) n(id uuid, "to" text, kind text, "caseId" text, about text, says text)
       on conflict (workspace_id, person_id, kind, about) do nothing returning id, kind, person_id
     )
     select new.id, new.kind, case when p.role = 'applicant' then w.account_id end as "accountId"
     from new join credentialing.person p on p.workspace_id = $1 and p.id = new.person_id join credentialing.workspace w on w.id = $1`,
    [ws, JSON.stringify(notices.map((n) => ({ ...n, id: randomUUID() }))), now.toISOString()],
  );
  // Only an applicant with an account has an inbox here. The staff are made up.
  const mailed = told.filter((n) => EMAILED[n.kind] && n.accountId !== null);
  if (mailed.length === 0) return;
  const outboxId = await queueMail(tx, mailed[0].accountId!, mailed.some((n) => ASKS.includes(n.kind)) ? "asks" : "news");
  if (outboxId) await tx.query("update credentialing.notice set outbox_id = $3 where workspace_id = $1 and id = any($2::uuid[])", [ws, mailed.map((n) => n.id), outboxId]);
}

/** Looks at a file after a change and tells whoever has to know. `before` is null when the file has just come in. */
export async function tellNews(tx: Db, ws: string, caseId: string, before: Moment | null, now: Date): Promise<void> {
  const [[file], people] = await Promise.all([loadFiles(tx, ws, caseId), loadPeople(tx, ws)]);
  await tell(tx, ws, newsOn(before, { file, state: evaluate(file, dayIn(now)) }, people), now);
}

/** The person who invited someone hears that it worked, and later that it was decided. Never how, and only the day. */
export async function tellInviter(tx: Db, { ws, id }: { ws: string; id: string }, what: "sent" | "decided"): Promise<void> {
  const [found] = await tx.query<{ name: string; invitedBy: string }>(`select name, invited_by as "invitedBy" from credentialing.invitation where workspace_id = $1 and id = $2`, [ws, id]);
  const says = what === "sent" ? `${found.name} sent the application you invited them to.` : `There is a decision on ${found.name}, whom you invited.`;
  await tell(tx, ws, [{ to: found.invitedBy, kind: "invited", caseId: null, about: `${id} ${what}`, says }], new Date(`${dayIn(await deskClock(tx, ws))}T18:00:00Z`)); // noon in Oklahoma, whenever it was
}

/** Once a day for each desk: deadlines that are close and sources that did not answer. Calling it again does nothing. */
export async function remind(db: Db, ws: string, now: Date): Promise<void> {
  const today = dayIn(now);
  await db.transaction(async (tx) => {
    await holdOwner(tx, ws);
    const mine = await tx.query("update credentialing.workspace set reminded_on = $2::date where id = $1 and (reminded_on is null or reminded_on < $2::date) returning id", [ws, today]);
    if (mine.length === 0) return;
    const [files, people] = await Promise.all([loadFiles(tx, ws), loadPeople(tx, ws)]);
    await tell(tx, ws, files.flatMap((file) => remindersOn({ file, state: evaluate(file, today) }, today, people)), now);
  });
}

/** For people who are not here to see it. A desk without an inbox behind it is looked over when somebody opens it. */
export async function remindEveryone(db: Db, now = new Date()): Promise<number> {
  const desks = await db.query<{ id: string }>(
    `select w.id from credentialing.workspace w join credentialing.account a on a.id = w.account_id
     where a.email not like '%' || $2::text and (w.reminded_on is null or w.reminded_on < $1::date)
       and exists (select from credentialing.credential_case c where c.workspace_id = w.id and not exists (select from credentialing.decision d where d.workspace_id = w.id and d.case_id = c.id))
     order by w.reminded_on nulls first limit 200`,
    [dayIn(now), TRIALS],
  );
  // One desk that cannot be read must not keep the others from hearing anything.
  for (const { id } of desks) await remind(db, id, now).catch((error) => console.error("Could not look over a desk for deadlines.", error));
  return desks.length;
}

/** Sends what is due. Safe to run at any time, by several at once, and as often as you like. */
export async function deliver(db: Db, site: string, send: (email: Email, what: "mail_sent" | "notice_sent") => Promise<void>): Promise<{ sent: number; failed: number }> {
  const count = { sent: 0, failed: 0 };
  for (let i = 0; i < OUTBOX.atOnce; i++) {
    const mail = await nextMail(db, { aDay: LIMITS.mailADay, noticesADay: LIMITS.noticeMailADay });
    if (!mail) break;
    if (mail.tooLate) {
      console.error(`Gave up on an email (${mail.says}, ${mail.id}).`);
      if (await handOver(db, mail.id)) count.failed += 1;
      continue;
    }
    try {
      await send({ to: mail.to, key: mail.id, ...letter(site, mail.says) }, mail.says === "password" ? "mail_sent" : "notice_sent");
    } catch (error) {
      console.error("An email in the outbox did not go out.", error);
      await noteMailFailed(db, mail.id, error instanceof Error ? error.message : "No reason given");
      count.failed += 1;
      continue;
    }
    await noteMailSent(db, mail.id);
    count.sent += 1;
  }
  for (const { id } of await heldBack(db)) {
    if (await handOver(db, id, true)) count.failed += 1;
  }
  return count;
}

/** An email that would not go out for most of a day becomes something for a person to do. False when it went out after all. */
async function handOver(db: Db, id: string, held = false): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The desk, its files, then the email, because a command takes them in that order too.
    const desks = await tx.query<{ ws: string }>("select w.id as ws from credentialing.workspace w join credentialing.outbox o on o.account_id = w.account_id where o.id = $1 order by w.id", [id]);
    for (const { ws } of desks) await holdOwner(tx, ws);
    await tx.query("select 1 from credentialing.credential_case c where exists (select from credentialing.notice n where n.outbox_id = $1 and n.workspace_id = c.workspace_id and n.case_id = c.id) order by c.workspace_id, c.id for no key update", [id]);
    if (!(await giveUpOn(tx, id, held))) return false;
    const files = await tx.query<{ ws: string; caseId: string; assignedTo: string; name: string }>(
      `select distinct n.workspace_id as ws, n.case_id as "caseId", c.assigned_to as "assignedTo", p.name
       from credentialing.notice n join credentialing.credential_case c on c.workspace_id = n.workspace_id and c.id = n.case_id
       join credentialing.provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id where n.outbox_id = $1`,
      [id],
    );
    for (const { ws, caseId, assignedTo, name } of files)
      await tell(tx, ws, [{ to: assignedTo, kind: "email_failed", caseId, about: `${caseId} ${id}`, says: `We could not send ${name} an email about this file. Call them.` }], await deskClock(tx, ws));
    return true;
  });
}

/** One notice, as the person it is for sees it. */
export interface Told {
  id: string;
  kind: NoticeKind;
  caseId: string | null;
  says: string;
  at: string;
  read: boolean;
  /** Null when no email went with it. */
  email: "sent" | "waiting" | "failed" | null;
}

const time = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
const COLUMNS = `n.id, n.kind, n.case_id as "caseId", n.says, ${time("n.at")} as at, n.read_at is not null as read,
  case when o.id is null then null when o.sent_at is not null then 'sent' when o.gave_up_at is not null then 'failed' else 'waiting' end as email`;
const NOTICES = "credentialing.notice n left join credentialing.outbox o on o.id = n.outbox_id";

/** What this person was told, newest first. Without a limit it is the last hundred, and whatever older ones they have not opened. */
export const loadTray = ({ db, workspaceId, person }: Context, limit: number | null = null) =>
  db.query<Told>(
    `select ${COLUMNS} from (select *, row_number() over (order by at desc, seq desc) as place from credentialing.notice where workspace_id = $1 and person_id = $2) n
     left join credentialing.outbox o on o.id = n.outbox_id
     where n.place <= coalesce($3::int, 100) or ($3::int is null and n.read_at is null) order by n.place`,
    [workspaceId, person.id, limit],
  );

/** How many each person on this desk has not opened. Someone with none is not in it. */
export async function countUnread(db: Db, ws: string): Promise<Record<string, number>> {
  const rows = await db.query<{ id: string; unread: number }>("select person_id as id, count(*)::int as unread from credentialing.notice where workspace_id = $1 and read_at is null group by person_id", [ws]);
  return Object.fromEntries(rows.map(({ id, unread }) => [id, unread]));
}

/** Marks these as read, as long as they are this person's own. Returns the first, so the page can go to what it is about. */
export async function markRead({ db, workspaceId, person, now }: Pick<Context, "db" | "workspaceId" | "now"> & { person: { id: string } }, ids: string[]): Promise<{ caseId: string | null; kind: NoticeKind } | null> {
  await db.query("update credentialing.notice set read_at = $4 where workspace_id = $1 and person_id = $2 and id::text = any($3::text[]) and read_at is null", [workspaceId, person.id, ids, now.toISOString()]);
  const [found] = await db.query<{ caseId: string | null; kind: NoticeKind }>(`select case_id as "caseId", kind from credentialing.notice where workspace_id = $1 and person_id = $2 and id::text = any($3::text[]) limit 1`, [workspaceId, person.id, ids]);
  return found ?? null;
}

/** Everyone who was told something about one file, for its history. */
export const loadToldAbout = (db: Db, ws: string, caseId: string) =>
  db.query<Told & { to: string; readAt: string | null }>(
    `select ${COLUMNS}, n.person_id as "to", ${time("n.read_at")} as "readAt" from ${NOTICES} where n.workspace_id = $1 and n.case_id = $2 order by n.at desc, n.seq desc limit 200`,
    [ws, caseId],
  );

/** What is new for the owner of an account, on every application they signed. For the pages before they open a file. */
export const loadNews = (db: Db, accountId: string) =>
  db.query<Told & { workspaceId: string; to: string }>(
    `select ${COLUMNS}, n.workspace_id as "workspaceId", n.person_id as "to" from ${NOTICES} join credentialing.signed_application s on s.workspace_id = n.workspace_id and s.case_id = n.person_id
     where s.account_id = $1 and n.read_at is null order by n.at desc, n.seq desc limit 20`,
    [accountId],
  );
