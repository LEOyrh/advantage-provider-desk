// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { loadFiles, loadMemberships, loadSubjects } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { COUNTIES } from "@/geo/counties";
import { countBy, countiesOf, kindOf, spotsOf } from "@/geo/coverage";
import { loadColleagues } from "@/server/colleagues";
import { getStaffSession } from "@/server/session";
import { CountyCounts } from "./county-counts";
import { LocationList } from "./location-list";
import { ProviderRow, Providers } from "./provider-table";
import { Staffing } from "./staffing";

export const metadata: Metadata = { title: "Network" };

export default async function NetworkPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { db, workspaceId, now } = await getStaffSession();
  const [subjects, memberships, files] = await Promise.all([
    loadSubjects(db, workspaceId),
    loadMemberships(db, workspaceId),
    loadFiles(db, workspaceId),
  ]);
  const rosters = await loadColleagues(db, workspaceId, dayIn(now), { subjects, memberships, files });
  const member = new Map(memberships.map((m) => [m.providerId, m]));
  const everyone = [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name));

  // The address can select a county, a specialty, both or neither. Unknown values are ignored.
  const { county: askedCounty, specialty: askedKind } = (await searchParams) ?? {};
  const { spots, notPlaced } = spotsOf(everyone, new Set(memberships.filter((m) => m.status === "active").map((m) => m.providerId)));
  const county = COUNTIES.find(({ name }) => name === askedCounty)?.name ?? null;
  const kind = spots.find((spot) => spot.kind === askedKind)?.kind ?? null;
  const perCounty = countBy(spots.filter((spot) => kind === null || spot.kind === kind), "county");
  const perKind = countBy(spots.filter((spot) => county === null || spot.county === county), "kind");
  const chosen = spots.filter((spot) => (kind === null || spot.kind === kind) && (county === null || spot.county === county));
  const counted = new Set(chosen.map(({ id }) => id)).size;
  const all = everyone.filter((subject) => (county === null || countiesOf(subject).includes(county)) && (kind === null || kindOf(subject) === kind));
  const organizations = all.filter((s) => s.kind === "organization");
  const people = all.filter((s) => s.kind === "practitioner");

  return (
    <>
      <h1>Network</h1>
      <p className="mt-2 max-w-[62ch] text-soft">
        Providers, organizations and locations are listed separately, because a doctor can work at several clinics with different
        requirements.
      </p>

      <CountyCounts county={county} kind={kind} counted={counted} perCounty={perCounty} perKind={perKind} notPlaced={notPlaced} />

      <Providers title="Hospitals, medical groups and other organizations" middle="Staff">
        {organizations.map((subject) => (
          <ProviderRow key={subject.id} subject={subject} membership={member.get(subject.id)} files={files}>
            <Staffing people={rosters.get(subject.id) ?? []} open={member.get(subject.id)?.status === "active"} />
          </ProviderRow>
        ))}
      </Providers>
      <Providers title="Doctors and nurse practitioners" middle="Location">
        {people.map((subject) => (
          <ProviderRow key={subject.id} subject={subject} membership={member.get(subject.id)} files={files}>
            {subject.locations.map((l) => (
              <span key={l.id} className="block">
                {l.name}, {l.city}
              </span>
            ))}
          </ProviderRow>
        ))}
      </Providers>

      <LocationList people={people} />
    </>
  );
}
