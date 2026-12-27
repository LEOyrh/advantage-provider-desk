// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { StatusName, inDirectory } from "@/components/feed";
import Link from "@/components/link";
import { Table } from "@/components/table";
import type { Change } from "@/db/load";
import { longDate } from "@/domain/dates";
import { keyOf } from "@/domain/feed";

/** The current status of each provider at each location, in the directory and the claims system. */
export function StatusTable({ changes }: { changes: Change[] }) {
  return (
    <Table className="min-w-[52rem] table-fixed" heads={[{ name: "Provider" }, { name: "Location" }, { name: "Claims" }, { name: "Directory" }]}>
      {changes.map(({ entry, claims, answer }) => (
        <tr key={keyOf(entry)} className="border-b border-line align-top last:border-0">
          <th scope="row" className="px-4 py-3 font-normal">
            <Link href={`/network/${entry.providerId}`} className="font-bold">
              {entry.name}
            </Link>
          </th>
          <td className="px-4 py-3">
            {entry.place.name}
            <span className="block text-soft">
              {entry.place.city}, {entry.place.state}
            </span>
          </td>
          <td className="px-4 py-3">
            <StatusName status={entry.status} /> since {longDate(entry.since)}
            {entry.status !== "in_network" && <span className="block text-soft">{entry.why}</span>}
            {claims === "waiting" && <span className="block font-semibold text-wait">Not received by the claims system yet.</span>}
            {claims === "refused" && <span className="block font-semibold text-flag">Rejected by the claims system. {answer}</span>}
          </td>
          <td className="px-4 py-3">{inDirectory(entry)}</td>
        </tr>
      ))}
    </Table>
  );
}
