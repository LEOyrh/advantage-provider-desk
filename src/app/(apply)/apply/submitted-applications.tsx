// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { dayIn, longDate } from "@/domain/dates";
import type { loadSigned } from "@/server/applications";

/** The applications signed with this account, each with a link to its status. */
export function SubmittedApplications({ sent }: { sent: Awaited<ReturnType<typeof loadSigned>> }) {
  return (
    <section className="sheet p-6 sm:p-8">
      <h2>Submitted applications</h2>
      <ul className="mt-3 divide-y divide-line">
        {sent.map((s) => (
          <li key={`${s.caseId} ${s.signedAt}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
            <span>
              <strong>{s.about}</strong>, signed {s.organization && `by ${s.typedName} `}
              {longDate(dayIn(new Date(s.signedAt)))}
            </span>
            <Link href={`/apply/sent/${s.caseId}`}>View status</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
