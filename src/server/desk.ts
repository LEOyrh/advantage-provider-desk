// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { getDb, type Db } from "@/db/client";
import { emailMark, findAccount, writeEvent, type Desk } from "./accounts";
import { createAuth, type Auth } from "./auth";
import { linksIn, sendWithResend, type Email } from "./email";
import { visitorMark } from "./visitor";

/** Puts the account rules together with this site: its database, its address, its cookies and its email service. */

const HOSTED = Boolean(process.env.VERCEL);
const SITE = HOSTED ? "https://advantage-provider-desk.vercel.app" : (process.env.SITE_URL ?? "http://localhost:3000");
const SECRET = process.env.AUTH_SECRET ?? (HOSTED ? null : "only-on-this-computer-0123456789-0123456789");
const MAIL_KEY = process.env.RESEND_API_KEY;

/** Without a secret or a way to send the confirmation, nobody could finish signing up. The pages say so instead. */
export const accountsOpen = () => SECRET !== null && (Boolean(MAIL_KEY) || !HOSTED);

async function send(email: Email) {
  if (MAIL_KEY) return sendWithResend(MAIL_KEY, email);
  if (HOSTED) throw new Error("RESEND_API_KEY is not set");
  console.log(`\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n`);
}

const shared = globalThis as unknown as { deskAuth?: { db: Db; auth: Auth } };

function authFor(db: Db, secret: string): Auth {
  if (shared.deskAuth?.db !== db) {
    const auth = createAuth(db, linksIn(SITE, send), {
      secret,
      baseURL: SITE,
      onPasswordChanged: async ({ id, email }) => {
        await writeEvent(db, "password_changed", { accountId: id, email: emailMark(secret, email) });
      },
      later: (work) => after(() => work.catch((error) => console.error("Could not send an account email.", error))),
      plugins: [nextCookies()],
    });
    shared.deskAuth = { db, auth };
  }
  return shared.deskAuth.auth;
}

export async function getDesk(): Promise<Desk> {
  if (SECRET === null) throw new Error("AUTH_SECRET is not set");
  const db = await getDb();
  return { db, auth: authFor(db, SECRET), secret: SECRET, addressMark: await visitorMark(), headers: await headers() };
}

/** Asked once for each page, however many parts of the page want to know. */
export const currentAccount = cache(async () => (accountsOpen() ? findAccount(await getDesk()) : null));
