// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { loadFiles, loadMemberships, loadSubjects } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import type { Colleague } from "@/domain/roster";
import type { Location, Subject } from "@/domain/types";
import { COLUMN_HELP } from "@/guide/texts";
import { loadColleagues } from "@/server/colleagues";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Network" };

export default async function NetworkPage() {
  const { db, workspaceId, now } = await getStaffSession();
  const [subjects, memberships, files] = await Promise.all([loadSubjects(db, workspaceId), loadMemberships(db, workspaceId), loadFiles(db, workspaceId)]);
  const rosters = await loadColleagues(db, workspaceId, dayIn(now), { subjects, memberships, files });
  const member = new Map(memberships.map((m) => [m.providerId, m]));
  const all = [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name));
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
      <p className="mt-2 max-w-[62ch] text-soft">Providers, organizations and locations are separate records, because a doctor can work at several clinics with different requirements.</p>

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

      <h2 className="mt-12">Locations</h2>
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

function Providers({ title, middle, children }: { title: string; middle: string; children: ReactNode }) {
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
  const held = count("held");
  return (
    <>
      {open ? `${people.filter((p) => p.may).length} of ${people.length} can see members` : `${people.length} people. No one can see members there yet`}
      {held > 0 && <span className="block text-flag">{held === 1 ? "One name is" : `${held} names are`} on the exclusion list</span>}
      {never > 0 && <span className="block text-wait">{never === 1 ? "One has" : `${never} have`} not applied</span>}
      {out > 0 && <span className="block text-flag">{out === 1 ? "One is" : `${out} are`} out of the network</span>}
    </>
  );
}
