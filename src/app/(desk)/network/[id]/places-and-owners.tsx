// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { longDate } from "@/domain/dates";
import type { RosterLine } from "@/domain/roster";
import type { Organization, Subject } from "@/domain/types";

/** A provider's locations, the organizations that list them as staff, and an organization's owners. */

export function Locations({ subject }: { subject: Subject }) {
  return (
    <section>
      <h2>{subject.locations.length === 1 ? "Location" : "Locations"}</h2>
      <ul className="mt-3 space-y-4">
        {subject.locations.map((l) => (
          <li key={l.id} className="border-t-2 border-ink pt-2">
            <h3>{l.name}</h3>
            <p className="text-soft">
              {l.city}, {l.state}
            </p>
            {l.tribalProgram && <p>Run by a tribal health program.</p>}
            {subject.kind === "practitioner" && <p>{l.employed ? "Employed here." : "Contractor."}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OnRosters({ listedBy, subjects }: { listedBy: RosterLine[]; subjects: Map<string, Subject> }) {
  return (
    <section>
      <h2>On the roster of</h2>
      <ul className="mt-3 space-y-3">
        {listedBy.map((l) => {
          const organization = subjects.get(l.organizationId)!;
          return (
            <li key={l.id}>
              <Link href={`/network/${l.organizationId}`} className="font-bold">
                {organization.name}
              </Link>
              <span className="block text-soft">
                {organization.locations.find((place) => place.id === l.locationId)?.name},{" "}
                {l.endedOn ? `until ${longDate(l.endedOn)}` : `since ${longDate(l.startedOn)}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Owners({ owners }: { owners: Organization["owners"] }) {
  return (
    <section>
      <h2>Owners</h2>
      <ul className="mt-3 space-y-4">
        {owners.map((o) => (
          <li key={o.id} className="border-t-2 border-ink pt-2">
            <h3>{o.name}</h3>
            <p className="text-soft">
              {o.share > 0 ? `Owns ${o.share}%` : "Reported that they sold their share. Checked every month until the sale is confirmed."}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
