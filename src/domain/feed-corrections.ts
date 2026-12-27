// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { LastChange } from "@/db/load";
import { asksLastName, problemsIn, type DirectoryRecord, type Problem } from "./directory";
import type { Place } from "./feed";
import type { Difference } from "./claims-comparison";

/** What people have to correct in the directory and the claims system, or add to them. */

export interface Corrections {
  /** Locations without a street address, and everyone it holds up. An address is asked for once, however many work there. */
  addresses: { place: Place; affected: LastChange[] }[];
  /** Providers whose record in the directory is incomplete. */
  records: { record: DirectoryRecord; change: LastChange; found: Problem[]; needsLastName: boolean }[];
  /** What the claims system has wrong, apart from changes that are still on their way there. */
  claims: Difference[];
  /** Changes that claims refuses again until somebody adds the address. Adding it sends the change as well. */
  forAddress: LastChange[];
}

interface Known {
  /** The last change for each provider at each location. */
  last: LastChange[];
  /** The directory as members see it now. */
  directory: DirectoryRecord[];
  places: Map<string, Place>;
  /** Where the claims system differs from what we sent. Null while it does not respond. */
  wrong: (Difference & { onItsWay: boolean })[] | null;
  today: string;
}

export function correctionsNeeded({ last, directory, places, wrong, today }: Known): Corrections {
  const addresses = [...places.values()]
    .filter((place) => place.street === "")
    .map((place) => ({ place, affected: last.filter(({ entry }) => entry.place.id === place.id && entry.status !== "out") }))
    .filter(({ affected }) => affected.length > 0);

  const problems = Map.groupBy(problemsIn(directory, today), (p) => p.npi);
  const unnamed = new Set(last.filter(({ entry }) => entry.listed && asksLastName(entry)).map(({ entry }) => entry.npi));
  const records = directory
    .map((record) => ({
      record,
      change: last.find(({ entry }) => entry.npi === record.npi)!,
      // Medicare's codes for a provider start with P, and its codes for an address with A.
      found: (problems.get(record.npi) ?? []).filter(({ code }) => code.startsWith("P")),
      needsLastName: unnamed.has(record.npi),
    }))
    .filter(({ found, needsLastName }) => found.length > 0 || needsLastName);

  return {
    addresses,
    records,
    claims: wrong?.filter((one) => !one.onItsWay) ?? [],
    forAddress: last.filter(({ claims, entry }) => claims === "refused" && addresses.some(({ place }) => place.id === entry.place.id)),
  };
}
