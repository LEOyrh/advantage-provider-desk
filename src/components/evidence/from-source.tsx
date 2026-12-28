// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { askSources } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { WRONG_BEFORE, comesUpAgain } from "@/domain/describe";
import type { Line } from "@/domain/evaluate/line";
import { SOURCE_NAMES } from "@/domain/policy";
import type { Person, SourceAnswer, SourceId } from "@/domain/types";
import { canAsk, canAskAgain } from "@/domain/remedy";
import { ActionForm } from "../action-form";
import { Restricted } from "../restricted";

interface Props {
  caseId: string;
  line: Line;
  source: SourceId;
  person: Person;
  /** False if the source's result is a Data Bank report that this person may not open. */
  reads: boolean;
  /**
   * True for a coordinator on an open file, unless the item has an issue with its own steps for checking the source.
   */
  mayCheck: boolean;
  name: (id: string) => string;
}

export function FromSource({ caseId, line, source, person, reads, mayCheck, name }: Props) {
  const { requirement } = line;
  return (
    <div>
      <h3>From the source</h3>
      <p className="text-soft">
        {SOURCE_NAMES[source]}
        {line.check && `, ${line.check.outcome === "down" ? "tried" : "checked"} ${longDate(line.check.checkedOn)}`}
        {line.check?.checkedBy &&
          (line.check.method === "by_hand"
            ? ` by ${[line.repeat?.checkedBy, line.check.checkedBy].filter((who) => who != null).map(name).join(" and ")}`
            : `, requested by ${name(line.check.checkedBy)}`)}
      </p>
      {line.check?.reference && line.state !== "confirm" && !line.hidden && <p className="mt-1">Method: {line.check.reference}</p>}
      <div className="mt-3">
        {requirement.restricted && line.check?.answer ? (
          <Restricted caseId={caseId} lineId={line.id} role={person.role} allowed={reads} />
        ) : line.check ? (
          <Said line={line} name={name} />
        ) : (
          <p className="text-soft">{`Not checked yet.${!reads ? " Only the coordinator who is assigned to this file can request this result." : line.state === "check" ? "" : " The document has to be complete first."}`}</p>
        )}
        {comesUpAgain(line) && <p className="mt-1 text-soft">{WRONG_BEFORE}</p>}
      </div>
      {mayCheck && canAsk(line) && (
        <div className="mt-4">
          <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Check the source" busy="Checking" />
        </div>
      )}
      {mayCheck && canAskAgain(line) && (
        <div className="mt-4">
          <p className="mb-2 max-w-[62ch] text-soft">
            {line.check!.method === "by_hand"
              ? "A manual check is used until the source responds. The source's own result then replaces it."
              : "This can change before the committee meets. If it does, the committee will see both results."}
          </p>
          <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Check the source again" busy="Checking" quiet />
        </div>
      )}
    </div>
  );
}

/** The recorded result. A manual result stays hidden until a second person has done the same check. */
function Said({ line, name }: { line: Line; name: (id: string) => string }) {
  const { check, repeat, requirement } = line;
  if (!check?.answer) return <p className="font-semibold text-flag">The source did not respond. This does not reflect on the provider.</p>;
  if (line.hidden) return <p>{name(check.checkedBy!)} recorded the result. It is hidden until a second person has done the same check.</p>;
  if (line.state !== "confirm" || !repeat?.answer) return <Answer answer={check.answer} shape={requirement.shape} />;
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {[repeat, check].map((one) => (
        <div key={one.id}>
          <p className="font-semibold">{name(one.checkedBy!)}</p>
          <p className="text-soft">{one.reference}</p>
          <Answer answer={one.answer!} shape={requirement.shape} />
        </div>
      ))}
    </div>
  );
}

function Answer({ answer, shape }: { answer: SourceAnswer; shape: string }) {
  if (!answer.found) {
    const says = answer.found === undefined ? "The result is empty." : shape === "list" ? "Not on the list." : "No record found.";
    return <p className="font-semibold">{says}</p>;
  }
  const rows: [string, string | undefined][] = [
    ["Name", answer.name],
    ["Number", answer.number],
    ["Status", answer.status],
    ["Expires", answer.expires && longDate(answer.expires)],
    ["Note", answer.detail],
  ];
  return (
    <>
      <dl>
        {rows
          .filter(([, value]) => value)
          .map(([what, value]) => (
            <div key={what} className="flex gap-3 py-1">
              <dt className="w-32 shrink-0 text-soft">{what}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
      </dl>
      {shape === "discipline" && answer.actions?.length === 0 && <p className="mt-1 font-semibold">No action in any state.</p>}
      {answer.actions?.map((a) => (
        <p key={a.on + a.text} className="mt-2 border-l-4 border-flag pl-3">
          <strong>{longDate(a.on)}</strong>: {a.text}
        </p>
      ))}
      {answer.matches?.map((m) => (
        <p key={m.text} className="mt-1 border-l-4 border-flag pl-3">
          <strong>{m.name}</strong>: {m.text}
        </p>
      ))}
    </>
  );
}
