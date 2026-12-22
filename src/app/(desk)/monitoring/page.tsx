// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { runMonthly } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { loadMemberships, loadRuns, loadSubjects } from "@/db/load";
import { addDays, daysBetween, longDate } from "@/domain/dates";
import { fullName } from "@/domain/describe";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Monthly check" };

export default async function MonitoringPage() {
  const { db, workspaceId, person, people, now } = await getStaffSession();
  const today = now.toISOString().slice(0, 10);
  const [runs, memberships, subjects] = await Promise.all([loadRuns(db, workspaceId), loadMemberships(db, workspaceId), loadSubjects(db, workspaceId)]);
  const [latest] = runs;
  const dueOn = addDays(latest.ranOn, 30);
  const left = daysBetween(today, dueOn);
  const mayRun = person.role === "coordinator" || person.role === "compliance";
  const reviews = memberships.filter((m) => m.status === "active" && m.nextReviewOn && daysBetween(today, m.nextReviewOn) <= 180);
  const name = (id: string) => {
    const subject = subjects.get(id);
    return subject ? fullName(subject) : id;
  };

  return (
    <>
      <h1>Monthly check</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        Approval is a moment, and things change after it. Every 30 days the system asks the exclusion lists, the Preclusion List and the licensing boards about
        everyone in the network. Anything new opens a file for a person to look at.
      </p>

      <section className="sheet mt-6 max-w-3xl p-6">
        <p className="mb-4">
          Last run {longDate(latest.ranOn)}. The next one is due by <strong className={left < 0 ? "text-flag" : left <= 3 ? "text-wait" : ""}>{longDate(dueOn)}</strong>.
        </p>
        {mayRun ? <ActionForm action={runMonthly} fields={{}} submit="Run it now" busy="Asking every source" /> : <p className="text-soft">A coordinator or compliance runs this.</p>}
      </section>

      {runs.map((run) => {
        const found = run.results.filter((r) => r.hits.length > 0 || r.knownHits.length > 0);
        return (
          <section key={run.id} className="mt-10 max-w-3xl">
            <h2>{longDate(run.ranOn)}</h2>
            <p className="text-soft">
              {run.questions} questions about {run.providers} providers, started by {people.find((p) => p.id === run.ranBy)?.name}.
            </p>
            {found.length === 0 && <p className="mt-2">Nothing new.</p>}
            <ul className="mt-3 space-y-4">
              {found.map((r) => (
                <li key={r.providerId} className={`border-l-4 pl-3 ${r.hits.length ? "border-flag" : "border-stamp"}`}>
                  <h3>{name(r.providerId)}</h3>
                  {r.hits.map((hit) => (
                    <p key={hit}>{hit}</p>
                  ))}
                  {r.knownHits.map((hit) => (
                    <p key={hit}>{hit} It is the same listing someone already compared and cleared, so nobody has to do it again.</p>
                  ))}
                  {r.caseId && <Link href={`/cases/${r.caseId}`}>Open the file</Link>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="mt-12 max-w-3xl">
        <h2>Full reviews coming up</h2>
        <p className="text-soft">Federal rules ask for one at least every three years.</p>
        <ul className="mt-3 border-t border-line">
          {reviews.map((m) => (
            <li key={m.providerId} className="flex justify-between gap-4 border-b border-line py-2">
              <Link href={`/network/${m.providerId}`}>{name(m.providerId)}</Link>
              <span>
                {longDate(m.nextReviewOn!)}
                <span className="text-soft">, in {daysBetween(today, m.nextReviewOn!)} days</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
