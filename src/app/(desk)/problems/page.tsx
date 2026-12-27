// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { nameIn } from "@/components/people";
import { Table } from "@/components/table";
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { LINE_STATES, fullName, lineName } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { isResponsibleFor, describeHowResolved, resolutionSteps } from "@/domain/remedy";
import type { CaseFile } from "@/domain/types";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Issues" };

interface Item {
  file: CaseFile;
  line: Line;
}

/** Every line that failed, on every file: what is wrong, what to do next, and how the ones that pass now were put right. */
export default async function ProblemsPage() {
  const { db, workspaceId, person, people, now } = await getStaffSession("open the issues");
  const name = nameIn(people);
  const items: Item[] = (await loadFiles(db, workspaceId)).flatMap((file) => evaluate(file, dayIn(now)).lines.map((line) => ({ file, line })));
  const open = items.filter(({ file, line }) => !file.decision && resolutionSteps(file, line, name).length > 0);
  const mine = open.filter(({ file, line }) => isResponsibleFor(person, file, line, people));
  const others = open.filter((item) => !mine.includes(item));
  const fixed = items.filter(({ file, line }) => line.state === "done" && describeHowResolved(file, line, name).length > 0);

  return (
    <>
      <h1>Issues</h1>
      <p className="mt-2 max-w-[62ch] text-soft">A file cannot be approved while it has an open issue. Each issue below shows the next step to resolve it.</p>

      <section data-guide="problems" className="mt-8">
        <h2>Assigned to you</h2>
        {mine.length === 0 ? <p className="mt-2 text-soft">You have no open issues.</p> : <Open items={mine} name={name} you={person.id} />}
      </section>
      {others.length > 0 && (
        <section className="mt-10">
          <h2>Waiting for others</h2>
          <Open items={others} name={name} you={person.id} whose />
        </section>
      )}
      {fixed.length > 0 && (
        <section className="mt-10">
          <h2>Resolved</h2>
          <p className="mt-2 max-w-[62ch] text-soft">These items had an issue that has been resolved.</p>
          <ul className="sheet mt-3 divide-y divide-line">
            {fixed.map(({ file, line }) => (
              <li key={`${file.record.id} ${line.id}`} className="grid gap-x-6 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
                <Where file={file} line={line} />
                <p>{describeHowResolved(file, line, name).join(" ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Where({ file, line, whose }: Item & { whose?: string }) {
  return (
    <p>
      <Link href={`/cases/${file.record.id}?line=${encodeURIComponent(line.id)}`} className="font-bold">
        {fullName(file.record.subject)}
      </Link>
      <span className="block text-soft">{lineName(line)}</span>
      {whose && <span className="block text-soft">{whose} is assigned to this file.</span>}
    </p>
  );
}

function Open({ items, name, you, whose }: { items: Item[]; name: (id: string) => string; you: string; whose?: boolean }) {
  return (
    <Table
      className="min-w-[52rem] table-fixed"
      heads={[
        { name: "Provider and item", width: "w-[26%]" },
        { name: "Issue", width: "w-[34%]" },
        { name: "Next step", width: "w-[40%]" },
      ]}
    >
      {items.map(({ file, line }) => {
        const now = resolutionSteps(file, line, name).find((step) => step.stands === "now")!;
        const asked = line.escalation?.to === you;
        return (
          <tr key={`${file.record.id} ${line.id}`} className="border-b border-line align-top last:border-0 hover:bg-ground/50">
            <th scope="row" className="px-4 py-3 font-normal">
              <Where file={file} line={line} whose={whose && file.record.assignedTo !== you ? name(file.record.assignedTo) : undefined} />
            </th>
            <td className="px-4 py-3">
              {line.findings.filter((f) => !f.resolution).map((f) => (
                <span key={f.id} className="block">
                  {f.title}
                </span>
              ))}
              {line.findings.every((f) => f.resolution) && LINE_STATES[line.state]}
            </td>
            <td className="px-4 py-3">
              <span className="font-semibold">{asked ? `Answer ${name(line.escalation!.askedBy)}'s question` : now.says}</span>
              {!asked && now.note && <span className="block text-soft">{now.note}</span>}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
