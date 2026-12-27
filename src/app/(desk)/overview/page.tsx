// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { actAs } from "@/app/actions";
import { Tick, Ticks } from "@/components/ticks";
import { loadFiles, loadMemberships, loadRuns, loadSubjects } from "@/db/load";
import { addDays, dayIn, daysBetween, longDate } from "@/domain/dates";
import { due, fullName, reasonOf, what } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import type { Moment } from "@/domain/evaluate/line";
import { ROLE_DOES, ROLE_NAMES, plural } from "@/domain/labels";
import { waitsForPerson, workLeft } from "@/domain/overview";
import { countInvited } from "@/server/invitations";
import { LINE_STATE_HELP, STAGE_HELP } from "@/guide/texts";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Overview" };

/** The first page of the demo. Where every provider stands, what is left to do, and who does it. */
export default async function OverviewPage() {
  const { db, workspaceId, person, people, now, owned } = await getStaffSession();
  const today = dayIn(now);
  const [files, memberships, subjects, runs, invited] = await Promise.all([
    loadFiles(db, workspaceId),
    loadMemberships(db, workspaceId),
    loadSubjects(db, workspaceId),
    loadRuns(db, workspaceId),
    countInvited(db, workspaceId),
  ]);
  const items: Moment[] = files.map((file) => ({ file, state: evaluate(file, today) })).sort((a, b) => (a.state.clock?.dueOn ?? "9999").localeCompare(b.state.clock?.dueOn ?? "9999"));
  const ready = items.filter(({ state }) => state.stage === "ready");
  const checking = items.filter(({ state }) => state.stage === "working" || state.stage === "with_applicant");
  const members = memberships.filter((m) => m.status === "active").map((m) => subjects.get(m.providerId)!);
  const organizations = members.filter((s) => s.kind === "organization").length;
  const watched = new Set(members.map((s) => s.id));
  const underReview = [...checking, ...ready].filter(({ file }) => watched.has(file.record.subject.id));
  const again = underReview.length;
  const due = underReview.filter(({ file }) => file.record.reason === "recredentialing").length;
  const why = due === again ? "for recredentialing" : due === 0 ? "because of a new finding" : "for recredentialing or because of a new finding";
  const work = workLeft(items);
  const nextRun = runs[0] ? addDays(runs[0].ranOn, 30) : today;
  const monthly = { dueOn: nextRun, daysLeft: daysBetween(today, nextRun) };

  return (
    <>
      <h1>Overview</h1>
      <p className="mt-2 max-w-[66ch] text-soft">These are the stages a provider goes through, from the invitation or application to monthly monitoring. Each box is one item in a file.</p>

      <ol data-guide="path" className="mt-6 grid items-start gap-4 lg:grid-cols-[1fr_2.3fr_1fr_1fr]">
        <Stage name="Invited" help={STAGE_HELP.invited} count={invited.waiting}>
          <p>{invited.waiting === 0 ? "There are no open invitations." : "These providers have a link but have not submitted the form yet."}</p>
          {invited.quiet > 0 && <p className="mt-2 font-semibold text-wait">{invited.quiet === 1 ? "One provider has" : `${invited.quiet} providers have`} had no activity for a week. Call them to follow up.</p>}
        </Stage>
        <Stage name="Being checked" help={STAGE_HELP.checking} count={checking.length}>
          <Files items={checking} empty="No open files." columns />
        </Stage>
        <Stage name="Ready for a decision" help={STAGE_HELP.ready} count={ready.length}>
          <Files items={ready} empty="No files are ready. A file moves here when all of its items are complete." />
        </Stage>
        <Stage name="In the network" help={STAGE_HELP.network} count={members.length}>
          <p>
            {plural(members.length - organizations, "person", "people")} and {plural(organizations, "organization")}, checked every month.
          </p>
          {again > 0 && <p className="mt-2">{again === 1 ? "One of them has" : `${again} of them have`} an open file {why}.</p>}
          <p className="mt-2">
            <Link href="/network">See the network</Link>
          </p>
        </Stage>
      </ol>
      <p className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-soft">
        {(
          [
            ["done", "complete"],
            ["check", "not complete"],
            ["settle", "has an open issue"],
          ] as const
        ).map(([state, says]) => (
          <span key={state} className="flex items-center gap-2">
            <Tick state={state} /> {says}
          </span>
        ))}
      </p>

      <div className="mt-12 grid items-start gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <section data-guide="work">
          <h2>Open work</h2>
          {work.length === 0 ? (
            <p className="mt-2 text-soft">There is no open work.{ready.length > 0 && " All open files are waiting for a decision."}</p>
          ) : (
            <dl className="mt-3 border-t border-line">
              {work.map(({ state, name, lines, files }) => (
                <div key={state} className="border-b border-line py-2.5">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt data-help={LINE_STATE_HELP[state]} className="font-semibold">
                      {name}
                    </dt>
                    <dd className="text-soft">
                      {plural(lines, "item")} in {plural(files, "file")}
                    </dd>
                  </div>
                  <dd aria-hidden className="mt-1.5 flex flex-wrap gap-[3px]">
                    {Array.from({ length: lines }, (_, i) => (
                      <Tick key={i} state={state} />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-3">
            <Link href="/problems">Go to issues</Link>
          </p>
        </section>

        <section data-guide="people">
          <h2>People and roles</h2>
          {!owned && <p className="text-soft">In this demo you can switch to any of these people. In a real system, each person would sign in with their own account.</p>}
          <ul className="sheet mt-3 divide-y divide-line">
            {people.map((one) => {
              const waits = waitsForPerson(one, items, monthly);
              return (
                <li key={one.id} className="grid items-center gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[12.5rem_minmax(0,1fr)_6rem]">
                  <div>
                    <p className="font-bold">{one.name}</p>
                    <p className="text-sm text-soft">{ROLE_NAMES[one.role]}</p>
                  </div>
                  <div>
                    <p>{waits ?? <span className="text-soft">No open work.</span>}</p>
                    <p className="text-sm text-soft">{ROLE_DOES[one.role]}</p>
                  </div>
                  {one.id === person.id ? (
                    <p className="text-soft sm:justify-self-end">Current role</p>
                  ) : (
                    <form action={actAs} className="sm:justify-self-end">
                      <button name="person" value={one.id} aria-label={`Switch to ${one.name}`} className="btn btn-quiet px-3 py-1.5">
                        Switch
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}

function Stage({ name, help, count, children }: { name: string; help: string; count: number; children: ReactNode }) {
  return (
    <li className="sheet border-t-4 border-t-ink p-4">
      <h2 data-help={help} className="flex items-baseline justify-between gap-3 text-lg">
        {name} <span>{count}</span>
      </h2>
      <div className="mt-3">{children}</div>
    </li>
  );
}

function Files({ items, empty, columns }: { items: Moment[]; empty: string; columns?: boolean }) {
  if (items.length === 0) return <p className="text-soft">{empty}</p>;
  return (
    <ul className={`grid gap-x-6 ${columns ? "sm:grid-cols-2" : ""}`}>
      {items.map(({ file: { record }, state }) => (
        <li key={record.id} className="border-t border-line py-3">
          <Link href={`/cases/${record.id}`} className="font-bold">
            {fullName(record.subject)}
          </Link>
          <p className="text-sm text-soft">
            {what(record.subject)}
            {(record.reason !== "initial" || record.follows) && `. ${reasonOf(record)}`}
          </p>
          <div className="my-1.5">
            <Ticks state={state} />
          </div>
          <p className="text-sm">
            {state.progress.done} of {state.progress.total} complete
            {state.clock && (
              <>
                {", "}
                <span data-help={`${state.clock.label} by ${longDate(state.clock.dueOn)}`} className={state.clock.daysLeft < 0 ? "font-bold text-flag" : state.clock.daysLeft <= 3 ? "font-bold text-wait" : ""}>
                  {due(state.clock).toLowerCase()}
                </span>
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
