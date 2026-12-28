// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { boldDeadline } from "@/components/deadline";
import { Tick, Ticks } from "@/components/ticks";
import { loadFiles, loadMemberships, loadRuns, loadSubjects } from "@/db/load";
import { addDays, dayIn, daysBetween, longDate } from "@/domain/dates";
import { due, fullName, reasonOf, what } from "@/domain/describe";
import { plural } from "@/domain/labels";
import { evaluate } from "@/domain/evaluate";
import { MONITORING_DAYS } from "@/domain/monitor";
import { byDeadline, workLeft } from "@/domain/overview";
import type { Moment } from "@/domain/evaluate/line";
import { countInvited } from "@/server/invitations";
import { STAGE_HELP } from "@/guide/texts";
import { Thread } from "@/motion/thread";
import { getStaffSession } from "@/server/session";
import { OpenWork } from "./open-work";
import { PeopleList } from "./people-list";

export const metadata: Metadata = { title: "Overview" };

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
  const items: Moment[] = files.map((file) => ({ file, state: evaluate(file, today) })).sort(byDeadline);
  const ready = items.filter(({ state }) => state.stage === "ready");
  const checking = items.filter(({ state }) => state.stage === "working" || state.stage === "with_applicant");
  const members = memberships.filter((m) => m.status === "active").map((m) => subjects.get(m.providerId)!);
  const organizations = members.filter((s) => s.kind === "organization").length;
  const watched = new Set(members.map((s) => s.id));
  const underReview = [...checking, ...ready].filter(({ file }) => watched.has(file.record.subject.id));
  const again = underReview.length;
  const due = underReview.filter(({ file }) => file.record.reason === "recredentialing").length;
  const why = due === again ? "for recredentialing" : due === 0 ? "because of a new finding" : "for recredentialing or because of a new finding";
  const nextRun = runs[0] ? addDays(runs[0].ranOn, MONITORING_DAYS) : today;
  const monthly = { dueOn: nextRun, daysLeft: daysBetween(today, nextRun) };

  return (
    <>
      <h1>Overview</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        These are the stages a provider goes through, from the invitation or application to monthly monitoring. Each box is one item in a
        file.
      </p>

      <Thread className="mt-7">
      <ol data-guide="path" className="grid items-start gap-x-4 gap-y-8 lg:grid-cols-[1fr_2.3fr_1fr_1fr]">
        <Stage name="Invited" help={STAGE_HELP.invited} count={invited.waiting}>
          <p>
            {invited.waiting === 0 ? "There are no open invitations." : "These providers have a link but have not submitted the form yet."}
          </p>
          {invited.quiet > 0 && (
            <p className="mt-2 font-semibold text-wait">
              {invited.quiet === 1 ? "One provider has" : `${invited.quiet} providers have`} had no activity for a week. Call them to follow
              up.
            </p>
          )}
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
      </Thread>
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
        <OpenWork work={workLeft(items)} ready={ready} />
        <PeopleList people={people} person={person} items={items} monthly={monthly} owned={owned} />
      </div>
    </>
  );
}

function Stage({ name, help, count, children }: { name: string; help: string; count: number; children: ReactNode }) {
  return (
    <li>
      <h2 data-help={help} className="flex flex-col items-start gap-2.5 text-lg">
        <span className="order-2">{name}</span>{" "}
        <span data-knot className="knot">
          {count}
        </span>
      </h2>
      <div className="sheet mt-3 p-4">{children}</div>
    </li>
  );
}

/** `columns` shows the files next to each other in pairs. */
function Files({ items, empty, columns }: { items: Moment[]; empty: string; columns?: boolean }) {
  if (items.length === 0) return <p className="text-soft">{empty}</p>;
  return (
    <ul className={`grid gap-x-6 ${columns ? "sm:grid-cols-2" : ""}`}>
      {items.map(({ file: { record }, state }) => (
        <li key={record.id} className={`border-t border-line py-3 first:border-0 first:pt-0 ${columns ? "sm:nth-2:border-0 sm:nth-2:pt-0" : ""}`}>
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
                <span data-help={`${state.clock.label} by ${longDate(state.clock.dueOn)}`} className={boldDeadline(state.clock.daysLeft)}>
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
