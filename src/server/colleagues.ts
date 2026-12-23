// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadRoster, loadStaffAnswers, type Membership } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { colleagues, type Colleague, type Held, type Known } from "@/domain/roster";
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
      const review = theirs.filter((f) => f.decision?.outcome === "approved" && f.record.reason !== "monitoring").at(-1);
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
          licensedIn: review ? licensesOn(review, today) : [...new Set(subject.locations.map((l) => l.state))],
        },
      ];
    }),
  );
}

/** The states on the licenses that were checked in a review. Someone from the old records has a license where they work. */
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
    const { subject } = file.record;
    if (file.decision && !(isPerson(subject) && excluded.has(subject.npi))) continue;
    for (const line of evaluate(file, today).lines) {
      const who = isPerson(subject) ? line.requirement.id === "exclusion" && subject.npi : line.requirement.per === "staff" && !line.gone && line.target;
      const matches = who ? line.findings.filter((f) => f.kind === "possible_match" && f.resolution?.outcome !== "not_the_same_person") : [];
      if (!who || matches.length === 0 || held.get(who)?.confirmed) continue;
      held.set(who, { caseId: file.record.id, line: line.id, confirmed: matches.some((f) => f.resolution?.outcome === "same_person") });
    }
  }
  return held;
}

/** Everybody at each organization, and where they stand. */
export async function loadColleagues(db: Db, ws: string, today: string, { subjects, memberships, files }: { subjects: Map<string, Subject>; memberships: Membership[]; files: CaseFile[] }): Promise<Map<string, Colleague[]>> {
  const [lines, invited, answers] = await Promise.all([loadRoster(db, ws), invitedOn(db, ws), loadStaffAnswers(db, ws)]);
  const all = [...subjects.values()];
  const places = new Map(all.flatMap((s) => s.locations.map((l) => [l.id, l])));
  const around = { known: knownBy(all, memberships, files, today), invited, held: heldBy(all, files, today), answers, places, today };
  return new Map([...Map.groupBy(lines, (l) => l.organizationId)].map(([id, theirs]) => [id, colleagues(theirs, around)]));
}
