// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import type { AuditEvent } from "@/db/load";
import type { Person } from "@/domain/types";

export const when = (at: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }).format(new Date(at));

/** The log, newest first: when, who, and what they did in plain words. */
export function History({ events, people, files }: { events: (Omit<AuditEvent, "seq" | "action" | "detail"> & { seq: number | string })[]; people: Person[]; files?: Map<string, string> }) {
  /** Applicants choose their own name, and it can be the name of someone at the plan. */
  const name = (id: string) => {
    const person = people.find((p) => p.id === id);
    return id === "system" ? "The system" : person?.role === "applicant" ? `${person.name}, applicant` : (person?.name ?? id);
  };
  return (
    <ol className="mt-3 max-w-5xl border-t border-line">
      {events.map((e) => (
        <li key={e.seq} className="grid gap-x-5 border-b border-line py-2 sm:grid-cols-[9.5rem_11rem_1fr]">
          <time dateTime={e.at} className="text-soft">
            {when(e.at)}
          </time>
          <span className="font-semibold">{name(e.actor)}</span>
          <span>
            {files && e.caseId && (
              <>
                <Link href={`/cases/${e.caseId}`}>{files.get(e.caseId) ?? e.caseId}</Link>
                {": "}
              </>
            )}
            {e.summary}
          </span>
        </li>
      ))}
    </ol>
  );
}
