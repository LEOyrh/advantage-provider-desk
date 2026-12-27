// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { LastChange } from "@/db/load";
import { asksLastName, problemsIn, type DirectoryRecord, type Problem } from "./directory";
import type { Place } from "./feed";
import type { Difference } from "./claims-comparison";

/** What people have to correct or add in the directory and the claims system. */

export interface Corrections {
  /** Locations without a street address, with every provider affected. Each address is requested only once. */
  addresses: { place: Place; affected: LastChange[] }[];
  records: { record: DirectoryRecord; change: LastChange; found: Problem[]; needsLastName: boolean }[];
  /** What is wrong in the claims system, apart from changes that are still being sent. */
  claims: Difference[];
  /** Changes that the claims system rejects until someone adds the address. Adding it also sends the change again. */
  forAddress: LastChange[];
}

interface Known {
  last: LastChange[];
  directory: DirectoryRecord[];
  places: Map<string, Place>;
  /** Where the claims system differs from what was sent. Null while it doesn't respond. */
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
      // CMS's codes for provider problems start with P, and its codes for address problems start with A.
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
