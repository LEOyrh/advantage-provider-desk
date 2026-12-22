// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { RULES, type Links } from "./auth";

/**
 * Every email the site sends. They say what to do and nothing about anyone's file: email is easy to forward and hard
 * to take back.
 */

export interface Email {
  to: string;
  subject: string;
  text: string;
}

const FROM = "Advantage Provider Desk <no-reply@leoyrh.com>";
const within = `The link works for ${RULES.linkMinutes} minutes.`;
const PROTOTYPE = "This is a prototype. Please do not enter real license numbers or health information.";

export async function sendWithResend(key: string, { to, subject, text }: Email): Promise<void> {
  const answer = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  // The reason goes to the system log. The address does not.
  if (!answer.ok) throw new Error(`The email service answered ${answer.status}`);
}

export function linksIn(site: string, send: (email: Email) => Promise<void>): Links {
  // After a #, because a browser keeps that part to itself. After a ? it would end up in the host's request log.
  const link = (page: string, token: string) => `${site}/${page}#${encodeURIComponent(token)}`;
  return {
    confirm: ({ email }, token) =>
      send({
        to: email,
        subject: "Confirm your email",
        text: `Someone signed up for Advantage Provider Desk with this address.\n\nIf it was you, open this link and enter your password:\n${link("confirm", token)}\n\n${within} If it was not you, ignore this email and nothing will happen.\n\n${PROTOTYPE}`,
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
