// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { askSources } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import Link from "@/components/link";
import { MarkCells } from "@/components/marks";
import { LINE_STATES } from "@/domain/describe";
import type { Evaluation, Line } from "@/domain/evaluate/line";
import type { CaseFile, Person } from "@/domain/types";
import { LINE_STATE_HELP, STEP_HELP } from "@/guide/texts";
import { canAsk, mayRead } from "@/domain/remedy";

interface Props {
  file: CaseFile;
  state: Evaluation;
  people: Person[];
  chosen: Line;
  person: Person;
  /** The viewer is a coordinator and the file is still open. */
  works: boolean;
}

export function ItemTable({ file, state, people, chosen, person, works }: Props) {
  const caseId = file.record.id;
  const askable = state.lines.filter((line) => canAsk(line) && mayRead(person, file, line));
  return (
    <section aria-label="Items in this file" data-guide="lines" className="sheet overflow-x-auto">
      <table className="w-full text-left">
        <thead className="border-b border-line text-sm text-soft">
          <tr>
            <th data-help={STEP_HELP.items} className="px-4 py-2 font-normal">
              {state.progress.done} of {state.progress.total} items complete
            </th>
            <th data-help={STEP_HELP.read} className="w-14 px-2 py-2 text-center font-normal">
              Read
            </th>
            <th data-help={STEP_HELP.verified} className="w-24 px-2 py-2 text-center font-normal">
              Verified
            </th>
            <th data-help={STEP_HELP.reviewed} className="w-20 px-2 py-2 text-center font-normal">
              Reviewed
            </th>
          </tr>
        </thead>
        <tbody>
          {state.lines.map((line) => (
            <LineRow key={line.id} line={line} caseId={caseId} people={people} chosen={line.id === chosen.id} />
          ))}
        </tbody>
      </table>
      {works && askable.length > 1 && (
        <div className="border-t border-line px-4 py-4">
          <ActionForm action={askSources} fields={{ caseId, lineId: "" }} submit={`Check all ${askable.length} sources`} busy="Checking" />
        </div>
      )}
    </section>
  );
}

function LineRow({ line, caseId, people, chosen }: { line: Line; caseId: string; people: Person[]; chosen: boolean }) {
  const waiting = !["done", "barred"].includes(line.state);
  return (
    <tr className={`border-b border-line transition-colors last:border-0 ${chosen ? "bg-ground" : "hover:bg-ground/50"}`}>
      <th scope="row" className="p-0 font-normal">
        <Link
          href={`/cases/${caseId}?line=${encodeURIComponent(line.id)}`}
          scroll={false}
          aria-current={chosen ? "true" : undefined}
          className={`block border-l-4 px-3 py-2.5 text-ink no-underline ${chosen ? "border-teal" : "border-transparent"}`}
        >
          <span data-help={line.requirement.asks} className="font-semibold">
            {line.requirement.title}
          </span>
          {line.targetName && <span className="block text-sm text-soft">{line.targetName}</span>}
          {(waiting || line.state === "barred") && (
            <span
              data-help={LINE_STATE_HELP[line.state]}
              className={`w-fit block text-sm font-semibold ${line.state === "barred" || line.state === "settle" ? "text-flag" : "text-wait"}`}
            >
              {LINE_STATES[line.state]}
            </span>
          )}
        </Link>
      </th>
      <MarkCells line={line} people={people} />
    </tr>
  );
}
