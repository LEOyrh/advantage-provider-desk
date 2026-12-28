// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { boldDeadline } from "@/components/deadline";
import Link from "@/components/link";
import { Table } from "@/components/table";
import { Ticks } from "@/components/ticks";
import { loadFiles } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { isDecider } from "@/domain/decide";
import { due, fullName, nextSteps, reasonOf, what } from "@/domain/describe";
import { evaluate, openQuestions } from "@/domain/evaluate";
import type { Evaluation, Moment } from "@/domain/evaluate/line";
import { byDeadline, toConfirm, toDecide } from "@/domain/overview";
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
    .sort(byDeadline);

  // A decline waiting for its second signature can't be decided by anyone else, so it is left out of the other lists.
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

function queueFor(person: Person, items: Moment[]): [string, Section[]] {
  const at = (...stages: Evaluation["stage"][]) => items.filter((i) => stages.includes(i.state.stage));
  if (isDecider(person)) {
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
    <Table
      className="min-w-[54rem] table-fixed"
      heads={[
        { name: "Provider", width: "w-[23%]" },
        { name: "Next", width: "w-[20%]", help: COLUMN_HELP.next },
        { name: "Items complete", width: "w-[19%]", help: COLUMN_HELP.progress },
        { name: "Deadline", width: "w-[25%]", help: COLUMN_HELP.deadline },
        { name: "Coordinator", width: "w-[13%]", help: COLUMN_HELP.coordinator },
      ]}
    >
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
            <span className="mb-1.5 block">
              {state.progress.done} of {state.progress.total}
            </span>
            <Ticks state={state} />
          </td>
          <td className="px-4 py-3">
            {state.clock ? (
              <>
                <span className={boldDeadline(state.clock.daysLeft)}>{due(state.clock)}</span>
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
    </Table>
  );
}
