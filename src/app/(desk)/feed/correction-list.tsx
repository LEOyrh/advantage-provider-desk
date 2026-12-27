// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { correctClaims } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ListingForm, PlaceForm } from "@/components/feed";
import Link from "@/components/link";
import { addDays, longDate } from "@/domain/dates";
import { DAYS_TO_PUBLISH } from "@/domain/directory";
import type { Listing } from "@/domain/feed";
import { sayDifference } from "@/domain/claims-comparison";
import type { Corrections } from "@/domain/feed-corrections";
import type { Subject } from "@/domain/types";

interface Props {
  corrections: Corrections;
  subjects: Map<string, Subject>;
  listings: Map<string, Listing>;
  /** Whether this person may make corrections. */
  may: boolean;
}

/** One card for each correction, with its form. Addresses come first, then provider records, then the claims system. */
export function CorrectionList({ corrections: { addresses, records, claims }, subjects, listings, may }: Props) {
  return (
    <ul className="mt-3 space-y-5">
      {addresses.map(({ place, affected }) => (
        <Task key={place.id} title={`${place.name} in ${place.city} has no street address`} due={affected.map((one) => one.madeOn).sort()[0]}>
          <p>
            The claims system cannot pay for care at this location, and members cannot find it in the directory. This
            affects {affected.map(({ entry }) => entry.name).join(", ")}.
          </p>
          {may && <PlaceForm place={place} />}
        </Task>
      ))}
      {records.map(({ record: { npi, name }, change, found, needsLastName }) => {
        const subject = subjects.get(change.entry.providerId!)!;
        return (
          <Task key={npi} title={subject.name} href={`/network/${subject.id}`} due={change.madeOn}>
            {found.length > 0 && (
              <p>
                {found.map(({ says, code, weight }) => `${says.replace(/\.$/, "")} (Medicare code ${code}${weight === "hidden" ? ", which rejects the provider" : ""}).`).join(" ")}
              </p>
            )}
            {needsLastName && (
              <p>
                Medicare requires the last name in its own field, and it has not been confirmed for this provider. The file currently has
                &ldquo;{name!.last}&rdquo;.
              </p>
            )}
            {may && <ListingForm subject={subject} listing={listings.get(subject.id)} />}
          </Task>
        );
      })}
      {claims.map((one) => (
        <Task key={one.key} title={`${one.name} at ${one.placeName}`}>
          <p>{sayDifference(one)}</p>
          {may && <ActionForm action={correctClaims} fields={{ key: one.key }} submit="Correct the claims system" busy="Sending" quiet />}
        </Task>
      ))}
    </ul>
  );
}

function Task({ title, href, due, children }: { title: string; href?: string; due?: string; children: ReactNode }) {
  return (
    <li className="sheet space-y-3 border-l-4 border-l-wait p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3>{href ? <Link href={href}>{title}</Link> : title}</h3>
        {due && <p className="text-soft">Due by {longDate(addDays(due, DAYS_TO_PUBLISH))}</p>}
      </div>
      {children}
    </li>
  );
}
