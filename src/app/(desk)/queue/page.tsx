// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { loadFiles } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { due, fullName, nextSteps, reasonOf, what } from "@/domain/describe";
import { evaluate, openQuestions } from "@/domain/evaluate";
import type { Evaluation, Moment } from "@/domain/evaluate/line";
import { toConfirm, toDecide } from "@/domain/overview";
import { waitingDecline } from "@/domain/second-review";
import type { Person } from "@/domain/types";
import { COLUMN_HELP } from "@/guide/texts";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Work queue" };

export default async function QueuePage() {
  const { db, workspaceId, person, people, now } = await getStaffSession();
  const today = dayIn(now);
  const items: Moment[] = (await loadFiles(db, workspaceId))
    .map((file) => ({ file, state: evaluate(file, today) }))
    .sort((a, b) => (a.state.clock?.dueOn ?? "9999").localeCompare(b.state.clock?.dueOn ?? "9999"));

  // A decline between its two signatures is nobody's to decide, so it is in none of the other lists.
  const second = items.filter(({ file, state }) => waitingDecline(file, state) !== null);
  const toReview = toConfirm(person, second);
  const [heading, lists] = queueFor(person, items.filter((i) => !second.includes(i)));
  const rest: Section[] = [
    ...(toReview.length > 0 ? ([["Declines for your review", toReview, ""]] satisfies Section[]) : []),
    ...lists.slice(0, -1),
    ["Waiting for the second review of a decline", second.filter((i) => !toReview.includes(i)), ""],
    ...lists.slice(-1),
  ];
  const asked = items.filter((i) => openQuestions(i.state).some((e) => e.to === person.id) && !i.file.decision);
  const sections: Section[] = asked.length > 0 ? [["Questions for you", asked, ""], ...rest] : rest;
  return (
    <>
      <h1>{heading}</h1>
      {sections.map(([title, list, empty], i) =>
        list.length > 0 || i === 0 ? (
          <section key={title} data-guide={i === 0 ? "queue" : undefined} className="mt-8">
            <h2>{title}</h2>
            {list.length === 0 ? <p className="mt-2 text-soft">{empty}</p> : <Files items={list} people={people} />}
          </section>
        ) : null,
      )}
    </>
  );
}

type Section = [title: string, items: Moment[], empty: string];

/** The same files, sorted by what this person can do about them. */
function queueFor(person: Person, items: Moment[]): [string, Section[]] {
  const at = (...stages: Evaluation["stage"][]) => items.filter((i) => stages.includes(i.state.stage));
  if (person.role === "medical_director" || person.role === "committee_chair") {
    const mine = toDecide(person, items);
    return [
      person.role === "committee_chair" ? "Files for the committee" : "Files to approve",
      [
        ["Ready for your decision", mine, "There are no files waiting for your decision. A file appears here when all of its items are complete."],
        ["Ready for someone else to decide", at("ready").filter((i) => !mine.includes(i)), ""],
        ["In progress", at("working", "with_applicant").filter((i) => !mine.includes(i)), ""],
        ["Decided", at("decided"), ""],
      ],
    ];
  }
  if (person.role === "compliance") {
    return ["All files", [["Open", at("working", "with_applicant", "ready"), "No open files."], ["Decided", at("decided"), ""]]];
  }
  const working = at("working");
  return [
    "Work queue",
    [
      ["Your files", working.filter((i) => i.file.record.assignedTo === person.id), "There is no open work on your files."],
      ["Other coordinators' files", working.filter((i) => i.file.record.assignedTo !== person.id), ""],
      ["Waiting for the applicant", at("with_applicant"), ""],
      ["Ready for a decision", at("ready"), ""],
      ["Decided", at("decided"), ""],
    ],
  ];
}

function Files({ items, people }: { items: Moment[]; people: Person[] }) {
  return (
    <div className="sheet mt-3 overflow-x-auto">
      <table className="w-full min-w-[54rem] table-fixed text-left">
        <thead className="border-b border-line text-soft">
          <tr>
            <th className="w-[26%] px-4 py-2 font-normal">Provider</th>
            <th data-help={COLUMN_HELP.next} className="w-[21%] px-4 py-2 font-normal">
              Next
            </th>
            <th data-help={COLUMN_HELP.progress} className="w-[11%] px-4 py-2 font-normal">
              Items complete
            </th>
            <th data-help={COLUMN_HELP.deadline} className="w-[28%] px-4 py-2 font-normal">
              Deadline
            </th>
            <th data-help={COLUMN_HELP.coordinator} className="w-[14%] px-4 py-2 font-normal">
              Coordinator
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ file, state }) => (
            <tr key={file.record.id} className="border-b border-line align-top last:border-0 hover:bg-ground/50">
              <th scope="row" className="px-4 py-3 font-normal">
                <Link href={`/cases/${file.record.id}`} className="font-bold">
                  {fullName(file.record.subject)}
                </Link>
                <span className="block text-soft">
                  {what(file.record.subject)}
                  {(file.record.reason !== "initial" || file.record.follows) && `. ${reasonOf(file.record)}`}
                </span>
              </th>
              <td className="px-4 py-3">
                {nextSteps(state, waitingDecline(file, state)).map((step) => (
                  <span key={step} className="block">
                    {step}
                  </span>
                ))}
              </td>
              <td className="px-4 py-3">
                {state.progress.done} of {state.progress.total}
              </td>
              <td className="px-4 py-3">
                {state.clock ? (
                  <>
                    <span className={state.clock.daysLeft < 0 ? "font-bold text-flag" : state.clock.daysLeft <= 3 ? "font-bold text-wait" : ""}>{due(state.clock)}</span>
                    <span className="block text-soft">
                      {state.clock.label}, {longDate(state.clock.dueOn)}
                    </span>
                  </>
                ) : state.decision ? (
                  longDate(state.decision.decidedOn)
                ) : (
                  "As soon as possible"
                )}
              </td>
              <td className="px-4 py-3">{people.find((p) => p.id === file.record.assignedTo)?.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
