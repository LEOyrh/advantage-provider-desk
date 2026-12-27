// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadRoster, loadStaffAnswers } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { isPerson, knownBy } from "@/domain/known";
import { colleagues, type Colleague, type Held } from "@/domain/roster";
import { confirmedIn } from "@/domain/stops";
import type { CaseFile, Membership, Subject } from "@/domain/types";

/**
 * Loads who works at each organization and their status. What the plan knows from their own files is worked out in
 * domain/known.ts.
 */

const invitedOn = async (db: Db, ws: string) =>
  new Map((await db.query<{ npi: string; on: string }>(`select npi, invited_on::text as "on" from credentialing.invitation where workspace_id = $1`, [ws])).map(({ npi, on }) => [npi, on]));

/**
 * People with an open or confirmed match on the exclusion list, on their own file or on an organization's. A confirmed
 * match on a decided file counts as long as the person is still marked as excluded.
 */
function heldBy(subjects: Subject[], files: CaseFile[], today: string): Map<string, Held> {
  const excluded = new Set(subjects.flatMap((s) => (s.kind === "organization" ? s.staff.filter((one) => one.excluded).map((one) => one.id) : [])));
  const held = new Map<string, Held>();
  for (const file of files) {
    const { subject, id: caseId } = file.record;
    const whom = (requirementId: string, target: string | null) => (isPerson(subject) ? requirementId === "exclusion" && subject.npi : requirementId === "staff_exclusion" && target);
    for (const { requirementId, target } of confirmedIn(file)) {
      const who = whom(requirementId, target);
      if (who && excluded.has(who)) held.set(who, { caseId, line: target ? `${requirementId}:${target}` : requirementId, confirmed: true });
    }
    if (file.decision) continue;
    for (const line of evaluate(file, today, { ignoreAge: true }).lines) {
      const who = whom(line.requirement.id, line.target);
      const open = line.findings.some((f) => f.kind === "possible_match" && !f.resolution);
      if (who && open && !line.gone && !held.has(who)) held.set(who, { caseId, line: line.id, confirmed: false });
    }
  }
  return held;
}

export async function loadColleagues(
  db: Db,
  ws: string,
  today: string,
  { subjects, memberships, files }: { subjects: Map<string, Subject>; memberships: Membership[]; files: CaseFile[] },
): Promise<Map<string, Colleague[]>> {
  const [lines, invited, answers] = await Promise.all([loadRoster(db, ws), invitedOn(db, ws), loadStaffAnswers(db, ws)]);
  const all = [...subjects.values()];
  const places = new Map(all.flatMap((s) => s.locations.map((l) => [l.id, l])));
  const around = { known: knownBy(all, memberships, files, today), invited, held: heldBy(all, files, today), answers, places, today };
  return new Map([...Map.groupBy(lines, (l) => l.organizationId)].map(([id, theirs]) => [id, colleagues(theirs, around)]));
}
