// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { Fragment } from "react";
import { runMonthly } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { deadlineColor } from "@/components/deadline";
import { loadFiles, loadMemberships, loadRuns, loadSubjects } from "@/db/load";
import { addDays, dayIn, daysBetween, longDate } from "@/domain/dates";
import { fullName, nextSteps } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { MONITORING_DAYS, mayRunMonitoring } from "@/domain/monitor";
import { isGroup } from "@/domain/policy";
import { opensOn, waitsForSignature } from "@/domain/review";
import { waitingDecline } from "@/domain/second-review";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Monthly monitoring" };

export default async function MonitoringPage() {
  const { db, workspaceId, person, people, now } = await getStaffSession();
  const today = dayIn(now);
  const [runs, memberships, subjects] = await Promise.all([loadRuns(db, workspaceId), loadMemberships(db, workspaceId), loadSubjects(db, workspaceId)]);
  const [latest] = runs;
  const dueOn = addDays(latest.ranOn, MONITORING_DAYS);
  const reviews = memberships.filter((m) => m.status === "active" && m.nextReviewOn && opensOn(m.nextReviewOn) <= today);
  const opened = new Map((await loadFiles(db, workspaceId)).filter((file) => !file.decision).map((file) => [file.record.subject.id, { file, state: evaluate(file, today) }]));
  const name = (id: string) => {
    const subject = subjects.get(id);
    return subject ? fullName(subject) : id;
  };

  return (
    <>
      <h1>Monthly monitoring</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        A provider&rsquo;s status can change after approval. Every 30 days, someone from compliance or a coordinator checks everyone in the network against the federal lists and the licensing boards. A new finding opens a file for staff to review. The app also opens recredentialing for providers whose current approval ends within six months.
      </p>

      <section data-guide="monthly" className="sheet mt-6 max-w-3xl p-6">
        <p className="mb-4">
          Last run {longDate(latest.ranOn)}. The next one is due by <strong className={deadlineColor(daysBetween(today, dueOn))}>{longDate(dueOn)}</strong>.
        </p>
        {mayRunMonitoring(person) ? <ActionForm action={runMonthly} fields={{}} submit="Run now" busy="Checking all sources" /> : <p className="text-soft">A coordinator or compliance can run this.</p>}
      </section>

      {runs.map((run) => {
        const found = run.results.filter((r) => r.hits.length > 0 || r.knownHits.length > 0);
        const begun = run.results.filter((r) => r.reviewId);
        return (
          <section key={run.id} className="mt-10 max-w-3xl">
            <h2>{longDate(run.ranOn)}</h2>
            <p className="text-soft">
              {run.questions} checks on {run.providers} providers, started by {people.find((p) => p.id === run.ranBy)?.name}.
            </p>
            {found.length === 0 && <p className="mt-2">No new findings.</p>}
            {begun.length > 0 && (
              <p className="mt-2">
                Opened recredentialing for{" "}
                {begun.map((r, i) => (
                  <Fragment key={r.providerId}>
                    {i > 0 && (i === begun.length - 1 ? " and " : ", ")}
                    <Link href={`/cases/${r.reviewId}`}>{name(r.providerId)}</Link>
                  </Fragment>
                ))}{" "}
                and requested signatures.
              </p>
            )}
            <ul className="mt-3 space-y-4">
              {found.map((r) => (
                <li key={r.providerId} className={`border-l-4 pl-3 ${r.hits.length ? "border-flag" : "border-stamp"}`}>
                  <h3>{name(r.providerId)}</h3>
                  {r.hits.map((hit) => (
                    <p key={hit}>{hit}</p>
                  ))}
                  {r.knownHits.map((hit) => (
                    <p key={hit}>{hit} This match was already compared and cleared, so it does not need another review.</p>
                  ))}
                  {r.caseId && <Link href={`/cases/${r.caseId}`}>Open the file</Link>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="mt-12 max-w-3xl">
        <h2>Upcoming recredentialing</h2>
        <p className="text-soft">Federal rules require recredentialing at least every three years.</p>
        <ul className="mt-3 border-t border-line">
          {reviews.map((m) => {
            const days = daysBetween(today, m.nextReviewOn!);
            const now = opened.get(m.providerId);
            return (
              <li key={m.providerId} className="grid gap-x-6 border-b border-line py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <Link href={`/network/${m.providerId}`}>{name(m.providerId)}</Link>
                {!now ? (
                  <span className="text-soft">{isGroup(subjects.get(m.providerId)!) ? "Contract review. A medical group does not have a file here" : "Opens at the next monthly run"}</span>
                ) : (
                  <Link href={`/cases/${now.file.record.id}`}>
                    {now.file.record.reason !== "recredentialing" ? "Waiting for another file to close" : waitsForSignature(now.file, now.state) ? "Waiting for their signature" : nextSteps(now.state, waitingDecline(now.file, now.state))[0]}
                  </Link>
                )}
                <span className={days < 0 ? "font-semibold text-flag" : ""}>
                  {longDate(m.nextReviewOn!)}
                  <span className={days < 0 ? "" : "text-soft"}>{days < 0 ? `, ${-days} ${days === -1 ? "day" : "days"} late` : `, in ${days} ${days === 1 ? "day" : "days"}`}</span>
                </span>
              </li>
            );
          })}
          {reviews.length === 0 && <li className="border-b border-line py-2 text-soft">None in the next six months.</li>}
        </ul>
      </section>
    </>
  );
}
