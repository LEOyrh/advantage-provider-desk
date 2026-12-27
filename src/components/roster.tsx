// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { longDate } from "@/domain/dates";
import { HOSPITAL, MEDICAL_GROUP } from "@/domain/policy";
import type { Colleague, RosterLine, Standing } from "@/domain/roster";
import type { Organization } from "@/domain/types";

/** The staff of an organization, and whether each person may see members. */

const COLOR: Record<Standing, string> = { held: "text-flag", in_network: "text-stamp", no_review: "", applying: "", invited: "", nobody: "text-wait", no_answer: "text-wait", out: "text-flag" };

const about = ({ facilityType }: Organization) =>
  facilityType === MEDICAL_GROUP
    ? "A medical group is not reviewed as a facility. The plan reviews each of its doctors and nurse practitioners, and checks the group, its owners and all other staff against the exclusion list."
    : facilityType === HOSPITAL
      ? "The hospital has its own review. Doctors who see members independently or are listed in the directory also need a review. All other staff are checked against the exclusion list."
      : "The facility has its own review. Everyone who works there is checked against the exclusion list.";

interface Props {
  organization: Organization;
  /** Whether the organization itself is in the network. */
  open: boolean;
  people: Colleague[];
  ended: RosterLine[];
  mayUpdate: boolean;
  today: string;
}

export function RosterTable({ organization, open, people, ended, mayUpdate, today }: Props) {
  const place = (id: string) => organization.locations.find((l) => l.id === id)?.name ?? id;
  const may = people.filter((p) => p.may).length;
  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2>People</h2>
          <p className="mt-1 max-w-[70ch] text-soft">{about(organization)}</p>
        </div>
        {mayUpdate && (
          <Link href={`/network/${organization.id}/roster`} className="btn btn-quiet">
            Update the roster
          </Link>
        )}
      </div>
      {people.length === 0 ? (
        <p className="mt-3">The organization has not sent a list yet.</p>
      ) : (
        <>
          <p className="mt-4 font-semibold">
            {open ? `${may} of ${people.length} can see members today.` : `No one can see members here while ${organization.name} is not in the network.`}
          </p>
          <div className="sheet mt-2 overflow-x-auto">
            <table className="w-full min-w-[46rem] table-fixed text-left">
              <thead className="border-b border-line text-soft">
                <tr>
                  <th className="w-[26%] px-4 py-2 font-normal">Name</th>
                  <th className="w-[36%] px-4 py-2 font-normal">Works at</th>
                  <th className="px-4 py-2 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.npi} className="border-b border-line align-top last:border-0">
                    <th scope="row" className="px-4 py-3 font-normal">
                      {p.known ? (
                        <Link href={`/network/${p.known.providerId}`} className="font-bold">
                          {p.name}
                        </Link>
                      ) : (
                        <strong>{p.name}</strong>
                      )}
                      {p.profession && `, ${p.profession}`}
                      <span className="block text-soft">NPI {p.npi}</span>
                    </th>
                    <td className="px-4 py-3">
                      {p.lines.map((l) => (
                        <span key={l.id} className="block">
                          {place(l.locationId)} <span className="text-soft">{l.startedOn > today ? "from" : "since"} {longDate(l.startedOn)}</span>
                          {l.not && <span className="block text-wait">{l.not}</span>}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`font-semibold ${COLOR[p.standing]}`}>{p.says}</span>
                      {p.more && <span className="block text-soft">{p.more}</span>}
                      {p.held && <Link href={`/cases/${p.held.caseId}?line=${encodeURIComponent(p.held.line)}`}>Open the file</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {ended.length > 0 && (
        <details className="mt-3">
          <summary className="text-pen">Past staff</summary>
          <ul className="mt-2 space-y-1">
            {ended.map((l) => (
              <li key={l.id}>
                {l.name}, {place(l.locationId)}, {l.endedOn! < l.startedOn ? `expected on ${longDate(l.startedOn)}, taken off on ${longDate(l.endedOn!)}` : `${longDate(l.startedOn)} to ${longDate(l.endedOn!)}`}. {l.endedWhy === "left" ? "Left." : "Replaced by a corrected entry."}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
