// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fingerprintOf } from "@/domain/hash";
import { RULES, type Links } from "./auth";

/**
 * Every email the site sends. An email says what to do but contains no details from a file, because it can be forwarded
 * and can't be taken back.
 */

export interface Email {
  to: string;
  subject: string;
  text: string;
  /** The email service drops a second email with the same key. It remembers a key for a day. */
  key?: string;
}

/**
 * Trial accounts use this domain, which can never receive email (RFC 6761). Sign-up refuses it, and only `tryOut`
 * creates such accounts.
 */
export const TRIALS = "@trial.invalid";
export const isTrial = ({ email }: { email: string }) => email.endsWith(TRIALS);

const FROM = "Advantage Provider Desk <no-reply@leoyrh.com>";
const within = `The link works for ${RULES.linkMinutes} minutes.`;
const PROTOTYPE = "This is a prototype, so please do not enter private information.";

const BUTTONS: Record<string, string> = { confirm: "Confirm your email", reset: "Choose a new password", "sign-in": "Sign in", forgot: "Reset your password" };
const escaped = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The HTML version, with a button in place of each long link. The plain text is sent too, for inboxes that show only
 * text.
 */
export function withButtons(text: string): string {
  const parts = text.split("\n\n").map((part) => {
    const lines = part.split("\n");
    const page = /^https?:\/\/[^/]+\/([\w-]+)/.exec(lines.at(-1)!)?.[1];
    const words = `<p style="margin:0 0 16px">${(page ? lines.slice(0, -1) : lines).map(escaped).join("<br>")}</p>`;
    if (!page) return words;
    return `${words}<p style="margin:0 0 24px"><a href="${escaped(lines.at(-1)!)}" style="display:inline-block;padding:12px 20px;background:#17233a;color:#ffffff;border-radius:4px;font-weight:bold;text-decoration:none">${BUTTONS[page]}</a></p>`;
  });
  return `<div style="max-width:560px;font:16px/1.5 Arial,sans-serif;color:#17233a">${parts.join("")}</div>`;
}

export async function sendWithResend(secret: string, { to, subject, text, key }: Email): Promise<void> {
  const email = { from: FROM, to: [to], subject, text, html: withButtons(text) };
  // The service refuses a known key with different content. A new version of the site may change the wording, so the
  // key includes a hash of the content.
  const once = key && `${key}-${fingerprintOf(email)}`;
  const answer = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...(once && { "idempotency-key": once }) },
    body: JSON.stringify(email),
    signal: AbortSignal.timeout(10_000),
  });
  // The status goes to the system log, but the email address doesn't.
  if (!answer.ok) throw new Error(`The email service answered ${answer.status}`);
}

export type Says = "news" | "asks" | "password";

/** The text depends only on the kind and the site address, so a retry sends exactly the same email. */
export function letter(site: string, says: Says): { subject: string; text: string } {
  if (says === "password")
    return {
      subject: "Your password was changed",
      text: `The password for this address on Advantage Provider Desk was changed.\n\nIf it was you, you do not need to do anything.\n\nIf it was not you, someone may be able to read your email. Change your email password first, and then reset the password for this account:\n${site}/forgot`,
    };
  const [subject, first] = says === "asks" ? ["We need something from you", "We need something from you for your application."] : ["There is an update on your application", "There is an update on your application."];
  return { subject, text: `${first}\n\nSign in to see it:\n${site}/sign-in\n\nWe do not include details in emails, because emails can be forwarded.\n\n${PROTOTYPE}` };
}

export function linksIn(site: string, send: (email: Email) => Promise<void>): Links {
  // The token goes after a #, because browsers don't send that part to the server. After a ? it would appear in the
  // host's request log.
  const link = (page: string, token: string) => `${site}/${page}#${encodeURIComponent(token)}`;
  return {
    confirm: ({ email }, token) =>
      send({
        to: email,
        subject: "Confirm your email",
        text: `Someone signed up for Advantage Provider Desk with this address.\n\nIf it was you, confirm it here and enter your password:\n${link("confirm", token)}\n\n${within} If it was not you, ignore this email and nothing will happen.\n\n${PROTOTYPE}`,
      }),
    alreadyHere: ({ email }) =>
      send({
        to: email,
        subject: "You already have an account",
        text: `Someone tried to sign up for Advantage Provider Desk with this address, which already has an account.\n\nIf it was you, sign in here:\n${site}/sign-in\n\nForgot your password? Reset it here:\n${site}/forgot\n\nIf it was not you, you do not need to do anything.`,
      }),
    reset: ({ email }, token) =>
      send({
        to: email,
        subject: "Reset your password",
        text: `Someone asked to reset the password for this address on Advantage Provider Desk.\n\nIf it was you, choose a new password here:\n${link("reset", token)}\n\n${within} It signs you out everywhere else. If it was not you, ignore this email and your password stays the same.`,
      }),
  };
}
