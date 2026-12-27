// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadRoster, loadStaffAnswers } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { isPerson, knownBy } from "@/domain/known";
import { colleagues, type Colleague, type Held } from "@/domain/roster";
import { confirmedIn } from "@/domain/stops";
import type { CaseFile, Membership, Subject } from "@/domain/types";

/** Who works at each organization, and where they stand. What the plan knows about them from their own files is in domain/known.ts. */

const invitedOn = async (db: Db, ws: string) =>
  new Map((await db.query<{ npi: string; on: string }>(`select npi, invited_on::text as "on" from credentialing.invitation where workspace_id = $1`, [ws])).map(({ npi, on }) => [npi, on]));

/**
 * Whose name on the exclusion list is still open, or confirmed, on the file of any organization or on their own. A file
 * that was declined counts as well while the person is not back.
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

/** Everybody at each organization, and where they stand. */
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
