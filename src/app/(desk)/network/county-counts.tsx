// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { CountyMap, MapKey } from "@/components/county-map";
import Link from "@/components/link";
import { plural } from "@/domain/describe";
import { COUNTIES } from "@/geo/counties";

const TIMES_AND_DISTANCES = "https://www.ecfr.gov/current/title-42/section-422.116";

interface Props {
  /** What is chosen. Null is every county, or every specialty. */
  county: string | null;
  kind: string | null;
  /** How many approved providers there are in what is chosen. */
  counted: number;
  perCounty: [string, number][];
  perKind: [string, number][];
  /** Locations in a town that the map does not have. */
  notPlaced: string[];
}

const linkTo = (to: { county: string | null; kind: string | null }) => {
  const query = new URLSearchParams({ ...(to.county && { county: to.county }), ...(to.kind && { specialty: to.kind }) }).toString();
  return query ? `/network?${query}` : "/network";
};

/** The map with the number of approved providers in each county, and the list with the number in each specialty. */
export function CountyCounts({ county, kind, counted, perCounty, perKind, notPlaced }: Props) {
  return (
    <section aria-labelledby="counties" data-guide="counties" className="sheet mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="counties">Providers by county</h2>
        <MapKey />
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
        <div className="relative">
          <CountyMap counts={new Map(perCounty)} chosen={county} linkTo={(name) => linkTo({ county: name, kind })} />
          {/* The map is empty below the panhandle of Oklahoma, so the button lies there. On a phone there is no room for it,
              so it is under the map. */}
          {(county !== null || kind !== null) && (
            <Link href="/network" scroll={false} className="btn btn-quiet inline-block no-underline max-sm:mt-3 sm:absolute sm:left-0 sm:top-[40%]">
              Reset the map
            </Link>
          )}
        </div>
        <div>
          <p role="status" className="text-lg">
            <strong>
              {plural(counted, "approved provider")}
            </strong>{" "}
            {kind === null ? "" : `for ${kind.toLowerCase()} `}
            {county === null ? `in ${perCounty.length} of ${COUNTIES.length} counties` : `in ${county} County`}
          </p>
          {county === null && kind === null && (
            <p className="mt-1 text-soft">
              Select a county or a specialty to see its providers. The lists below also include providers who are still being checked.
            </p>
          )}
          <p className="mt-4 text-soft">
            For each specialty and type of county, Medicare sets how many providers a plan needs, and the longest travel time and distance
            for members (<a href={TIMES_AND_DISTANCES}>42 CFR 422.116</a>). This page shows the number of providers but does not check those
            limits. For a medical group, it counts the doctors.
          </p>
          {notPlaced.length > 0 && <p className="mt-4 text-wait">Not on the map: {notPlaced.join("; ")}.</p>}
        </div>
      </div>
      <h3 className="mt-6 border-t border-line pt-4">{county === null ? "Specialties" : `Specialties in ${county} County`}</h3>
      {perKind.length === 0 && (
        <p className="mt-2 text-soft">
          {county === null ? "There are no providers in the network yet." : "There are no providers in this county yet."}
        </p>
      )}
      <ul className="mt-2 gap-x-8 sm:columns-2 lg:columns-4">
        {perKind.map(([name, count]) => (
          <li key={name} className={`flex break-inside-avoid justify-between gap-4 px-2 py-0.5 ${name === kind ? "rounded bg-ground font-bold" : ""}`}>
            <Link href={linkTo({ county, kind: name === kind ? null : name })} scroll={false} aria-current={name === kind ? "true" : undefined}>
              {name}
            </Link>
            <span>{count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
