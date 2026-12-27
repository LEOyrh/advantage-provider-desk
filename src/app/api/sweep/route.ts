// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db/client";
import { sha256 } from "@/domain/hash";
import { tidy } from "@/server/accounts";
import { deliverMail } from "@/server/desk";
import { sendEverywhere } from "@/server/feed";
import { remindEveryone } from "@/server/notices";

/**
 * Runs the background work: reminders, claims updates, emails and cleanup. The host is meant to call it every hour with
 * a secret. A call can be repeated or missed, so each step does only what is still left. Nothing calls it on the demo
 * yet.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  // timingSafeEqual needs values of equal length, so both are hashed. Its timing doesn't reveal how much of a guess is
  // right.
  const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
  if (!secret || !same(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("This is not for you.", { status: 401 });

  const db = await getDb();
  const failed: string[] = [];
  /** If a step fails, the next ones still run. The response is then an error, so the host records the run as failed. */
  const step = async <T,>(name: string, work: Promise<T>) =>
    work.catch((error) => {
      console.error(`The hourly ${name} did not finish.`, error);
      failed.push(name);
    });
  const reminded = await step("look for deadlines", remindEveryone(db));
  const claims = await step("sending to claims", sendEverywhere(db));
  const mail = await step("sending of mail", deliverMail());
  await step("cleaning up", tidy(db));
  return Response.json({ reminded, claims, mail, failed }, { status: failed.length > 0 ? 500 : 200 });
}
