// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { evaluate } from "./evaluate";
import type { Known } from "./roster";
import type { CaseFile, Membership, Practitioner, Subject } from "./types";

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
