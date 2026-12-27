// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles, loadPeople } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import type { Evaluation, Moment } from "@/domain/evaluate/line";
import { overNow } from "@/domain/evaluate/requests";
import { newsOn, remindersOn, type NoticeKind } from "@/domain/notices";
import type { CaseFile } from "@/domain/types";
import { LIMITS } from "./accounts";
import type { Context } from "./context";
import { TRIALS, letter, type Email } from "./email";
import { syncNetworkChanges } from "./feed";
import { lockOwner } from "./locks";
import { giveUpOn, heldBack, nextMail, noteMailFailed, noteMailSent, OUTBOX } from "./outbox";
import { createNotices } from "./tell";
import { deskClock } from "./workspace";

/** Creates and loads notices, and sends their emails. The rules for who gets which notice are in domain/notices.ts. */

/** Evaluates a file after a change and notifies the people it concerns. `before` is null for a new file. */
export async function notifyAboutChange(tx: Db, ws: string, caseId: string, before: Moment | null, now: Date): Promise<void> {
  const [[file], people] = await Promise.all([loadFiles(tx, ws, caseId), loadPeople(tx, ws)]);
  const state = evaluate(file, dayIn(now));
  await createNotices(tx, ws, newsOn(before, { file, state }, people), now);
  await endRequests(tx, ws, file, state, dayIn(now));
}

/**
 * Records which requests have ended. Otherwise an old request would return with its old due date when the item has
 * another problem later.
 */
async function endRequests(tx: Db, ws: string, file: CaseFile, state: Evaluation, today: string): Promise<void> {
  if (file.decision) return;
  for (const { id } of overNow(file, state))
    await tx.query("insert into credentialing.request_end (workspace_id, request_id, case_id, ended_on) values ($1, $2, $3, $4::date) on conflict do nothing", [ws, id, file.record.id, today]);
}

/**
 * Tells the inviter that the application was sent, and later that there is a decision. The notice never says what the
 * decision is, and its time shows only the day.
 */
export async function tellInviter(tx: Db, { ws, id }: { ws: string; id: string }, what: "sent" | "decided"): Promise<void> {
  const [found] = await tx.query<{ name: string; invitedBy: string }>(`select name, invited_by as "invitedBy" from credentialing.invitation where workspace_id = $1 and id = $2`, [ws, id]);
  const says = what === "sent" ? `${found.name} sent the application you invited them to.` : `There is a decision on ${found.name}, whom you invited.`;
  await createNotices(tx, ws, [{ to: found.invitedBy, kind: "invited", caseId: null, about: `${id} ${what}`, says }], new Date(`${dayIn(await deskClock(tx, ws))}T18:00:00Z`)); // always noon in Oklahoma
}

/**
 * Creates the daily notices about close deadlines and sources that didn't respond. It runs once a day per workspace,
 * and calling it again does nothing.
 */
export async function remind(db: Db, ws: string, now: Date): Promise<void> {
  const today = dayIn(now);
  await db.transaction(async (tx) => {
    await lockOwner(tx, ws);
    const mine = await tx.query("update credentialing.workspace set reminded_on = $2::date where id = $1 and (reminded_on is null or reminded_on < $2::date) returning id", [ws, today]);
    if (mine.length === 0) return;
    const [files, people] = await Promise.all([loadFiles(tx, ws), loadPeople(tx, ws)]);
    const moments = files.map((file) => ({ file, state: evaluate(file, today) }));
    await createNotices(tx, ws, moments.flatMap((moment) => remindersOn(moment, today, people)), now);
    // A change on another file or a new date can also complete a request.
    for (const { file, state } of moments) await endRequests(tx, ws, file, state, today);
    // A new date can change the network by itself, for example when a license expires or someone starts at another
    // location.
    await syncNetworkChanges(tx, ws, now);
  });
}

/**
 * Creates the daily notices for account owners, who may not visit the site that day. Other workspaces have no real
 * inbox and are checked when someone opens them.
 */
export async function remindEveryone(db: Db, now = new Date()): Promise<number> {
  const desks = await db.query<{ id: string }>(
    `select w.id from credentialing.workspace w join credentialing.account a on a.id = w.account_id
     where a.email not like '%' || $2::text and (w.reminded_on is null or w.reminded_on < $1::date)
       and exists (select from credentialing.credential_case c where c.workspace_id = w.id and not exists (select from credentialing.decision d where d.workspace_id = w.id and d.case_id = c.id))
     order by w.reminded_on nulls first limit 200`,
    [dayIn(now), TRIALS],
  );
  // A failure in one workspace must not stop the others.
  for (const { id } of desks) await remind(db, id, now).catch((error) => console.error("Could not look over a desk for deadlines.", error));
  return desks.length;
}

/** Sends the emails that are due. It is safe to run at any time and several times at once. */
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

/**
 * Gives up on an email and asks the coordinator to contact the provider instead. Returns false if the email was sent or
 * handled in the meantime.
 */
async function handOver(db: Db, id: string, held = false): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Lock the workspace, its files and then the email, in the same order as a command.
    const desks = await tx.query<{ ws: string }>("select w.id as ws from credentialing.workspace w join credentialing.outbox o on o.account_id = w.account_id where o.id = $1 order by w.id", [id]);
    for (const { ws } of desks) await lockOwner(tx, ws);
    const about = "select from credentialing.notice n where n.outbox_id = $1 and n.workspace_id = c.workspace_id and n.case_id = c.id";
    await tx.query(
      `select 1 from credentialing.credential_case c where exists (${about}) order by c.workspace_id, c.id for no key update`,
      [id],
    );
    if (!(await giveUpOn(tx, id, held))) return false;
    const files = await tx.query<{ ws: string; caseId: string; assignedTo: string; name: string }>(
      `select distinct n.workspace_id as ws, n.case_id as "caseId", c.assigned_to as "assignedTo", p.name
       from credentialing.notice n join credentialing.credential_case c on c.workspace_id = n.workspace_id and c.id = n.case_id
       join credentialing.provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id where n.outbox_id = $1`,
      [id],
    );
    for (const { ws, caseId, assignedTo, name } of files) {
      const says = `We could not send ${name} an email about this file. Contact them by phone.`;
      const line = { to: assignedTo, kind: "email_failed" as const, caseId, about: `${caseId} ${id}`, says };
      await createNotices(tx, ws, [line], await deskClock(tx, ws));
    }
    return true;
  });
}

export interface Told {
  id: string;
  kind: NoticeKind;
  caseId: string | null;
  says: string;
  at: string;
  read: boolean;
  /** Null if the notice has no email. */
  email: "sent" | "waiting" | "failed" | null;
}

const time = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
const COLUMNS = `n.id, n.kind, n.case_id as "caseId", n.says, ${time("n.at")} as at, n.read_at is not null as read,
  case when o.id is null then null when o.sent_at is not null then 'sent' when o.gave_up_at is not null then 'failed' else 'waiting' end as email`;
const NOTICES = "credentialing.notice n left join credentialing.outbox o on o.id = n.outbox_id";

/** This person's notices, newest first. Without a limit, it returns the last hundred and any older unread ones. */
export const loadTray = ({ db, workspaceId, person }: Context, limit: number | null = null) =>
  db.query<Told>(
    `select ${COLUMNS} from (select *, row_number() over (order by at desc, seq desc) as place from credentialing.notice where workspace_id = $1 and person_id = $2) n
     left join credentialing.outbox o on o.id = n.outbox_id
     where n.place <= coalesce($3::int, 100) or ($3::int is null and n.read_at is null) order by n.place`,
    [workspaceId, person.id, limit],
  );

/** Unread notices per person in this workspace. People with none are left out. */
export async function countUnread(db: Db, ws: string): Promise<Record<string, number>> {
  const rows = await db.query<{ id: string; unread: number }>(
    `select person_id as id, count(*)::int as unread from credentialing.notice
     where workspace_id = $1 and read_at is null group by person_id`,
    [ws],
  );
  return Object.fromEntries(rows.map(({ id, unread }) => [id, unread]));
}

/** Marks the person's own notices as read. Returns one of them, so the page can open what it is about. */
export async function markRead(
  { db, workspaceId, person, now }: Pick<Context, "db" | "workspaceId" | "now"> & { person: { id: string } },
  ids: string[],
): Promise<{ caseId: string | null; kind: NoticeKind } | null> {
  await db.query(
    `update credentialing.notice set read_at = $4
     where workspace_id = $1 and person_id = $2 and id::text = any($3::text[]) and read_at is null`,
    [workspaceId, person.id, ids, now.toISOString()],
  );
  const [found] = await db.query<{ caseId: string | null; kind: NoticeKind }>(
    `select case_id as "caseId", kind from credentialing.notice
     where workspace_id = $1 and person_id = $2 and id::text = any($3::text[]) limit 1`,
    [workspaceId, person.id, ids],
  );
  return found ?? null;
}

export const loadToldAbout = (db: Db, ws: string, caseId: string) =>
  db.query<Told & { to: string; readAt: string | null }>(
    `select ${COLUMNS}, n.person_id as "to", ${time("n.read_at")} as "readAt" from ${NOTICES} where n.workspace_id = $1 and n.case_id = $2 order by n.at desc, n.seq desc limit 200`,
    [ws, caseId],
  );

/** Unread notices on every application this account has signed. For the pages shown before a file is opened. */
export const loadNews = (db: Db, accountId: string) =>
  db.query<Told & { workspaceId: string; to: string }>(
    `select ${COLUMNS}, n.workspace_id as "workspaceId", n.person_id as "to" from ${NOTICES}
     where n.read_at is null and exists (select from credentialing.signed_application s where s.account_id = $1 and s.workspace_id = n.workspace_id and s.case_id = n.person_id) order by n.at desc, n.seq desc limit 20`,
    [accountId],
  );
