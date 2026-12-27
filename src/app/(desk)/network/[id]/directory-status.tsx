// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { ClaimsState, ListingForm, PlaceForm, StatusName, inDirectory } from "@/components/feed";
import type { Change } from "@/db/load";
import { longDate } from "@/domain/dates";
import type { Listing, Place } from "@/domain/feed";
import { isGroup } from "@/domain/policy";
import type { Subject } from "@/domain/types";

interface Props {
  subject: Subject;
  /** The latest update for each location. */
  told: Change[];
  listing: Listing | undefined;
  places: Map<string, Place>;
  mayEdit: boolean;
}

/** A provider's status in the directory and the claims system at each location, with the forms to change it. */
export function DirectoryStatus({ subject, told, listing, places, mayEdit }: Props) {
  return (
    <section className="mt-10 max-w-5xl">
      <h2>Directory and claims status</h2>
      <ul className="sheet mt-3 divide-y divide-line">
        {told.map((change) => (
          <li key={change.id} className="grid gap-x-6 gap-y-1 px-4 py-3 md:grid-cols-3">
            <p>
              <span className="font-semibold">{change.entry.place.name}</span>
              <span className="block text-soft">{change.entry.place.street || "No street address yet"}</span>
            </p>
            <p>
              <StatusName status={change.entry.status} /> since {longDate(change.entry.since)}
              {change.entry.status !== "in_network" && <span className="block text-soft">{change.entry.why}</span>}
            </p>
            <p>
              {inDirectory(change.entry)}.<span className="block"><ClaimsState change={change} /></span>
            </p>
          </li>
        ))}
      </ul>
      {mayEdit && (
        <details className="mt-3">
          <summary>Edit directory details</summary>
          <div className="mt-4 space-y-6">
            {!isGroup(subject) && <ListingForm subject={subject} listing={listing} />}
            {told.map(({ entry }) => (
              <div key={entry.place.id}>
                <h3>{entry.place.name}</h3>
                <p className="mb-2 text-soft">This address is used for everyone who works here.</p>
                <PlaceForm place={places.get(entry.place.id)!} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
