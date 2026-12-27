// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { ASKS, EMAILED, type Notice, type NoticeKind } from "@/domain/notices";
import { queueMail } from "./outbox";

/** Saves notices and queues their emails. Call it in the transaction of the change they are about. */
export async function createNotices(tx: Db, ws: string, notices: Notice[], now: Date): Promise<void> {
  if (notices.length === 0) return;
  const told = await tx.query<{ id: string; kind: NoticeKind; accountId: string | null }>(
    `with new as (
       insert into credentialing.notice (workspace_id, id, person_id, kind, case_id, about, says, at)
       select $1::uuid, n.id, n."to", n.kind, n."caseId", n.about, n.says, $3::timestamptz
       from jsonb_to_recordset($2::text::jsonb) n(id uuid, "to" text, kind text, "caseId" text, about text, says text)
       on conflict (workspace_id, person_id, kind, about) do nothing returning id, kind, person_id
     )
     select new.id, new.kind, case when p.role = 'applicant' then w.account_id end as "accountId"
     from new join credentialing.person p on p.workspace_id = $1 and p.id = new.person_id join credentialing.workspace w on w.id = $1`,
    [ws, JSON.stringify(notices.map((n) => ({ ...n, id: randomUUID() }))), now.toISOString()],
  );
  // Only an applicant with an account has a real inbox. The staff are fictional.
  const mailed = told.filter((n) => EMAILED[n.kind] && n.accountId !== null);
  if (mailed.length === 0) return;
  const outboxId = await queueMail(tx, mailed[0].accountId!, mailed.some((n) => ASKS.includes(n.kind)) ? "asks" : "news");
  if (outboxId) await tx.query("update credentialing.notice set outbox_id = $3 where workspace_id = $1 and id = any($2::uuid[])", [ws, mailed.map((n) => n.id), outboxId]);
}
