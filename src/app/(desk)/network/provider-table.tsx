// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import Link from "@/components/link";
import type { Membership } from "@/db/load";
import { longDate } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import type { CaseFile, Subject } from "@/domain/types";
import { COLUMN_HELP } from "@/guide/texts";

/** A list of providers. `middle` is the name of the second column, and the rows are the children. */
export function Providers({ title, middle, children }: { title: string; middle: string; children: ReactNode[] }) {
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

/** One provider. `files` are the files of everybody, and what goes into the second column is the child. */
export function ProviderRow({ subject, membership: m, files, children }: { subject: Subject; membership: Membership | undefined; files: CaseFile[]; children: ReactNode }) {
  const open = files.find((f) => f.record.subject.id === subject.id && !f.decision);
  const declined = files.some((f) => f.record.subject.id === subject.id && f.decision?.outcome === "declined");
  return (
    <tr className="border-b border-line align-top last:border-0">
      <th scope="row" className="px-4 py-3 font-normal">
        <Link href={`/network/${subject.id}`} className="font-bold">
          {fullName(subject)}
        </Link>
        <span className="block text-soft">{what(subject)}</span>
      </th>
      <td className="px-4 py-3">{children}</td>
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
}
