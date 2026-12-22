// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { getDb, type Db } from "@/db/client";
import { countingMail, findAccount, passwordChanged, type Desk } from "./accounts";
import { createAuth, type Auth } from "./auth";
import { linksIn, sendWithResend, type Email } from "./email";
import { deliver } from "./notices";
import { visitorMark } from "./visitor";

/** Puts the account rules together with this site: its database, its address, its cookies and its email service. */

const HOSTED = Boolean(process.env.VERCEL);
export const siteAddress = HOSTED ? "https://advantage-provider-desk.leoyrh.com" : (process.env.SITE_URL || "http://localhost:3000");
const SECRET = process.env.AUTH_SECRET || (HOSTED ? null : "only-on-this-computer-0123456789-0123456789");
const MAIL_KEY = process.env.RESEND_API_KEY;

/** Without a secret or a way to send the confirmation, nobody could finish signing up. The pages say so instead. */
export const accountsOpen = () => SECRET !== null && (Boolean(MAIL_KEY) || !HOSTED);

async function sendNow(email: Email) {
  if (MAIL_KEY) return sendWithResend(MAIL_KEY, email);
  if (HOSTED) throw new Error("RESEND_API_KEY is not set");
  console.log(`\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n`);
}

/** For links. A failure is written down here, with its reason and without the address. The person can ask again. */
const send = (email: Email) => sendNow(email).catch((error) => console.error("An email was not sent.", error));

/** Sends what is waiting in the outbox. A failure stays there, and is tried again. */
export async function deliverMail() {
  if (SECRET === null) return { sent: 0, failed: 0 };
  const db = await getDb();
  return deliver(db, siteAddress, countingMail(db, SECRET, sendNow));
}

const shared = globalThis as unknown as { deskAuth?: { db: Db; auth: Auth } };

function authFor(db: Db, secret: string): Auth {
  if (shared.deskAuth?.db !== db) {
    const auth = createAuth(db, linksIn(siteAddress, countingMail(db, secret, send)), {
      secret,
      baseURL: siteAddress,
      onPasswordChanged: (account) => passwordChanged(db, secret, account),
      plugins: [nextCookies()],
    });
    shared.deskAuth = { db, auth };
  }
  return shared.deskAuth.auth;
}

/** The page has been answered by then, so all that is left to do about a failure is to write it down. */
const later = (work: Promise<unknown>) => after(work.catch((error) => console.error("Could not finish something for an account.", error)));

/** After any change: it may have written an email, and it is a good moment to try an older one again. */
export const deliverSoon = () => after(() => deliverMail().catch((error) => console.error("Could not look into the outbox.", error)));

export async function getDesk(): Promise<Desk> {
  if (SECRET === null) throw new Error("AUTH_SECRET is not set");
  const db = await getDb();
  return { db, auth: authFor(db, SECRET), secret: SECRET, addressMark: await visitorMark(), headers: await headers(), later };
}

/** Asked once for each page, however many parts of the page want to know. */
export const currentAccount = cache(async () => (accountsOpen() ? findAccount(await getDesk()) : null));
