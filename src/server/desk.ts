// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { getDb, type Db } from "@/db/client";
import { countingMail, findAccount, linkMail, passwordChanged, type Desk } from "./accounts";
import { createAuth, type Auth } from "./auth";
import { linksIn, sendWithResend, type Email } from "./email";
import { deliver } from "./notices";
import { visitorMark } from "./visitor";

/** Connects the account rules to this site's database, address, cookies and email service. */

const HOSTED = Boolean(process.env.VERCEL);
export const siteAddress = HOSTED ? "https://advantage-provider-desk.leoyrh.com" : (process.env.SITE_URL || "http://localhost:3000");
const SECRET = process.env.AUTH_SECRET || (HOSTED ? null : "only-on-this-computer-0123456789-0123456789");
const MAIL_KEY = process.env.RESEND_API_KEY;

/** False without a secret or an email service, because nobody could finish signing up. The pages say so instead. */
export const accountsOpen = () => SECRET !== null && (Boolean(MAIL_KEY) || !HOSTED);

async function sendNow(email: Email) {
  if (MAIL_KEY) return sendWithResend(MAIL_KEY, email);
  if (HOSTED) throw new Error("RESEND_API_KEY is not set");
  console.log(`\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n`);
}

/** Sends the emails waiting in the outbox. A failed email stays there and is retried. */
export async function deliverMail() {
  if (SECRET === null) return { sent: 0, failed: 0 };
  const db = await getDb();
  return deliver(db, siteAddress, countingMail(db, SECRET, sendNow));
}

const shared = globalThis as unknown as { deskAuth?: { db: Db; auth: Auth } };

function authFor(db: Db, secret: string): Auth {
  if (shared.deskAuth?.db !== db) {
    const auth = createAuth(db, linksIn(siteAddress, linkMail(db, secret, sendNow)), {
      secret,
      baseURL: siteAddress,
      onPasswordChanged: (account) => passwordChanged(db, secret, account),
      plugins: [nextCookies()],
    });
    shared.deskAuth = { db, auth };
  }
  return shared.deskAuth.auth;
}

/** The response has already been sent, so a failure can only be logged. */
const later = (work: Promise<unknown>) => after(work.catch((error) => console.error("Could not finish something for an account.", error)));

/** Runs after any change, which may have queued an email. It also retries older ones. */
export const deliverSoon = () => after(() => deliverMail().catch((error) => console.error("Could not look into the outbox.", error)));

export async function getDesk(): Promise<Desk> {
  if (SECRET === null) throw new Error("AUTH_SECRET is not set");
  const db = await getDb();
  return { db, auth: authFor(db, SECRET), secret: SECRET, addressMark: await visitorMark(), headers: await headers(), later };
}

/** Cached for each request, so several parts of a page can call it. */
export const currentAccount = cache(async () => (accountsOpen() ? findAccount(await getDesk()) : null));
