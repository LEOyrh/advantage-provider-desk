// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { CountyMap, MapKey } from "@/components/county-map";
import { loadFiles, loadMemberships, loadSubjects } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import { plural } from "@/domain/labels";
import type { Colleague } from "@/domain/roster";
import type { Location, Subject } from "@/domain/types";
import { COUNTIES } from "@/geo/counties";
import { countBy, countiesOf, kindOf, spotsOf } from "@/geo/coverage";
import { COLUMN_HELP } from "@/guide/texts";
import { loadColleagues } from "@/server/colleagues";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Network" };

const TIMES_AND_DISTANCES = "https://www.ecfr.gov/current/title-42/section-422.116";

export default async function NetworkPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, workspaceId, now } = await getStaffSession();
  const [subjects, memberships, files] = await Promise.all([loadSubjects(db, workspaceId), loadMemberships(db, workspaceId), loadFiles(db, workspaceId)]);
  const rosters = await loadColleagues(db, workspaceId, dayIn(now), { subjects, memberships, files });
  const member = new Map(memberships.map((m) => [m.providerId, m]));
  const everyone = [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name));

  // One county, one specialty, both or neither. Anything else in the address is left alone.
  const { county: askedCounty, specialty: askedKind } = (await searchParams) ?? {};
  const { spots, notPlaced } = spotsOf(everyone, new Set(memberships.filter((m) => m.status === "active").map((m) => m.providerId)));
  const county = COUNTIES.find(({ name }) => name === askedCounty)?.name ?? null;
  const kind = spots.find((spot) => spot.kind === askedKind)?.kind ?? null;
  const linkTo = (to: { county: string | null; kind: string | null }) => {
    const query = new URLSearchParams({ ...(to.county && { county: to.county }), ...(to.kind && { specialty: to.kind }) }).toString();
    return query ? `/network?${query}` : "/network";
  };
  const perCounty = countBy(spots.filter((spot) => kind === null || spot.kind === kind), "county");
  const perKind = countBy(spots.filter((spot) => county === null || spot.county === county), "kind");
  const counted = new Set(spots.filter((spot) => (kind === null || spot.kind === kind) && (county === null || spot.county === county)).map(({ id }) => id)).size;
  const all = everyone.filter((subject) => (county === null || countiesOf(subject).includes(county)) && (kind === null || kindOf(subject) === kind));
  const organizations = all.filter((s) => s.kind === "organization");
  const people = all.filter((s) => s.kind === "practitioner");

  const places = new Map<string, { place: Location; who: string[] }>();
  for (const subject of people) {
    for (const place of subject.locations) {
      const entry = places.get(place.id) ?? { place, who: [] };
      entry.who.push(fullName(subject));
      places.set(place.id, entry);
    }
  }

  const row = (subject: Subject, middle: ReactNode) => {
    const m = member.get(subject.id);
    const open = files.find((f) => f.record.subject.id === subject.id && !f.decision);
    const declined = files.some((f) => f.record.subject.id === subject.id && f.decision?.outcome === "declined");
    return (
      <tr key={subject.id} className="border-b border-line align-top last:border-0">
        <th scope="row" className="px-4 py-3 font-normal">
          <Link href={`/network/${subject.id}`} className="font-bold">
            {fullName(subject)}
          </Link>
          <span className="block text-soft">{what(subject)}</span>
        </th>
        <td className="px-4 py-3">{middle}</td>
        <td className="px-4 py-3">
          {m?.status === "active" ? (
            <span className="font-semibold text-stamp">In network since {longDate(m.since)}</span>
          ) : m ? (
            <span className="font-semibold text-flag">Left on {longDate(m.endedOn!)}</span>
          ) : declined ? (
            <span className="font-semibold text-flag">Declined</span>
          ) : (
            "Applying"
          )}
          {open && (
            <Link href={`/cases/${open.record.id}`} className="block">
              Open file
            </Link>
          )}
        </td>
        <td className="px-4 py-3">{m?.nextReviewOn && m.status === "active" ? longDate(m.nextReviewOn) : ""}</td>
      </tr>
    );
  };

  return (
    <>
      <h1>Network</h1>
      <p className="mt-2 max-w-[62ch] text-soft">Providers, organizations and locations are listed separately, because a doctor can work at several clinics with different requirements.</p>

      <section aria-labelledby="counties" data-guide="counties" className="sheet mt-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="counties">Providers by county</h2>
          <MapKey />
        </div>
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
          <div className="relative">
            <CountyMap counts={new Map(perCounty)} chosen={county} linkTo={(name) => linkTo({ county: name, kind })} />
            {/* Under the panhandle there is nothing to cover. On a phone the map is too small for that, so it is below. */}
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
              <p className="mt-1 text-soft">Select a county or a specialty to see its providers. The lists below also include providers who are still being checked.</p>
            )}
            <p className="mt-4 text-soft">
              For each specialty and type of county, Medicare sets how many providers a plan needs, and the longest travel time and distance for members (<a href={TIMES_AND_DISTANCES}>42 CFR 422.116</a>). This page shows the number of providers but does not check those limits. For a medical group, it counts the doctors.
            </p>
            {notPlaced.length > 0 && <p className="mt-4 text-wait">Not on the map: {notPlaced.join("; ")}.</p>}
          </div>
        </div>
        <h3 className="mt-6 border-t border-line pt-4">{county === null ? "Specialties" : `Specialties in ${county} County`}</h3>
        {perKind.length === 0 && <p className="mt-2 text-soft">{county === null ? "There are no providers in the network yet." : "There are no providers in this county yet."}</p>}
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

      <Providers title="Hospitals, medical groups and other organizations" middle="Staff">
        {organizations.map((subject) => row(subject, <Staffing people={rosters.get(subject.id) ?? []} open={member.get(subject.id)?.status === "active"} />))}
      </Providers>
      <Providers title="Doctors and nurse practitioners" middle="Location">
        {people.map((subject) =>
          row(
            subject,
            subject.locations.map((l) => (
              <span key={l.id} className="block">
                {l.name}, {l.city}
              </span>
            )),
          ),
        )}
      </Providers>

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

function Providers({ title, middle, children }: { title: string; middle: string; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <section className="mt-8">
      <h2>{title}</h2>
      <div className="sheet mt-3 overflow-x-auto">
        <table className="w-full min-w-[44rem] table-fixed text-left">
          <thead className="border-b border-line text-soft">
            <tr>
              <th className="w-[30%] px-4 py-2 font-normal">Name</th>
              <th className="w-[32%] px-4 py-2 font-normal">{middle}</th>
              <th className="w-[22%] px-4 py-2 font-normal">Status</th>
              <th data-help={COLUMN_HELP.nextReview} className="px-4 py-2 font-normal">
                Next review
              </th>
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  );
}

/** `open` says that the organization itself is in the network. */
function Staffing({ people, open }: { people: Colleague[]; open: boolean }) {
  if (people.length === 0) return <span className="text-soft">No roster yet</span>;
  const count = (standing: Colleague["standing"]) => people.filter((p) => p.standing === standing).length;
  const never = count("nobody");
  const out = count("out");
  const excluded = people.filter((p) => p.held?.confirmed).length;
  const held = count("held") - excluded;
  return (
    <>
      {open ? `${people.filter((p) => p.may).length} of ${people.length} can see members` : `${people.length} people. No one can see members there yet`}
      {excluded > 0 && <span className="block text-flag">{excluded === 1 ? "One person is" : `${excluded} people are`} excluded from federal health programs</span>}
      {held > 0 && <span className="block text-flag">{held === 1 ? "One person has" : `${held} people have`} the same name as someone on the exclusion list</span>}
      {never > 0 && <span className="block text-wait">{never === 1 ? "One person has" : `${never} people have`} not applied</span>}
      {out > 0 && <span className="block text-flag">{out === 1 ? "One person is" : `${out} people are`} out of the network</span>}
    </>
  );
}
