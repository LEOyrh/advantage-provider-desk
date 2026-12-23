// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { wentOut } from "./accounts";
import { isTrial, type Says } from "./email";

/**
 * The emails that have to go out. A row is written in the same transaction as the change it is about, so there is never
 * a change without its email, or an email about a change that did not happen. Sending comes after.
 *
 * A row is claimed before it is sent, so two senders never take the same one. If the site stops in the middle, the claim
 * runs out and the row is sent again under the same key, which the email service drops as a copy.
 */

export const OUTBOX = {
  /** How long one sender has a row to itself. After every failed try the wait doubles, up to the longest. */
  claimMinutes: 5,
  longestWaitMinutes: 240,
  /** The email service forgets a key after 24 hours. Trying after that could send a second copy, so it stops before. */
  giveUpHours: 20,
  /**
   * The one about a new password has tries and not hours, about a week of them. A second copy does no harm, nobody else
   * would tell its owner, and when nobody has used the site for days it still deserves its next try.
   */
  passwordTries: 45,
  /** Notices for one person in a day. More wait until the next day, and go out as one. */
  perPersonADay: 10,
  /** After this many days without a single try, because of the limits, a person has to call. */
  heldDays: 2,
  /** What one run sends at most. */
  atOnce: 20,
} as const;

/**
 * Takes the account, then its desk, before anything on that desk, because that is the order in which they are deleted. The
 * other way round, the two could wait for each other, and the database would stop one of them.
 */
export async function holdOwner(tx: Db, ws: string): Promise<void> {
  await tx.query("select 1 from credentialing.account where id = (select account_id from credentialing.workspace where id = $1) for key share", [ws]);
  await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ws]);
}

/** For a change that can reach any file of a desk. The desk first, then its files, always in this order. */
export async function holdFiles(tx: Db, ws: string): Promise<void> {
  await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ws]);
  await tx.query("select id from credentialing.credential_case where workspace_id = $1 order by id for no key update", [ws]);
}

/**
 * Adds an email, or joins one for this person that has not been tried yet and still will be: it says there is something
 * new, and that covers both. Returns its id, or null for someone who only looks around and has no address.
 */
export async function queueMail(tx: Db, accountId: string, says: Says): Promise<string | null> {
  const [account] = await tx.query<{ email: string }>("select email from credentialing.account where id = $1", [accountId]);
  if (!account || isTrial(account)) return null;
  if (says !== "password") {
    const [waiting] = await tx.query<{ id: string }>(
      `update credentialing.outbox set says = case when $2 = 'asks' then 'asks' else says end
       where id = (select id from credentialing.outbox where account_id = $1 and says <> 'password' and tries = 0 and gave_up_at is null limit 1) and tries = 0 and gave_up_at is null returning id`,
      [accountId, says],
    );
    if (waiting) return waiting.id;
  }
  const id = randomUUID();
  await tx.query("insert into credentialing.outbox (id, account_id, says) values ($1, $2, $3)", [id, accountId, says]);
  return id;
}

export interface Waiting {
  id: string;
  to: string;
  says: Says;
  /** Tried for so long that the email service may have forgotten its key. */
  tooLate: boolean;
}

/** Takes the next email that is due, and keeps every other sender off it for a while. */
export async function nextMail(db: Db, most: { aDay: number; noticesADay: number }): Promise<Waiting | null> {
  const [mail] = await db.query<Waiting>(
    `update credentialing.outbox o
     set tries = tries + 1, first_tried_at = coalesce(first_tried_at, now()),
         try_after = now() + least(make_interval(mins => $1::int) * power(2, least(tries, 10)), make_interval(mins => $2::int))
     from credentialing.account a
     where a.id = o.account_id and o.id = (
       select w.id from credentialing.outbox w
       cross join (select ${wentOut("mail_sent")} as links, ${wentOut("notice_sent")} as notices) today
       where w.sent_at is null and w.gave_up_at is null and w.try_after <= now()
         and case when w.says = 'password' then today.links < $4::int
             else today.notices < $5::int and (select count(*) from credentialing.outbox s where s.account_id = w.account_id and s.sent_at > now() - interval '1 day') < $6::int end
       order by w.says <> 'password', w.written_at limit 1 for update of w skip locked
     )
     returning o.id, a.email as "to", o.says, case when o.says = 'password' then o.tries > $7::int else o.first_tried_at < now() - make_interval(hours => $3::int) end as "tooLate"`,
    [OUTBOX.claimMinutes, OUTBOX.longestWaitMinutes, OUTBOX.giveUpHours, most.aDay, most.noticesADay, OUTBOX.perPersonADay, OUTBOX.passwordTries],
  );
  return mail ?? null;
}

/** Notices that the limits have kept from going out for too long. */
export const heldBack = (db: Db) =>
  db.query<{ id: string }>("select id from credentialing.outbox where sent_at is null and gave_up_at is null and tries = 0 and says <> 'password' and written_at < now() - make_interval(days => $1::int) order by written_at limit $2::int", [
    OUTBOX.heldDays,
    OUTBOX.atOnce,
  ]);

export const noteMailSent = (db: Db, id: string) => db.query("update credentialing.outbox set sent_at = now(), failed_because = null where id = $1", [id]);

export const noteMailFailed = (db: Db, id: string, because: string) => db.query("update credentialing.outbox set failed_because = $2 where id = $1", [id, because]);

/** `held` is for one that was never tried. False when another sender was faster, and then there is nothing to give up. */
export const giveUpOn = async (db: Db, id: string, held: boolean) =>
  (await db.query("update credentialing.outbox set gave_up_at = now() where id = $1 and sent_at is null and gave_up_at is null and (tries = 0 or not $2::boolean) returning id", [id, held])).length > 0;
