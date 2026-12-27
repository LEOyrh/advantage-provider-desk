// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import Link from "@/components/link";
import { Table } from "@/components/table";
import type { Membership } from "@/domain/types";
import { longDate } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import type { CaseFile, Subject } from "@/domain/types";
import { COLUMN_HELP } from "@/guide/texts";

/** A table of providers. `middle` is the heading of the second column, and the children are the rows. */
export function Providers({ title, middle, children }: { title: string; middle: string; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <section className="mt-8">
      <h2>{title}</h2>
      <Table
        className="min-w-[44rem] table-fixed"
        heads={[
          { name: "Name", width: "w-[30%]" },
          { name: middle, width: "w-[32%]" },
          { name: "Status", width: "w-[22%]" },
          { name: "Next review", help: COLUMN_HELP.nextReview },
        ]}
      >
        {children}
      </Table>
    </section>
  );
}

interface RowProps {
  subject: Subject;
  membership: Membership | undefined;
  /** The files of all providers. */
  files: CaseFile[];
  /** The content of the second column. */
  children: ReactNode;
}

export function ProviderRow({ subject, membership: m, files, children }: RowProps) {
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
