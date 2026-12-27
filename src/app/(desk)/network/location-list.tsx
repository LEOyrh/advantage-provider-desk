// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fullName } from "@/domain/describe";
import type { Location, Subject } from "@/domain/types";

/** Every location of these providers, with the people who work there. */
export function LocationList({ people }: { people: Subject[] }) {
  const places = new Map<string, { place: Location; who: string[] }>();
  for (const subject of people) {
    for (const place of subject.locations) {
      const entry = places.get(place.id) ?? { place, who: [] };
      entry.who.push(fullName(subject));
      places.set(place.id, entry);
    }
  }
  return (
    <>
      {places.size > 0 && <h2 className="mt-12">Locations</h2>}
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[...places.values()].map(({ place, who }) => (
          <li key={place.id} className="border-t-2 border-ink pt-2">
            <h3>{place.name}</h3>
            <p className="text-soft">
              {place.city}, {place.state}
              {place.tribalProgram && ". Tribal health program"}
            </p>
            <p className="mt-1">{who.join("; ")}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
