// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { loadFiles, loadMemberships, loadSubjects } from "@/db/load";
import { longDate } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import type { Location } from "@/domain/types";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Network" };

export default async function NetworkPage() {
  const { db, workspaceId } = await getStaffSession();
  const [subjects, memberships, files] = await Promise.all([loadSubjects(db, workspaceId), loadMemberships(db, workspaceId), loadFiles(db, workspaceId)]);
  const member = new Map(memberships.map((m) => [m.providerId, m]));
  const all = [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name));

  const places = new Map<string, { place: Location; who: string[] }>();
  for (const subject of all.filter((s) => s.kind === "practitioner")) {
    for (const place of subject.locations) {
      const entry = places.get(place.id) ?? { place, who: [] };
      entry.who.push(fullName(subject));
      places.set(place.id, entry);
    }
  }

  return (
    <>
      <h1>Network</h1>
      <p className="mt-2 max-w-[62ch] text-soft">People, organizations and places are kept apart, because a doctor can work at three clinics and each one can need something different.</p>

      <h2 className="mt-8">Providers</h2>
      <div className="sheet mt-3 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left">
          <thead className="border-b border-line text-soft">
            <tr>
              <th className="px-4 py-2 font-normal">Provider</th>
              <th className="px-4 py-2 font-normal">Where</th>
              <th className="px-4 py-2 font-normal">Status</th>
              <th className="px-4 py-2 font-normal">Next full review</th>
            </tr>
          </thead>
          <tbody>
            {all.map((subject) => {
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
                  <td className="px-4 py-3">
                    {subject.locations.map((l) => (
                      <span key={l.id} className="block">
                        {l.name}, {l.city}
                      </span>
                    ))}
                  </td>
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
            })}
          </tbody>
        </table>
      </div>

      <h2 className="mt-12">Places</h2>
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
