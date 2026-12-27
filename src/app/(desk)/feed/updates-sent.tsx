// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { ClaimsState, inDirectory } from "@/components/feed";
import Link from "@/components/link";
import { Table } from "@/components/table";
import type { Change } from "@/db/load";
import { longDate } from "@/domain/dates";
import { inWords } from "@/domain/feed";

/** Every update as it was sent, with what the claims system did with it. */
export function UpdatesSent({ changes }: { changes: Change[] }) {
  return (
    <Table className="min-w-[52rem] table-fixed" heads={[{ name: "Day" }, { name: "About" }, { name: "Update" }, { name: "Claims" }]}>
      {changes.map((change) => {
        const { id, entry, madeOn, caseId } = change;
        return (
          <tr key={id} className="border-b border-line align-top last:border-0">
            <td className="px-4 py-3">{longDate(madeOn)}</td>
            <td className="px-4 py-3">
              <span className="font-semibold">{entry.name}</span>
              <span className="block text-soft">{entry.place.name}</span>
            </td>
            <td className="px-4 py-3">
              {inWords(entry)}. {inDirectory(entry)}.{caseId && <Link href={`/cases/${caseId}`} className="block">Open the file</Link>}
            </td>
            <td className="px-4 py-3">
              <ClaimsState change={change} />
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
