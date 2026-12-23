// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { actAs } from "@/app/actions";
import { Tick, Ticks } from "@/components/ticks";
import { loadFiles, loadMemberships, loadRuns, loadSubjects } from "@/db/load";
import { addDays, dayIn, daysBetween, longDate } from "@/domain/dates";
import { ROLE_DOES, ROLE_NAMES, due, fullName, plural, reasonOf, what } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { waitsForPerson, workLeft, type Item } from "@/domain/overview";
import { countInvited } from "@/server/invitations";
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
  const items: Item[] = files.map((file) => ({ file, state: evaluate(file, today) })).sort((a, b) => (a.state.clock?.dueOn ?? "9999").localeCompare(b.state.clock?.dueOn ?? "9999"));
  const ready = items.filter(({ state }) => state.stage === "ready");
  const checking = items.filter(({ state }) => state.stage === "working" || state.stage === "with_applicant");
  const members = memberships.filter((m) => m.status === "active").map((m) => subjects.get(m.providerId)!);
  const organizations = members.filter((s) => s.kind === "organization").length;
  const watched = new Set(members.map((s) => s.id));
  const again = [...checking, ...ready].filter(({ file }) => watched.has(file.record.subject.id)).length;
  const work = workLeft(items);
  const nextRun = runs[0] ? addDays(runs[0].ranOn, 30) : today;
  const monthly = { dueOn: nextRun, daysLeft: daysBetween(today, nextRun) };

  return (
    <>
      <h1>Overview</h1>
      <p className="mt-2 max-w-[66ch] text-soft">Every provider on the way in, from the invitation to the monthly check after the yes. Each box is one line of a file.</p>

      <ol data-guide="path" className="mt-6 grid items-start gap-4 lg:grid-cols-[1fr_2.3fr_1fr_1fr]">
        <Stage name="Invited" count={invited.waiting}>
          <p>{invited.waiting === 0 ? "Nobody is filling in the form right now." : "They have a link and have not sent the form yet."}</p>
          {invited.quiet > 0 && <p className="mt-2 font-semibold text-wait">{invited.quiet === 1 ? "One has" : `${invited.quiet} have`} been quiet for a week. Somebody should call.</p>}
        </Stage>
        <Stage name="Being checked" count={checking.length}>
          <Files items={checking} empty="No open files." columns />
        </Stage>
        <Stage name="Ready for a decision" count={ready.length}>
          <Files items={ready} empty="Nothing is ready. A file comes here once every line is done." />
        </Stage>
        <Stage name="In the network" count={members.length}>
          <p>
            {plural(members.length - organizations, "person", "people")} and {plural(organizations, "organization")}. Asked about every month.
          </p>
          {again > 0 && <p className="mt-2">{again === 1 ? "One of them has" : `${again} of them have`} an open file, because something came up or the full review is due.</p>}
          <p className="mt-2">
            <Link href="/network">See the network</Link>
          </p>
        </Stage>
      </ol>
      <p className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-soft">
        {(
          [
            ["done", "done"],
            ["check", "still to do"],
            ["settle", "something does not match"],
          ] as const
        ).map(([state, says]) => (
          <span key={state} className="flex items-center gap-2">
            <Tick state={state} /> {says}
          </span>
        ))}
      </p>

      <div className="mt-12 grid items-start gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <section data-guide="work">
          <h2>What is left to do</h2>
          {work.length === 0 ? (
            <p className="mt-2 text-soft">Nothing. Every open file is waiting for a decision.</p>
          ) : (
            <dl className="mt-3 border-t border-line">
              {work.map(({ state, name, lines, files }) => (
                <div key={state} className="border-b border-line py-2.5">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="font-semibold">{name}</dt>
                    <dd className="text-soft">
                      {plural(lines, "line")} in {plural(files, "file")}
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
            <Link href="/problems">Go to the problems</Link>
          </p>
        </section>

        <section data-guide="people">
          <h2>Who does it</h2>
          {!owned && <p className="text-soft">In this demo you can be any of them. In a real one, each signs in as themselves.</p>}
          <ul className="sheet mt-3 divide-y divide-line">
            {people.map((one) => {
              const waits = waitsForPerson(one, items, monthly);
              return (
                <li key={one.id} className="grid items-center gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <div>
                    <p className="font-bold">{one.name}</p>
                    <p className="text-sm text-soft">{ROLE_NAMES[one.role]}</p>
                  </div>
                  <div>
                    <p>{waits ?? <span className="text-soft">Nothing waits for them.</span>}</p>
                    <p className="text-sm text-soft">{ROLE_DOES[one.role]}</p>
                  </div>
                  {one.id === person.id ? (
                    <p className="min-w-24 text-soft">This is you</p>
                  ) : (
                    <form action={actAs} className="min-w-24">
                      <button name="person" value={one.id} className="btn btn-quiet px-3 py-1.5">
                        Be {firstName(one.name)}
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

/** "Dr. Brandt" from "Dr. Helen Brandt", and "Nora" from "Nora Pell". */
const firstName = (name: string) => (name.startsWith("Dr. ") ? `Dr. ${name.split(" ").at(-1)}` : name.split(" ")[0]);

function Stage({ name, count, children }: { name: string; count: number; children: ReactNode }) {
  return (
    <li className="sheet border-t-4 border-t-ink p-4">
      <h2 className="flex items-baseline justify-between gap-3 text-lg">
        {name} <span>{count}</span>
      </h2>
      <div className="mt-3">{children}</div>
    </li>
  );
}

function Files({ items, empty, columns }: { items: Item[]; empty: string; columns?: boolean }) {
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
            {state.progress.done} of {state.progress.total} done
            {state.clock && (
              <>
                {", "}
                <span title={`${state.clock.label} by ${longDate(state.clock.dueOn)}`} className={state.clock.daysLeft < 0 ? "font-bold text-flag" : state.clock.daysLeft <= 3 ? "font-bold text-wait" : ""}>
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
