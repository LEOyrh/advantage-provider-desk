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
 * What an account may do, around the sign-in library: how many guesses someone gets, when they are signed out, and a
 * line in the log for each. Nothing here tells a stranger whether an email has an account.
 */

export const LIMITS = {
  /** Wrong guesses at one account, and tries from one address, in any 15 minutes. An office shares an address. */
  triesPerAccount: 10,
  triesPerAddress: 50,
  windowMinutes: 15,
  /** NIST SP 800-63B-4 stops at 100 wrong in a row. After that only a new password helps. */
  wrongInARow: 100,
  /** Right passwords, entered to sign something. Each one is a line that nobody can delete. */
  signaturesADay: 20,
  /** Emails of one kind: to one person in an hour, and asked for from one address in a day. */
  mailPerPerson: 3,
  mailPerAddress: 10,
  /**
   * The email service stops at 100 a day. Links and new passwords have 75 of them, and sign-ups stop earlier, so people
   * who have an account can still get in. Notices have their own 15. With one count for both, a single visitor could
   * make enough news to keep everybody else from a new password.
   */
  mailADay: 75,
  signUpMailADay: 60,
  noticeMailADay: 15,
  leakCheckSeconds: 5,
  /** Someone who never confirms their email is forgotten after this. */
  unconfirmedDays: 7,
  /** Accounts for looking around, opened in a day: from one address, and by everyone. */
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
  /** Tells one address from another for a day. Never the address. */
  addressMark: string | null;
  /** The visitor's cookies, for finding their session. */
  headers: Headers;
  /** Finishes work after the page has been answered. How long an answer takes then says nothing about who has an account. */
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
/** What the account page can show. A try that nothing came of was a wrong password. */
export type Activity = Exclude<Event, "sign_in_tried" | "mail_sent" | "notice_sent" | "trial_opened" | "deleted"> | "wrong_password";

export const emailMark = (secret: string, email: string) => createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex");

/** `about` is the try or the request that this came of. Returns the number of the new line. */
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
/** One answer for a wrong password and for an unconfirmed email. The second alone would say the email was free. */
const WRONG = refusal("We could not sign you in. The email and password do not match, or the email is not confirmed yet. Check your inbox for a confirmation link.");
const NOT_YOURS = refusal("This is not the password you chose when you signed up. Try again, or sign up again.");
const OLD_LINK = refusal("This link is too old or was already used.");

/** The code the library gives for a refusal, or a rethrow when it was not a refusal at all. */
function rethrowUnlessRefusal(error: unknown): string {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  if (typeof code !== "string") throw error;
  return code;
}

/**
 * Counts one try. It is written down before it is counted, so a hundred at once are all counted. A refused one stops
 * counting: nobody looked at its password, and otherwise anyone could lock an account for good in a second. Someone who
 * is already over the limit is refused without a line, so nobody can fill the database by knocking.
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
  /** In the last 15 minutes, without the refused ones and with them. */
  account: number;
  accountLines: number;
  address: number;
  addressLines: number;
  /** Since someone last got in or changed the password. */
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
 * Counts one request for an email, the same way. "enough" means this person got several in the last hour. The links in
 * them still work, so the answer stays the same and nothing more goes out: nobody can fill an inbox, and nobody can keep
 * its owner from getting a link either. Each kind has its own count. With one count for all, the number of sign-ups left
 * would tell whether a new link was sent, and that would tell whether the email was free.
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
  /** To this person in the last hour, or since they changed their password. Without the refused ones and with them. */
  person: number;
  personLines: number;
  /** Asked for from this address in a day. */
  address: number;
  addressLines: number;
  /** Everything that went out in a day. */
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

/** Emails of one kind in the last day. One that failed has a refusal that names it, and does not count. */
export const sentInLastDaySql = (what: "mail_sent" | "notice_sent") =>
  `(select count(*)::int from credentialing.account_event line
    where what = '${what}' and at > now() - interval '1 day'
      and not exists (select from credentialing.account_event no where no.about = line.id and no.what = 'refused'))`;

/**
 * Wraps the email service for the daily limits. The line is written before the email goes out, or many at the same moment
 * would pass a limit together. One that fails is taken back, or a day without an email service would use up the next one.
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

/** For links. A failure is written down here, with its reason and without the address. The person can ask again. */
export const linkMail = (db: Db, secret: string, send: (email: Email) => Promise<void>) => {
  const counted = countingMail(db, secret, send);
  return (email: Email) => counted(email).catch((error) => console.error("An email was not sent.", error));
};

/** Removes what is no longer of use. Sessions and links stop working by themselves. This takes the rows away too. */
export async function tidy(db: Db) {
  await db.query("delete from credentialing.account_session where expires_at < now() or last_seen_at < now() - make_interval(mins => $1::int)", [RULES.idleMinutes]);
  await db.query("delete from credentialing.one_time_code where expires_at < now()");
  await db.query("delete from credentialing.account where not email_confirmed and created_at < now() - make_interval(days => $1::int)", [LIMITS.unconfirmedDays]);
  await db.query("delete from credentialing.account where email like '%' || $1::text and created_at < now() - make_interval(hours => $2::int)", [TRIALS, RULES.sessionHours]);
}

const canGetMail = (email: string) => z.email().max(254).safeParse(email).success && !isTrial({ email });

/**
 * Worked out from the site's secret each time, so only its hash is stored. Null for the account of a person. The capital
 * letter keeps it apart from emailMark, which uses the same secret on whatever someone types, in small letters.
 */
export const trialPassword = (secret: string, { email }: { email: string }) => (isTrial({ email }) ? createHmac("sha256", secret).update(`Trial ${email}`).digest("base64url") : null);

/**
 * An account for someone who only wants to look around. It has no email, and lasts as long as one session.
 * Otherwise it is like any account: it signs with a password, and sees its own desk and no other.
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
 * Takes one of the day's places. One visitor at a time, so that a crowd gets exactly what is left. Only someone who gets
 * in is written down: otherwise one computer that presses 400 times at once would use up the day for everyone.
 */
async function roomForTrial({ db, addressMark }: Desk): Promise<boolean> {
  const full = async (inside: Db) => {
    const [n] = await inside.query<{ here: number; all: number }>(
      `select count(*) filter (where address_mark = $1)::int as here, count(*)::int as "all" from credentialing.account_event where what = 'trial_opened' and at > now() - interval '1 day'`,
      [addressMark],
    );
    return n.here >= LIMITS.trialsPerAddress || n.all >= LIMITS.trialsADay;
  };
  // Asked first without the lock, so that nobody waits in line for a no.
  if (await full(db)) return false;
  return db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(hashtext('trial_opened'))");
    if (await full(tx)) return false;
    await writeEvent(tx, "trial_opened", { address: addressMark });
    return true;
  });
}

/**
 * What is wrong with a new password, if anything. It is looked up among leaked ones, and only the first five characters
 * of its hash leave this server. When the lookup is down nobody can set a password, which is rare and better than a guess.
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
 * The same answer whether or not the email already has an account. If it has one, its owner gets an email saying so. An
 * account nobody confirmed gives way to a new one, so a stranger who used your email first is not in your way.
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
    // Two sign-ups at once, and the other one won. Anything else is a real failure.
    if ((await db.query("select id from credentialing.account where email = $1", [body.email])).length === 0) throw error;
  }
}

/** Tries a password. A sign-in that began before the password changed does not survive it. */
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

/** Whose link this is. Null when it is too old, or when this site did not make it. */
async function emailIn(secret: string, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

/**
 * The link proves someone reads that inbox. The password proves they are the one who signed up. Both are needed:
 * otherwise a stranger could sign up with your email, wait for you to click, and be inside an account with your name.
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

/** The same answer whether or not there is such an account. */
export async function askReset(desk: Desk, input: string): Promise<Result> {
  const email = input.trim().toLowerCase();
  if (!canGetMail(email)) return refusal("That does not look like an email address.");
  const mail = await countMail(desk, "reset_asked", emailMark(desk.secret, email));
  if (typeof mail === "object") return mail;
  if (mail === "send") desk.later(desk.auth.api.requestPasswordReset({ body: { email } }));
  return done(`If ${email} has an account, we sent it a link. It may take a minute to arrive and works for ${RULES.linkMinutes} minutes.`);
}

/** Signs out everywhere else too. The library calls back with whose password it was, and that goes to passwordChanged. */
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
 * After a new password. The line in the log comes first, because a sign-in that is under way looks for it. Then
 * everything the old password or an older link could still open is closed. The owner always gets an email about it
 * (NIST SP 800-63B-4, section 4.2). The database writes that one itself, together with the new password.
 */
export async function passwordChanged(db: Db, secret: string, { id, email }: { id: string; email: string }): Promise<void> {
  await writeEvent(db, "password_changed", { account: id, mark: emailMark(secret, email) });
  await db.query("delete from credentialing.account_session where account_id = $1", [id]);
  await db.query("delete from credentialing.one_time_code where value = $1", [id]);
}

/**
 * Who is signed in. The library ends a session after a day. This ends it sooner when nobody has used it for a while,
 * and it does so in the database, so a copied cookie stops working too.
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

/** Asked inside a change, this also keeps a sign-out, a new password or a deleted account waiting until the change is done. */
export const stillSignedIn = async (tx: Db, { sessionId }: Account) =>
  (await tx.query("select 1 from credentialing.account a join credentialing.account_session s on s.account_id = a.id where s.id = $1 for key share", [sessionId])).length > 0;

/**
 * What happened on this account, newest first, and nothing from an earlier account with the same email. What a stranger
 * can cause has a share of its own, so nobody can push a sign-in off the list by guessing.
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
 * The password of someone who is signed in, once more, so a computer left open is not enough. Guesses count as anywhere
 * else. Someone who only looks around has it filled in, so theirs do not count for the address: a class shares one.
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

/** Whoever signs types the password again, so that nobody else can sign for them. Null when it was the right one. */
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
 * The log stays, and names nobody. The account and its line in the log are one transaction: without that line, whoever
 * signs up with the same email later would see what happened on this account. Signing out comes first and on its own,
 * because the library has its own connection. If the rest fails, they are signed out and still have their account.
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
