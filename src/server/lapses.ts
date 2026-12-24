// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles, loadPeople } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { lapsedNews } from "@/domain/notices";
import { openDecline, stillStands } from "@/domain/second-review";
import { tell } from "./tell";

/**
 * Ends every proposed decline whose evidence has changed since the committee chair signed it, and tells the two people
 * it was between. What changed can be on this file, on another one, or only the date. So this looks at all of them, after
 * every change and once a day. Two at once can find the same one, and then the first of them writes it down.
 */
export async function endLapsed(tx: Db, ws: string, now: Date): Promise<void> {
  const waiting = await tx.query<{ caseId: string }>(
    `select p.case_id as "caseId" from credentialing.proposed_decline p
     where p.workspace_id = $1 and not exists (select from credentialing.proposed_decline_end e where e.workspace_id = $1 and e.proposal_id = p.id) order by p.seq`,
    [ws],
  );
  if (waiting.length === 0) return;
  const today = dayIn(now);
  const people = await loadPeople(tx, ws);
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
    await insert(tx, "audit_event", [
      rows.auditRow(ws, { at: now.toISOString(), actor: "system", action: "lapsed", caseId, summary: "Ended the proposed decline, because the evidence changed before the second review. The committee chair has to decide again.", detail: { proposal: proposed.id } }),
    ]);
    await tell(tx, ws, lapsedNews(file, proposed), now);
  }
}
