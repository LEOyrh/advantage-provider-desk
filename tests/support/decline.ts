// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadPeople } from "@/db/load";
import { openDecline } from "@/domain/second-review";
import type { Context, Result } from "@/server/context";
import { decide, type Signature } from "@/server/commands";
import { confirmDecline } from "@/server/declines";

/** For tests that need a decision and are not about how a decline comes to be: the second reviewer confirms it at once. */
export async function decideFully(ctx: Context, caseId: string, input: Signature): Promise<Result> {
  const signed = await decide(ctx, caseId, input);
  if (!signed.ok || input.outcome === "approved") return signed;
  const [file] = await loadFiles(ctx.db, ctx.workspaceId, caseId);
  const { id, reviewer } = openDecline(file)!;
  const person = (await loadPeople(ctx.db, ctx.workspaceId)).find((p) => p.id === reviewer)!;
  return confirmDecline({ ...ctx, person }, caseId, id);
}

/** The two signatures that the database wants to see before it takes this row as a declined decision. */
export async function signedTwice(db: Pick<Db, "query">, row: Record<string, unknown>): Promise<void> {
  const id = randomUUID();
  const values = JSON.stringify(row);
  await db.query(
    `insert into credentialing.proposed_decline (workspace_id, id, case_id, proposed_by, proposed_on, reason, grounds, votes_for, votes_against, no_conflicts, reviewer, evidence_hash)
     select workspace_id, $2::uuid, case_id, decided_by, decided_on, reason, grounds, votes_for, votes_against, true, fairness_reviewer, evidence_hash
     from jsonb_populate_record(null::credentialing.decision, $1::text::jsonb)`,
    [values, id],
  );
  await db.query(
    `insert into credentialing.proposed_decline_end (workspace_id, proposal_id, case_id, kind, ended_by, ended_on)
     select workspace_id, $2::uuid, case_id, 'confirmed', fairness_reviewer, decided_on from jsonb_populate_record(null::credentialing.decision, $1::text::jsonb)`,
    [values, id],
  );
}
