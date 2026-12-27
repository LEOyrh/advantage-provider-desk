// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { sentInLastDaySql } from "./accounts";
import { isTrial, type Says } from "./email";

/**
 * Emails waiting to be sent. Each row is written in the same transaction as the change it reports, so a change is never
 * saved without its email.
 *
 * A sender claims a row before sending it, so two senders never take the same one. If the process stops halfway, the
 * claim expires and the row is sent again with the same key. The email service uses the key to drop duplicates.
 */

export const OUTBOX = {
  /** How long a sender's claim on a row lasts. The wait doubles after each failed try, up to `longestWaitMinutes`. */
  claimMinutes: 5,
  longestWaitMinutes: 240,
  /**
   * The email service forgets a key after 24 hours. Retrying after that could send a duplicate, so the app gives up
   * earlier.
   */
  giveUpHours: 20,
  /**
   * Emails about a new password are limited by tries, which last about a week, because a duplicate does no harm and
   * nothing else would tell the account owner. Counting tries also keeps an email alive when nobody has used the site
   * for days.
   */
  passwordTries: 45,
  /** Notices per person per day. Any more wait until the next day and go out as one email. */
  perPersonADay: 10,
  /** If the sending limits have blocked the first try for this many days, a person has to call instead. */
  heldDays: 2,
  /** The most emails one run sends. */
  atOnce: 20,
} as const;

/**
 * Queues an email. If this person already has an unsent notice that hasn't been tried, that one covers the new event
 * too. Returns the email's id, or null for a trial visitor, who has no address.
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
  /** True if it was retried for so long that the email service may have forgotten its key. */
  tooLate: boolean;
}

/** Claims the next email that is due, so no other sender takes it until the claim expires. */
export async function nextMail(db: Db, most: { aDay: number; noticesADay: number }): Promise<Waiting | null> {
  const [mail] = await db.query<Waiting>(
    `update credentialing.outbox o
     set tries = tries + 1, first_tried_at = coalesce(first_tried_at, now()),
         try_after = now() + least(make_interval(mins => $1::int) * power(2, least(tries, 10)), make_interval(mins => $2::int))
     from credentialing.account a
     where a.id = o.account_id and o.id = (
       select w.id from credentialing.outbox w
       cross join (select ${sentInLastDaySql("mail_sent")} as links, ${sentInLastDaySql("notice_sent")} as notices) today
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

/** Notices that the sending limits have held back for `heldDays`. */
export const heldBack = (db: Db) =>
  db.query<{ id: string }>("select id from credentialing.outbox where sent_at is null and gave_up_at is null and tries = 0 and says <> 'password' and written_at < now() - make_interval(days => $1::int) order by written_at limit $2::int", [
    OUTBOX.heldDays,
    OUTBOX.atOnce,
  ]);

export const noteMailSent = (db: Db, id: string) => db.query("update credentialing.outbox set sent_at = now(), failed_because = null where id = $1", [id]);

export const noteMailFailed = (db: Db, id: string, because: string) => db.query("update credentialing.outbox set failed_because = $2 where id = $1", [id, because]);

/** Pass `held` for an email that was never tried. Returns false if another sender has already handled it. */
export const giveUpOn = async (db: Db, id: string, held: boolean) =>
  (await db.query("update credentialing.outbox set gave_up_at = now() where id = $1 and sent_at is null and gave_up_at is null and (tries = 0 or not $2::boolean) returning id", [id, held])).length > 0;
