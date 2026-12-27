// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadRoster, loadStaffAnswers, type Membership } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { momentOf } from "@/domain/feed";
import { colleagues, type Colleague, type Held, type Known } from "@/domain/roster";
import { confirmedIn } from "@/domain/stops";
import type { CaseFile, Practitioner, Subject } from "@/domain/types";

/** Who works where, and what the plan knows about them from their own files. */

export const isPerson = (subject: Subject): subject is Practitioner => subject.kind === "practitioner";

/** What the plan knows about people from their own files, by their number. */
export function knownBy(subjects: Subject[], memberships: Membership[], files: CaseFile[], today: string): Map<string, Known> {
  return new Map(
    subjects.filter(isPerson).map((subject): [string, Known] => {
      const member = memberships.find((m) => m.providerId === subject.id);
      const theirs = files.filter((f) => f.record.subject.id === subject.id);
      const declined = theirs.filter((f) => f.decision?.outcome === "declined").map((f) => f.decision!.decidedOn);
      return [
        subject.npi,
        {
          providerId: subject.id,
          name: subject.name,
          formerNames: subject.formerNames,
          profession: subject.profession,
          since: member?.status === "active" ? member.since : null,
          openCase: theirs.find((f) => !f.decision)?.record.id ?? null,
          outSince: member?.status === "ended" ? member.endedOn : (declined.sort().at(-1) ?? null),
          places: subject.locations.map((l) => l.id),
          licensedIn: licensesOf(subject, member, theirs, today),
        },
      ];
    }),
  );
}

/** The states on the licenses of the last review, and since when. Someone from the old records has a license where they work. */
function licensesOf(subject: Practitioner, member: Membership | undefined, theirs: CaseFile[], today: string): Record<string, string> {
  const old = Object.fromEntries(subject.locations.map((l) => [l.state, member?.since ?? ""]));
  const reviews = theirs.filter((f) => f.decision?.outcome === "approved" && f.record.reason !== "monitoring");
  return reviews.reduce((before, review) => Object.fromEntries(licensesOn(review, today).map((state) => [state, before[state] ?? review.decision!.decidedOn])), old);
}

const licensesOn = (review: CaseFile, today: string) => [
  ...new Set(
    evaluate(review, today)
      .lines.filter((line) => line.requirement.id === "license")
      .flatMap((line) => line.readings.filter((r) => r.field === "license_state").map((r) => r.value)),
  ),
];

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
    for (const line of momentOf(file, today).state.lines) {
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
