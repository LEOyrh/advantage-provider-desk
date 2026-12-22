// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createHmac } from "node:crypto";
import { isPasswordCompromised } from "better-auth/plugins";
import { decodeJwt } from "jose";
import { z } from "zod";
import type { Db } from "@/db/client";
import { RULES, type Auth } from "./auth";
import type { Result } from "./commands";

/**
 * What an account may do, around the sign-in library: how many guesses someone gets, when they are signed out, and a
 * line in the log for each. Nothing here says whether an email has an account, because that alone tells a stranger
 * something.
 */

export const LIMITS = {
  /** Guesses at one account before it has to rest. */
  triesPerAccount: 10,
  /** An office shares an address, so it gets more. */
  triesPerAddress: 50,
  restMinutes: 15,
  /** NIST SP 800-63B-4 stops at 100 wrong in a row. After that only a new password helps. */
  wrongInARow: 100,
  /** Emails asked for by one address, or sent to one person, in an hour. */
  mailPerAddress: 10,
  mailPerPerson: 4,
  /** The email service stops at 100 a day. This leaves some for people who are already signed up. */
  mailPerDay: 90,
  leakCheckSeconds: 5,
} as const;

export interface Account {
  id: string;
  name: string;
  email: string;
  signedInAt: Date;
}

export interface Desk {
  db: Db;
  auth: Auth;
  secret: string;
  /** Tells one address from another for a day. Never the address. */
  addressMark: string | null;
  /** The visitor's cookies, for finding their session. */
  headers: Headers;
}

type Mail = "sign_up_asked" | "link_asked" | "reset_asked";
type Event = Mail | "mail_refused" | "confirmed" | "sign_in_tried" | "try_refused" | "signed_in" | "signed_out" | "timed_out" | "password_changed" | "deleted";

export const emailMark = (secret: string, email: string) => createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex");

export const writeEvent = (db: Db, what: Event, { accountId = null, email = null, address = null }: { accountId?: string | null; email?: string | null; address?: string | null }) =>
  db.query("insert into credentialing.account_event (what, account_id, email_mark, address_mark) values ($1, $2, $3, $4)", [what, accountId, email, address]);

const refusal = (error: string): Result => ({ ok: false, error });
const done = (message = ""): Result => ({ ok: true, message });
const REST = refusal(`Too many tries. Wait ${LIMITS.restMinutes} minutes, or reset your password.`);
const BUSY = refusal("We cannot send more emails right now. Try again in an hour.");
const WRONG = refusal("That email and password do not match.");
const OLD_LINK = refusal("This link is too old or was already used. Ask for a new one.");

/** The code the library gives for a refusal, or a rethrow when it was not a refusal at all. */
function codeOf(error: unknown): string {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  if (typeof code !== "string") throw error;
  return code;
}

/**
 * The try is written down before it is counted, so a hundred at once are all counted. A refused one is taken off again:
 * its password was never looked at, and otherwise anyone could lock an account for good in a second.
 */
async function mayTry(desk: Desk, mark: string): Promise<boolean> {
  await writeEvent(desk.db, "sign_in_tried", { email: mark, address: desk.addressMark });
  const [n] = await desk.db.query<{ account: number; address: number; wrong: number }>(
    `with last as (select coalesce(max(id), 0) as entered from credentialing.account_event where email_mark = $1 and what in ('signed_in', 'password_changed')),
     try as (
       select id, at, email_mark, address_mark, case what when 'try_refused' then -1 else 1 end as n
       from credentialing.account_event where what in ('sign_in_tried', 'try_refused') and (email_mark = $1 or address_mark = $2)
     )
     select coalesce(sum(n) filter (where email_mark = $1 and id > entered and at > now() - make_interval(mins => $3::int)), 0)::int as account,
            coalesce(sum(n) filter (where address_mark = $2 and at > now() - make_interval(mins => $3::int)), 0)::int as address,
            coalesce(sum(n) filter (where email_mark = $1 and id > entered), 0)::int as wrong
     from try, last`,
    [mark, desk.addressMark, LIMITS.restMinutes],
  );
  if (n.account <= LIMITS.triesPerAccount && n.address <= LIMITS.triesPerAddress && n.wrong <= LIMITS.wrongInARow) return true;
  await writeEvent(desk.db, "try_refused", { email: mark, address: desk.addressMark });
  return false;
}

/** Anything that sends an email goes through here, so nobody can use the site to fill someone's inbox. Counted like tries. */
async function mayMail(desk: Desk, what: Mail, mark: string): Promise<boolean> {
  await writeEvent(desk.db, what, { email: mark, address: desk.addressMark });
  const [n] = await desk.db.query<{ person: number; address: number; everyone: number }>(
    `with mail as (
       select at, email_mark, address_mark, case what when 'mail_refused' then -1 else 1 end as n
       from credentialing.account_event where what in ('sign_up_asked', 'link_asked', 'reset_asked', 'mail_refused') and at > now() - interval '1 day'
     )
     select coalesce(sum(n) filter (where email_mark = $1 and at > now() - interval '1 hour'), 0)::int as person,
            coalesce(sum(n) filter (where address_mark = $2 and at > now() - interval '1 hour'), 0)::int as address,
            coalesce(sum(n), 0)::int as everyone
     from mail`,
    [mark, desk.addressMark],
  );
  if (n.person <= LIMITS.mailPerPerson && n.address <= LIMITS.mailPerAddress && n.everyone <= LIMITS.mailPerDay) return true;
  await writeEvent(desk.db, "mail_refused", { email: mark, address: desk.addressMark });
  return false;
}

/**
 * What is wrong with a new password, if anything. It is looked up among leaked ones, and only the first five characters
 * of its hash leave this server. When the lookup is down nobody can set a password, which is rare and better than a guess.
 */
async function problemWith(password: string): Promise<string | null> {
  if (password.length < RULES.passwordMin) return `That password is too short. Use at least ${RULES.passwordMin} characters.`;
  if (password.length > RULES.passwordMax) return `That password is too long. Use at most ${RULES.passwordMax} characters.`;
  const late = new Promise<never>((_, fail) => setTimeout(fail, LIMITS.leakCheckSeconds * 1000, new Error("too slow")).unref());
  try {
    return (await Promise.race([isPasswordCompromised(password), late])) ? "This password has appeared in a data leak. Choose another one." : null;
  } catch (error) {
    console.error("Could not look up a password among leaked ones.", error);
    return "We check new passwords against known leaks, and that check is not answering. Try again in a few minutes.";
  }
}

/** The same answer whether or not the email already has an account. If it has one, its owner gets an email saying so. */
export async function signUp(desk: Desk, input: { name: string; email: string; password: string }): Promise<Result> {
  const name = input.name.trim();
  if (!name) return refusal("Enter your name.");
  if (!z.email().safeParse(input.email.trim()).success) return refusal("That does not look like an email address.");
  const problem = await problemWith(input.password);
  if (problem) return refusal(problem);
  if (!(await mayMail(desk, "sign_up_asked", emailMark(desk.secret, input.email)))) return BUSY;
  await desk.auth.api.signUpEmail({ body: { name, email: input.email.trim(), password: input.password } });
  return done(`Check your inbox at ${input.email.trim()}. The link in it works for ${RULES.linkMinutes} minutes.`);
}

export async function signIn(desk: Desk, input: { email: string; password: string }): Promise<Result> {
  const mark = emailMark(desk.secret, input.email);
  if (!(await mayTry(desk, mark))) return REST;
  try {
    const { user } = await desk.auth.api.signInEmail({ body: { email: input.email.trim(), password: input.password }, headers: desk.headers });
    await writeEvent(desk.db, "signed_in", { accountId: user.id, email: mark, address: desk.addressMark });
    return done();
  } catch (error) {
    if (codeOf(error) !== "EMAIL_NOT_VERIFIED") return WRONG;
  }
  // Only someone with the right password gets this far, so the answer tells a stranger nothing.
  if (!(await mayMail(desk, "link_asked", mark))) return refusal("Confirm your email first. The link is in the last message we sent you.");
  await desk.auth.api.sendVerificationEmail({ body: { email: input.email.trim() } });
  return refusal("Confirm your email first. We just sent you a new link.");
}

/** Whose link this is, for showing on the page. Not proof of anything: confirm() checks the signature. */
export function emailIn(token: string): string | null {
  try {
    const { email } = decodeJwt(token);
    return typeof email === "string" ? email : null;
  } catch {
    return null;
  }
}

/**
 * The link proves someone reads that inbox. The password proves they are the one who signed up. Both are needed:
 * otherwise a stranger could sign up with your email, wait for you to click, and be inside an account with your name.
 */
export async function confirm(desk: Desk, input: { token: string; password: string }): Promise<Result> {
  const email = emailIn(input.token);
  if (!email) return OLD_LINK;
  const mark = emailMark(desk.secret, email);
  if (!(await mayTry(desk, mark))) return REST;
  const enter = () => desk.auth.api.signInEmail({ body: { email, password: input.password }, headers: desk.headers });
  let entered: Awaited<ReturnType<typeof enter>> | null = null;
  try {
    entered = await enter();
  } catch (error) {
    if (codeOf(error) !== "EMAIL_NOT_VERIFIED") return WRONG;
  }
  if (!entered) {
    try {
      await desk.auth.api.verifyEmail({ query: { token: input.token } });
    } catch (error) {
      codeOf(error);
      return OLD_LINK;
    }
    entered = await enter();
    await writeEvent(desk.db, "confirmed", { accountId: entered.user.id, email: mark, address: desk.addressMark });
  }
  await writeEvent(desk.db, "signed_in", { accountId: entered.user.id, email: mark, address: desk.addressMark });
  return done();
}

/** The same answer whether or not there is such an account. */
export async function askReset(desk: Desk, email: string): Promise<Result> {
  if (!(await mayMail(desk, "reset_asked", emailMark(desk.secret, email)))) return BUSY;
  try {
    await desk.auth.api.requestPasswordReset({ body: { email: email.trim() } });
  } catch (error) {
    codeOf(error);
  }
  return done(`If ${email.trim()} has an account, a link is on its way. It works for ${RULES.linkMinutes} minutes.`);
}

/** Signs out everywhere else too. The library calls back with whose password it was, and auth.ts logs it. */
export async function reset(desk: Desk, input: { token: string; password: string }): Promise<Result> {
  const problem = await problemWith(input.password);
  if (problem) return refusal(problem);
  try {
    await desk.auth.api.resetPassword({ body: { token: input.token, newPassword: input.password } });
    return done("Your password is changed, and you are signed out everywhere. Sign in with the new one.");
  } catch (error) {
    codeOf(error);
    return OLD_LINK;
  }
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
    if (gone.length > 0) await writeEvent(desk.db, "timed_out", { accountId: found.user.id, email: emailMark(desk.secret, found.user.email) });
    return null;
  }
  return { id: found.user.id, name: found.user.name, email: found.user.email, signedInAt: found.session.createdAt };
}

/** What happened on this account, newest first. A try that was followed by a way in was the right password. */
export async function recentActivity(desk: Desk, account: Account): Promise<{ id: number; at: Date; what: string }[]> {
  return desk.db.query(
    `select id::int, at, case what when 'sign_in_tried' then 'wrong_password' else what end as what from (
       select id, at, what, lead(what) over (order by id) as next from credentialing.account_event where email_mark = $1
     ) event
     where what <> 'sign_in_tried' or next is null or next not in ('signed_in', 'confirmed', 'link_asked', 'try_refused', 'deleted')
     order by id desc limit 10`,
    [emailMark(desk.secret, account.email)],
  );
}

/** Asks for the password again, so a computer left open is not enough. The log stays, and names nobody. */
export async function deleteAccount(desk: Desk, password: string): Promise<Result> {
  const account = await findAccount(desk);
  if (!account) return refusal("You were signed out. Sign in and try again.");
  const mark = emailMark(desk.secret, account.email);
  if (!(await mayTry(desk, mark))) return REST;
  try {
    await desk.auth.api.verifyPassword({ body: { password }, headers: desk.headers });
  } catch (error) {
    codeOf(error);
    return refusal("That is not your password.");
  }
  await desk.auth.api.signOut({ headers: desk.headers });
  await desk.db.query("delete from credentialing.account where id = $1", [account.id]);
  await writeEvent(desk.db, "deleted", { accountId: account.id, email: mark, address: desk.addressMark });
  return done();
}

export async function signOut(desk: Desk): Promise<void> {
  const account = await findAccount(desk);
  await desk.auth.api.signOut({ headers: desk.headers });
  if (account) await writeEvent(desk.db, "signed_out", { accountId: account.id, email: emailMark(desk.secret, account.email), address: desk.addressMark });
}
