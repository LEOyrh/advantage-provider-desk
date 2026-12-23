// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db/client";
import { sha256 } from "@/domain/hash";
import { tidy } from "@/server/accounts";
import { deliverMail } from "@/server/desk";
import { sendEverywhere } from "@/server/feed";
import { remindEveryone } from "@/server/notices";

/**
 * What has to happen when nobody is here. It is for a host to call every hour, with a secret only it and this site know.
 * It may call twice, or not at all, so each step only does what is still left to do. On the demo nothing calls it yet.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  // Hashes have one length, which the comparison needs, and it takes the same time however much of a guess is right.
  const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
  if (!secret || !same(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("This is not for you.", { status: 401 });

  const db = await getDb();
  const failed: string[] = [];
  /** One that fails must not keep the next one from running. The host marks the run as failed all the same. */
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
