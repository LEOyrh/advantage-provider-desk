// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import type { MonitoringResult } from "@/db/load";
import { longDate } from "@/domain/dates";
import { nextSteps, reasonOf } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { waitingDecline } from "@/domain/second-review";
import type { CaseFile } from "@/domain/types";

/** What has been checked about a provider: their files, and every monthly run. */

export function Files({ files, group, today }: { files: CaseFile[]; group: boolean; today: string }) {
  return (
    <section>
      <h2>Files</h2>
      {files.length === 0 && (
        <p className="mt-2 text-soft">
          {group
            ? "None. A medical group has a contract, and each of its providers has a file."
            : "Approved before this system was in use. The earlier file is on paper."}
        </p>
      )}
      <ul className="mt-3 space-y-3">
        {files.map((file) => ({ file, state: evaluate(file, today) })).map(({ file, state }) => (
          <li key={file.record.id}>
            <Link href={`/cases/${file.record.id}`} className="font-bold">
              {reasonOf(file.record)}, {longDate(file.record.receivedOn)}
            </Link>
            <span className="block text-soft">{nextSteps(state, waitingDecline(file, state)).join(". ")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MonthlyResults({ results }: { results: (MonitoringResult & { ranOn: string })[] }) {
  return (
    <section>
      <h2>Monthly monitoring</h2>
      <ul className="mt-3 space-y-3">
        {results.map((w) => (
          <li key={w.ranOn}>
            <strong>{longDate(w.ranOn)}</strong>
            <span className={`block ${w.hits.length ? "text-flag" : "text-soft"}`}>
              {w.hits.length ? w.hits.join(" ") : `${w.asked} checks, no new findings.`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
