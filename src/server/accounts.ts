// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHmac, randomUUID } from "node:crypto";
import { isPasswordCompromised } from "better-auth/plugins";
import { jwtVerify } from "jose";
import { z } from "zod";
import type { Db } from "@/db/client";
import { hasSsn } from "@/domain/ssn";
import { RULES, type Auth } from "./auth";
import type { Refusal, Result } from "./context";
import { TRIALS, isTrial, type Email } from "./email";

/**
 * Account rules on top of the sign-in library: limits on attempts, sign-out, and a log entry for each event. No
 * response reveals whether an email address has an account.
 */

export const LIMITS = {
  /**
   * Failed attempts per account, and attempts per IP address, within `windowMinutes`. An office can share one IP
   * address.
   */
  triesPerAccount: 10,
  triesPerAddress: 50,
  windowMinutes: 15,
  /** NIST SP 800-63B-4 allows at most 100 wrong passwords in a row. After that, the password has to be reset. */
  wrongInARow: 100,
  /**
   * Correct passwords entered to sign something, per account per day. Each one adds a log entry that can't be deleted.
   */
  signaturesADay: 20,
  /** Emails of one kind: per person per hour, and per IP address per day. */
  mailPerPerson: 3,
  mailPerAddress: 10,
  /**
   * The email service allows 100 emails a day. Links and password resets get 75 of them. Sign-ups stop at 60, so people
   * who already have an account can still get in. Notices have a separate limit of 15, because one visitor could
   * otherwise cause enough notices to block everyone's password resets.
   */
  mailADay: 75,
  signUpMailADay: 60,
  noticeMailADay: 15,
  leakCheckSeconds: 5,
  unconfirmedDays: 7,
  /** Trial accounts opened per day, per IP address and in total. */
  trialsPerAddress: 30,
  trialsADay: 300,
} as const;

export interface Account {
  id: string;
  name: string;
  email: string;
  signedInAt: Date;
  sessionId: string;
}

export interface Desk {
  db: Db;
  auth: Auth;
  secret: string;
  /** Identifies the visitor's IP address for one day. The address itself is never stored. */
  addressMark: string | null;
  headers: Headers;
  /** Runs work after the response is sent, so the response time doesn't reveal whether an account exists. */
  later: (work: Promise<unknown>) => void;
}

type Ask = "sign_up_asked" | "link_asked" | "reset_asked";
type Event =
  | Ask
  | "trial_opened"
  | "mail_sent"
  | "notice_sent"
  | "sign_in_tried"
  | "refused"
  | "confirmed"
  | "signed_in"
  | "signed_out"
  | "timed_out"
  | "password_changed"
  | "password_confirmed"
  | "deleted";
/** Events the account page can show. An attempt without a successful result is shown as a wrong password. */
export type Activity = Exclude<Event, "sign_in_tried" | "mail_sent" | "notice_sent" | "trial_opened" | "deleted"> | "wrong_password";

export const emailMark = (secret: string, email: string) => createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex");

/** Returns the id of the new event. `about` is the id of the attempt or request that led to it. */
export async function writeEvent(
  db: Db,
  what: Event,
  { account = null, mark = null, address = null, about = null }: { account?: string | null; mark?: string | null; address?: string | null; about?: string | null },
): Promise<string> {
  const [line] = await db.query<{ id: string }>(
    "insert into credentialing.account_event (what, account_id, email_mark, address_mark, about) values ($1, $2, $3, $4, $5::bigint) returning id::text as id",
    [what, account, mark, address, about],
  );
  return line.id;
}

const refusal = (error: string): Refusal => ({ ok: false, error });
const done = (message = ""): Result => ({ ok: true, message });
const REST = refusal(`Too many attempts. Wait ${LIMITS.windowMinutes} minutes or reset your password.`);
const LOCKED = refusal("Too many failed attempts. Reset your password to sign in.");
const BUSY = refusal("Too many emails were requested from your location. Try again tomorrow.");
const BUSY_TODAY = refusal("We cannot send more emails today. Try again tomorrow.");
/**
 * The same message for a wrong password and an unconfirmed email. A separate message for the second would reveal that
 * the email had no account before.
 */
const WRONG = refusal("We could not sign you in. The email and password do not match, or the email is not confirmed yet. Check your inbox for a confirmation link.");
const NOT_YOURS = refusal("This is not the password you chose when you signed up. Try again, or sign up again.");
const OLD_LINK = refusal("This link is too old or was already used.");

/** Returns the library's error code for a refusal, and rethrows any other error. */
function rethrowUnlessRefusal(error: unknown): string {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  if (typeof code !== "string") throw error;
  return code;
}

/**
 * Records an attempt and then counts, so a hundred attempts at once are all counted. A refused attempt doesn't count,
 * because its password was never checked and anyone could otherwise lock an account permanently in a second. A visitor
 * who is already over the limit is refused without a new row, so nobody can fill the database with attempts.
 */
async function countTry(desk: Desk, mark: string): Promise<{ tried: string; stop: Refusal | null }> {
  const over = (account: number, address: number, wrong: number) =>
    wrong > LIMITS.wrongInARow ? LOCKED : account > LIMITS.triesPerAccount || address > LIMITS.triesPerAddress ? REST : null;
  const before = await tries(desk, mark);
  const already = over(before.accountLines, before.addressLines, before.wrong + 1);
  if (already) return { tried: "", stop: already };
  const tried = await writeEvent(desk.db, "sign_in_tried", { mark, address: desk.addressMark });
  const now = await tries(desk, mark);
  const stop = over(now.account, now.address, now.wrong);
  if (stop) await writeEvent(desk.db, "refused", { mark, address: desk.addressMark, about: tried });
  return { tried, stop };
}

interface Tries {
  /** Attempts in the last 15 minutes. The `Lines` fields include the refused ones. */
  account: number;
  accountLines: number;
  address: number;
  addressLines: number;
  /** Wrong passwords since the last correct one or the last password change. */
  wrong: number;
}

async function tries({ db, addressMark }: Desk, mark: string): Promise<Tries> {
  const [n] = await db.query<Tries>(
    `with entered as (select coalesce(max(id), 0) as last from credentialing.account_event where email_mark = $1 and what in ('signed_in', 'password_changed', 'password_confirmed')),
     try as (
       select email_mark = $1 and id > last as mine, address_mark = $2 as here, at > now() - make_interval(mins => $3::int) as recent,
              exists (select from credentialing.account_event no where no.about = line.id and no.what = 'refused') as refused
       from credentialing.account_event line, entered
       where what = 'sign_in_tried' and (email_mark = $1 and id > last or address_mark = $2)
     )
     select count(*) filter (where mine and recent and not refused)::int as account, count(*) filter (where mine and recent)::int as "accountLines",
            count(*) filter (where here and recent and not refused)::int as address, count(*) filter (where here and recent)::int as "addressLines",
            count(*) filter (where mine and not refused)::int as wrong
     from try`,
    [mark, addressMark, LIMITS.windowMinutes],
  );
  return n;
}

/**
 * Counts a request for an email in the same way. "enough" means this person already got several in the last hour. Those
 * links still work, so the response stays the same and no email is sent. Nobody can flood an inbox, and nobody can keep
 * its owner from getting a link.
 *
 * Each kind of email has its own count. With one shared count, the number of sign-ups left would reveal whether a new
 * link was sent, and therefore whether the email was free.
 */
async function countMail(desk: Desk, what: Ask, mark: string, about: string | null = null): Promise<"send" | "enough" | Result> {
  const verdict = (person: number, address: number, sent: number) =>
    address > LIMITS.mailPerAddress
      ? BUSY
      : sent >= (what === "sign_up_asked" ? LIMITS.signUpMailADay : LIMITS.mailADay)
        ? BUSY_TODAY
        : person > LIMITS.mailPerPerson
          ? "enough"
          : "send";
  const before = await mails(desk, what, mark);
  const already = verdict(before.personLines, before.addressLines, before.sent);
  if (already !== "send") return already;
  const asked = await writeEvent(desk.db, what, { mark, address: desk.addressMark, about });
  const now = await mails(desk, what, mark);
  const answer = verdict(now.person, now.address, now.sent);
  if (answer !== "send") await writeEvent(desk.db, "refused", { mark, address: desk.addressMark, about: asked });
  return answer;
}

interface Mails {
  /**
   * Emails to this person in the last hour, or since their last password change. `personLines` includes the refused
   * ones.
   */
  person: number;
  personLines: number;
  /** Emails requested from this IP address in the last day. `addressLines` includes the refused ones. */
  address: number;
  addressLines: number;
  /** All emails sent in the last day. */
  sent: number;
}

async function mails({ db, addressMark }: Desk, what: Ask, mark: string): Promise<Mails> {
  const [n] = await db.query<Mails>(
    `with changed as (select coalesce(max(id), 0) as last from credentialing.account_event where email_mark = $1 and what = 'password_changed'),
     ask as (
       select email_mark = $1 and id > last and at > now() - interval '1 hour' as mine, address_mark = $2 as here,
              exists (select from credentialing.account_event no where no.about = line.id and no.what = 'refused') as refused
       from credentialing.account_event line, changed
       where what = $3 and at > now() - interval '1 day' and (email_mark = $1 or address_mark = $2)
     )
     select count(*) filter (where mine and not refused)::int as person, count(*) filter (where mine)::int as "personLines",
            count(*) filter (where here and not refused)::int as address, count(*) filter (where here)::int as "addressLines",
            ${sentInLastDaySql("mail_sent")} as sent
     from ask`,
    [mark, addressMark, what],
  );
  return n;
}

/**
 * SQL that counts the emails of one kind in the last day. A failed email has a `refused` event that points to it, and
 * doesn't count.
 */
export const sentInLastDaySql = (what: "mail_sent" | "notice_sent") =>
  `(select count(*)::int from credentialing.account_event line
    where what = '${what}' and at > now() - interval '1 day'
      and not exists (select from credentialing.account_event no where no.about = line.id and no.what = 'refused'))`;

/**
 * Wraps the email service with the daily limits. The event is written before the email is sent, because many at once
 * could otherwise pass the limit together. A failed email is marked as refused, so a day without an email service
 * doesn't use up the next day's limit.
 */
export const countingMail = (db: Db, secret: string, send: (email: Email) => Promise<void>) => async (email: Email, what: "mail_sent" | "notice_sent" = "mail_sent") => {
  if (isTrial({ email: email.to })) return;
  const line = await writeEvent(db, what, { mark: what === "mail_sent" ? emailMark(secret, email.to) : null });
  try {
    await send(email);
  } catch (error) {
    await writeEvent(db, "refused", { about: line });
    throw error;
  }
};

/** For emails with links. A failure is logged with its reason but without the address, and the person can ask again. */
export const linkMail = (db: Db, secret: string, send: (email: Email) => Promise<void>) => {
  const counted = countingMail(db, secret, send);
  return (email: Email) => counted(email).catch((error) => console.error("An email was not sent.", error));
};

/**
 * Deletes expired sessions and links, unconfirmed accounts and old trial accounts. Expired sessions and links already
 * stop working without this.
 */
export async function tidy(db: Db) {
  await db.query("delete from credentialing.account_session where expires_at < now() or last_seen_at < now() - make_interval(mins => $1::int)", [RULES.idleMinutes]);
  await db.query("delete from credentialing.one_time_code where expires_at < now()");
  await db.query("delete from credentialing.account where not email_confirmed and created_at < now() - make_interval(days => $1::int)", [LIMITS.unconfirmedDays]);
  await db.query("delete from credentialing.account where email like '%' || $1::text and created_at < now() - make_interval(hours => $2::int)", [TRIALS, RULES.sessionHours]);
}

const canGetMail = (email: string) => z.email().max(254).safeParse(email).success && !isTrial({ email });

/**
 * The password of a trial account, or null for any other account. It is derived from the site's secret, so only its
 * hash is stored. The capital letter in "Trial" keeps the input different from any input to `emailMark`, which uses the
 * same secret on lowercase text.
 */
export const trialPassword = (secret: string, { email }: { email: string }) => (isTrial({ email }) ? createHmac("sha256", secret).update(`Trial ${email}`).digest("base64url") : null);

/**
 * Opens a trial account for a visitor who only wants to look around. It has no email address and lasts as long as one
 * session. Otherwise it works like any account: it signs with a password and sees only its own workspace.
 */
export async function tryOut(desk: Desk): Promise<Result> {
  const { db, auth, secret, addressMark, headers } = desk;
  if (!(await roomForTrial(desk))) return refusal("The limit for guest visits today has been reached. Create an account or try again tomorrow.");
  await tidy(db);
  const email = `${randomUUID()}${TRIALS}`;
  const password = trialPassword(secret, { email })!;
  await auth.api.signUpEmail({ body: { name: "Looking around", email, password } });
  await db.query("update credentialing.account set email_confirmed = true where email = $1", [email]);
  const { user } = await auth.api.signInEmail({ body: { email, password }, headers });
  await writeEvent(db, "signed_in", { account: user.id, mark: emailMark(secret, email), address: addressMark });
  return done();
}

/**
 * Takes one of the day's trial accounts. The lock lets in one visitor at a time, so the limit is exact. Only visitors
 * who get in are recorded, because one computer sending 400 requests at once could otherwise use up the day for
 * everyone.
 */
async function roomForTrial({ db, addressMark }: Desk): Promise<boolean> {
  const full = async (inside: Db) => {
    const [n] = await inside.query<{ here: number; all: number }>(
      `select count(*) filter (where address_mark = $1)::int as here, count(*)::int as "all" from credentialing.account_event where what = 'trial_opened' and at > now() - interval '1 day'`,
      [addressMark],
    );
    return n.here >= LIMITS.trialsPerAddress || n.all >= LIMITS.trialsADay;
  };
  // Check without the lock first, so visitors who will be refused don't wait for it.
  if (await full(db)) return false;
  return db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(hashtext('trial_opened'))");
    if (await full(tx)) return false;
    await writeEvent(tx, "trial_opened", { address: addressMark });
    return true;
  });
}

/**
 * The problem with a new password, or null. It is compared with leaked passwords, and only the first five characters of
 * its hash leave this server. If that service is down, no password can be set. This is rare, and safer than accepting
 * an unchecked password.
 */
async function problemWith(password: string): Promise<string | null> {
  if ([...password].length < RULES.passwordMin) return `That password is too short. Use at least ${RULES.passwordMin} characters.`;
  if (password.length > RULES.passwordMax) return `That password is too long. Use at most ${RULES.passwordMax} characters.`;
  const late = new Promise<never>((_, fail) => setTimeout(fail, LIMITS.leakCheckSeconds * 1000, new Error("too slow")).unref());
  try {
    return (await Promise.race([isPasswordCompromised(password), late])) ? "This password has appeared in a known data breach. Choose another one." : null;
  } catch (error) {
    console.error("Could not look up a password among leaked ones.", error);
    return "We check new passwords against known data breaches, and that service is not responding. Try again in a few minutes.";
  }
}

/**
 * Gives the same response whether or not the email has an account. If it has one, the owner gets an email about the
 * attempt. An unconfirmed account is replaced, so a stranger who used the address first can't block its owner.
 */
export async function signUp(desk: Desk, input: { name: string; email: string; password: string }): Promise<Result> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return refusal("Enter your name.");
  if (name.length > 200) return refusal("That name is too long. Use at most 200 characters.");
  if (hasSsn(name)) return refusal("This looks like a Social Security number. Enter your name only.");
  if (!canGetMail(email)) return refusal("That does not look like an email address.");
  const problem = await problemWith(input.password);
  if (problem) return refusal(problem);
  const mail = await countMail(desk, "sign_up_asked", emailMark(desk.secret, email));
  if (typeof mail === "object") return mail;
  const answer = done(`We sent a link to ${email}. It works for ${RULES.linkMinutes} minutes.`);
  if (mail === "send") desk.later(startAccount(desk, { name, email, password: input.password }));
  return answer;
}

async function startAccount({ db, auth }: Desk, body: { name: string; email: string; password: string }) {
  await tidy(db);
  await db.query("delete from credentialing.account where email = $1 and not email_confirmed", [body.email]);
  try {
    await auth.api.signUpEmail({ body });
  } catch (error) {
    rethrowUnlessRefusal(error);
    // If the account exists now, another sign-up for the same email finished first. Anything else is a real failure.
    if ((await db.query("select id from credentialing.account where email = $1", [body.email])).length === 0) throw error;
  }
}

/** Tries a password. If the password was changed after the attempt began, the new session is deleted. */
async function enter(desk: Desk, email: string, password: string, mark: string, tried: string): Promise<{ id: string } | "unconfirmed" | "wrong"> {
  let entered;
  try {
    entered = await desk.auth.api.signInEmail({ body: { email, password }, headers: desk.headers });
  } catch (error) {
    return rethrowUnlessRefusal(error) === "EMAIL_NOT_VERIFIED" ? "unconfirmed" : "wrong";
  }
  const changed = await desk.db.query("select id from credentialing.account_event where email_mark = $1 and what = 'password_changed' and id > $2::bigint", [mark, tried]);
  if (changed.length === 0) return { id: entered.user.id };
  await desk.db.query("delete from credentialing.account_session where token = $1", [entered.token]);
  return "wrong";
}

export async function signIn(desk: Desk, input: { email: string; password: string }): Promise<Result> {
  const email = input.email.trim().toLowerCase();
  const mark = emailMark(desk.secret, email);
  const { tried, stop } = await countTry(desk, mark);
  if (stop) return stop;
  const entered = await enter(desk, email, input.password, mark, tried);
  if (typeof entered === "object") {
    await writeEvent(desk.db, "signed_in", { account: entered.id, mark, address: desk.addressMark, about: tried });
    desk.later(tidy(desk.db));
    return done();
  }
  if (entered === "unconfirmed") desk.later(sendNewLink(desk, email, mark, tried));
  return WRONG;
}

async function sendNewLink(desk: Desk, email: string, mark: string, tried: string) {
  if ((await countMail(desk, "link_asked", mark, tried)) === "send") await desk.auth.api.sendVerificationEmail({ body: { email } });
}

/** The email address a link was made for. Null if the link has expired or wasn't made by this site. */
async function emailIn(secret: string, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

/**
 * Confirms an account. The link proves access to the inbox, and the password proves that this is the person who signed
 * up. Without the password, a stranger could sign up with someone else's email and use the account once its owner
 * clicked the link.
 */
export async function confirm(desk: Desk, input: { token: string; password: string }): Promise<Result> {
  const email = await emailIn(desk.secret, input.token);
  if (!email) return OLD_LINK;
  const mark = emailMark(desk.secret, email);
  const { tried, stop } = await countTry(desk, mark);
  if (stop) return stop;
  let entered = await enter(desk, email, input.password, mark, tried);
  if (entered === "unconfirmed") {
    try {
      await desk.auth.api.verifyEmail({ query: { token: input.token } });
    } catch (error) {
      rethrowUnlessRefusal(error);
      return OLD_LINK;
    }
    entered = await enter(desk, email, input.password, mark, tried);
    if (typeof entered === "object") await writeEvent(desk.db, "confirmed", { account: entered.id, mark, address: desk.addressMark, about: tried });
  }
  if (typeof entered !== "object") return NOT_YOURS;
  await writeEvent(desk.db, "signed_in", { account: entered.id, mark, address: desk.addressMark, about: tried });
  return done();
}

/** Gives the same response whether or not the account exists. */
export async function askReset(desk: Desk, input: string): Promise<Result> {
  const email = input.trim().toLowerCase();
  if (!canGetMail(email)) return refusal("That does not look like an email address.");
  const mail = await countMail(desk, "reset_asked", emailMark(desk.secret, email));
  if (typeof mail === "object") return mail;
  if (mail === "send") desk.later(desk.auth.api.requestPasswordReset({ body: { email } }));
  return done(`If ${email} has an account, we sent it a link. It may take a minute to arrive and works for ${RULES.linkMinutes} minutes.`);
}

/** Sets a new password and signs out every session. The library then calls `passwordChanged` with the account. */
export async function reset(desk: Desk, input: { token: string; password: string }): Promise<Result> {
  const problem = await problemWith(input.password);
  if (problem) return refusal(problem);
  try {
    await desk.auth.api.resetPassword({ body: { token: input.token, newPassword: input.password } });
    return done("Your password is changed, and you are signed out everywhere. Sign in with the new one.");
  } catch (error) {
    rethrowUnlessRefusal(error);
    return OLD_LINK;
  }
}

/**
 * Runs after a password change. The event is written first, because a sign-in in progress looks for it. Then every
 * session and link from before the change is deleted. The owner always gets an email about the change (NIST SP
 * 800-63B-4, section 4.2). A database trigger queues it together with the new password.
 */
export async function passwordChanged(db: Db, secret: string, { id, email }: { id: string; email: string }): Promise<void> {
  await writeEvent(db, "password_changed", { account: id, mark: emailMark(secret, email) });
  await db.query("delete from credentialing.account_session where account_id = $1", [id]);
  await db.query("delete from credentialing.one_time_code where value = $1", [id]);
}

/**
 * The signed-in account. The library ends a session after a day. This ends it earlier when it was idle too long, and
 * deletes it in the database, so a copied cookie stops working too.
 */
export async function findAccount(desk: Desk): Promise<Account | null> {
  const found = await desk.auth.api.getSession({ headers: desk.headers, query: { disableRefresh: true } });
  if (!found) return null;
  const { id } = found.session;
  const [active] = await desk.db.query(
    "update credentialing.account_session set last_seen_at = now() where id = $1 and last_seen_at > now() - make_interval(mins => $2::int) returning id",
    [id, RULES.idleMinutes],
  );
  if (!active) {
    const gone = await desk.db.query("delete from credentialing.account_session where id = $1 returning id", [id]);
    if (gone.length > 0) await writeEvent(desk.db, "timed_out", { account: found.user.id, mark: emailMark(desk.secret, found.user.email) });
    return null;
  }
  return { id: found.user.id, name: found.user.name, email: found.user.email, signedInAt: found.session.createdAt, sessionId: id };
}

/**
 * Inside a transaction, this also locks the account and its session. A sign-out, a new password or an account deletion
 * then waits until the transaction ends.
 */
export const stillSignedIn = async (tx: Db, { sessionId }: Account) =>
  (await tx.query("select 1 from credentialing.account a join credentialing.account_session s on s.account_id = a.id where s.id = $1 for key share", [sessionId])).length > 0;

/**
 * Recent events on this account, newest first, without events from an earlier account with the same email. Events that
 * a stranger can cause have their own limit, so wrong passwords can't push a sign-in off the list.
 */
export async function recentActivity(desk: Desk, account: Account): Promise<{ id: number; at: Date; what: Activity }[]> {
  return desk.db.query(
    `select id::int as id, at, case what when 'sign_in_tried' then 'wrong_password' else what end as what from (
       select id, at, what, row_number() over (partition by what in ('sign_in_tried', 'refused', 'sign_up_asked', 'reset_asked') order by id desc) as place
       from credentialing.account_event line
       where email_mark = $1 and what not in ('mail_sent', 'deleted')
         and id > (select coalesce(max(id), 0) from credentialing.account_event where email_mark = $1 and what = 'deleted')
         and (what <> 'sign_in_tried' or not exists (select from credentialing.account_event came where came.about = line.id))
     ) shown
     where place <= 6 order by shown.id desc`,
    [emailMark(desk.secret, account.email)],
  );
}

/**
 * Asks a signed-in person for their password again, in case the computer was left open. Wrong passwords count toward
 * the usual limits. For a trial account the password is filled in, so its attempts don't count toward the IP address,
 * which a whole class may share.
 */
export async function checkPassword(desk: Desk, account: Account, password: string): Promise<{ tried: string; stop: Refusal | null }> {
  const counted = await countTry(isTrial(account) ? { ...desk, addressMark: null } : desk, emailMark(desk.secret, account.email));
  if (counted.stop) return counted;
  try {
    await desk.auth.api.verifyPassword({ body: { password }, headers: desk.headers });
    return counted;
  } catch (error) {
    rethrowUnlessRefusal(error);
    return { ...counted, stop: refusal("That is not your password.") };
  }
}

/** Asks for the password before signing, so nobody else can sign for this person. Returns null if it is correct. */
export async function passwordToSign(desk: Desk, account: Account, password: string): Promise<Refusal | null> {
  const [{ signed }] = await desk.db.query<{ signed: number }>(
    "select count(*)::int as signed from credentialing.account_event where account_id = $1 and what = 'password_confirmed' and at > now() - interval '1 day'",
    [account.id],
  );
  if (signed >= LIMITS.signaturesADay) return { ok: false, error: `You have reached the limit of ${LIMITS.signaturesADay} signing attempts for today. Try again tomorrow.` };
  const { tried, stop } = await checkPassword(desk, account, password);
  if (stop) return stop;
  await writeEvent(desk.db, "password_confirmed", { account: account.id, mark: emailMark(desk.secret, account.email), address: desk.addressMark, about: tried });
  return null;
}

/**
 * Deletes the account. The log stays and names nobody. The deletion and its event are one transaction, because without
 * the event a later account with the same email would see this account's history. The sign-out runs first and
 * separately, because the library uses its own connection. If the rest fails, the person is signed out but still has
 * the account.
 */
export async function deleteAccount(desk: Desk, password: string): Promise<Result> {
  const account = await findAccount(desk);
  if (!account) return refusal("You were signed out. Sign in and try again.");
  const mark = emailMark(desk.secret, account.email);
  const { tried, stop } = await checkPassword(desk, account, password);
  if (stop) return stop;
  await desk.auth.api.signOut({ headers: desk.headers });
  await desk.db.transaction(async (tx) => {
    await tx.query("delete from credentialing.one_time_code where value = $1", [account.id]);
    await tx.query("delete from credentialing.account where id = $1", [account.id]);
    await writeEvent(tx, "deleted", { account: account.id, mark, address: desk.addressMark, about: tried });
  });
  return done();
}

export async function signOut(desk: Desk): Promise<void> {
  const account = await findAccount(desk);
  await desk.auth.api.signOut({ headers: desk.headers });
  if (account) await writeEvent(desk.db, "signed_out", { account: account.id, mark: emailMark(desk.secret, account.email), address: desk.addressMark });
}
