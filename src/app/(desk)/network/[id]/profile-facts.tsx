// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Membership } from "@/domain/types";
import { longDate } from "@/domain/dates";
import { OPERATED } from "@/domain/form";
import { OPERATORS, isGroup } from "@/domain/policy";
import type { Subject } from "@/domain/types";

/** The NPI number, what kind of provider it is, and since when they are in the network. */
export function ProfileFacts({ subject, membership }: { subject: Subject; membership: Membership | undefined }) {
  const facts: [string, string][] = [
    ["NPI", subject.npi],
    ...(subject.kind === "practitioner"
      ? ([
          ["Specialty", subject.specialty],
          ["Date of birth", longDate(subject.birthDate)],
          ["Former names", subject.formerNames.join(", ") || "None recorded"],
        ] as [string, string][])
      : ([["Type", subject.facilityType], ...(subject.operatedBy ? [[OPERATED, OPERATORS[subject.operatedBy]]] : [])] as [string, string][])),
    [
      "Status",
      membership?.status === "active"
        ? `In network since ${longDate(membership.since)}`
        : membership
          ? `Left on ${longDate(membership.endedOn!)}`
          : "Not in the network",
    ],
    ...(membership?.status === "active" && membership.nextReviewOn
      ? ([[isGroup(subject) ? "Next contract review" : "Next recredentialing", longDate(membership.nextReviewOn)]] as [string, string][])
      : []),
  ];
  return (
    <dl className="mt-6 grid max-w-4xl gap-x-10 gap-y-4 border-y border-line py-5 sm:grid-cols-3">
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt className="text-soft">{term}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
