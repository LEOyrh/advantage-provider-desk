// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { lapsedNews } from "@/domain/notices";
import { openDecline, stillStands } from "@/domain/second-review";
import { writeLog } from "./activity-log";
import { createNotices } from "./tell";

/**
 * Cancels every open decline whose evidence has changed since the committee chair signed it, and notifies the chair and
 * the second reviewer. The change can be on this file, on another file, or only in the date, so this checks all open
 * declines after every change and once a day. If two runs find the same decline, only the first one records it.
 */
export async function endLapsed(tx: Db, ws: string, now: Date): Promise<void> {
  const waiting = await tx.query<{ caseId: string }>(
    `select p.case_id as "caseId" from credentialing.proposed_decline p
     where p.workspace_id = $1 and not exists (select from credentialing.proposed_decline_end e where e.workspace_id = $1 and e.proposal_id = p.id) order by p.seq`,
    [ws],
  );
  if (waiting.length === 0) return;
  const today = dayIn(now);
  for (const { caseId } of waiting) {
    const [file] = await loadFiles(tx, ws, caseId);
    const proposed = openDecline(file);
    if (!proposed || stillStands(file, evaluate(file, today), proposed)) continue;
    const ended = await tx.query(
      `insert into credentialing.proposed_decline_end (workspace_id, proposal_id, case_id, kind, ended_on) values ($1, $2, $3, 'lapsed', $4::date)
       on conflict do nothing returning proposal_id`,
      [ws, proposed.id, caseId, today],
    );
    if (ended.length === 0) continue;
    await writeLog(tx, ws, now, {
      actor: "system",
      action: "lapsed",
      caseId,
      summary: "Canceled the decline, because the evidence changed before the second review. The file needs a new decision.",
      detail: { proposal: proposed.id },
    });
    await createNotices(tx, ws, lapsedNews(file, proposed), now);
  }
}
