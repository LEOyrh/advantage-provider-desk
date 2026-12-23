// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { askSources, readPapers, review } from "@/app/actions";
import type { AuditEvent } from "@/db/load";
import { longDate, monthName } from "@/domain/dates";
import { LINE_STATES, OUTCOME_NAMES, comesUpAgain, lineName } from "@/domain/describe";
import { unread, type Finding, type Line } from "@/domain/evaluate";
import { label, usable } from "@/domain/fields";
import { SOURCE_NAMES } from "@/domain/policy";
import type { CaseFile, Person, SourceAnswer } from "@/domain/types";
import { canAsk, canAskAgain } from "@/seed/build";
import { unreadPapers } from "@/server/papers";
import { REVIEWERS, putRight, waysOut } from "@/domain/remedy";
import { ActionForm } from "./action-form";
import { Paper } from "./paper";
import { AskColleague, Questions, Remedy, Story } from "./remedy";
import { Restricted } from "./restricted";

interface Props {
  file: CaseFile;
  line: Line;
  people: Person[];
  person: Person;
  open: boolean;
  events: AuditEvent[];
  next: { id: string; name: string } | null;
}

/** Everything behind one line: the problem if there is one and the ways to fix it, the applicant's side, the source's side, and the signature. */
export function Evidence({ file, line, people, person, open, events, next }: Props) {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const works = open && person.role === "coordinator";
  const caseId = file.record.id;
  const { requirement } = line;
  const failed = open && waysOut(file, line, name).length > 0;
  return (
    <section aria-labelledby="line-title" className="sheet">
      <header className="border-b border-line px-5 py-4">
        <h2 id="line-title">{lineName(line)}</h2>
        <p className="mt-1 max-w-[62ch] text-soft">{requirement.asks}</p>
        <details className="mt-2">
          <summary className="text-pen">Where this rule comes from</summary>
          <ul className="mt-2 space-y-2">
            {requirement.rules.map((rule) => (
              <li key={rule.text} className="max-w-[62ch]">
                {rule.text}{" "}
                <span className="text-soft">
                  {rule.cite} ({rule.strength})
                </span>
              </li>
            ))}
          </ul>
        </details>
      </header>

      <div className="divide-y divide-line [&>*]:px-5 [&>*]:py-4">
        {line.findings.map((finding) => (
          <Problem key={finding.fingerprint} finding={finding} name={name} reads={!requirement.restricted || REVIEWERS.includes(person.role)} />
        ))}
        {!line.needed && <p className="max-w-[62ch] text-soft">They say that they do without this now. The line is here because of what the source said about it.</p>}
        <Questions file={file} line={line} person={person} open={open} name={name} />
        {failed && <Remedy file={file} line={line} people={people} person={person} works={works} name={name} />}
        {(failed || putRight(file, line, name).length > 0) && <Story line={line} events={events} name={name} />}

        {line.letters.map((letter) => (
          <div key={letter.id}>
            <h3>{letter.title}</h3>
            <p className="mb-2 text-soft">Received {longDate(letter.receivedOn)}. This is what they told us. It is not proof.</p>
            <Paper document={letter} readings={[]} typed={false} />
          </div>
        ))}

        {line.documents.map((document) => {
          const readings = line.readings.filter((r) => r.documentId === document.id);
          const missing = unread(line, document);
          return (
            <div key={document.id}>
              <h3>What the document says</h3>
              <p className="text-soft">
                {document.title}, received {longDate(document.receivedOn)}
              </p>
              {works && unreadPapers(file).includes(document) && (
                <div className="mt-3">
                  <p className="mb-2 max-w-[62ch]">Nobody has read this yet. The AI did not answer when it arrived.</p>
                  <ActionForm action={readPapers} fields={{ caseId }} submit="Have the AI read it" busy="Reading" />
                </div>
              )}
              <table className="mt-3 w-full text-left">
                <thead className="sr-only">
                  <tr>
                    <th>What</th>
                    <th>Value</th>
                    <th>Words it came from</th>
                  </tr>
                </thead>
                <tbody>
                  {readings.map((r) => (
                    <tr key={r.id} className="align-baseline">
                      <th scope="row" className="w-32 py-1 pr-3 font-normal text-soft first-letter:uppercase">
                        {label(r.field)}
                      </th>
                      <td className={`py-1 pr-3 font-semibold ${usable(r) ? "" : "text-flag line-through"}`}>{pretty(r.value)}</td>
                      <td className="py-1 text-sm">
                        <q className={usable(r) ? "quoted" : ""}>{r.quote}</q>
                        {r.readBy === "person" && <span className="ml-2 text-pen">{r.reader === caseId ? "Typed" : "Read"} by {name(r.reader)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <details className="mt-3" open={missing.length > 0}>
                <summary className="text-pen">See the whole document</summary>
                <div className="mt-2">
                  <Paper document={document} readings={readings.filter((r) => r.grounded)} typed={readings.some((r) => r.reader === caseId)} />
                </div>
              </details>
            </div>
          );
        })}

        {line.source && (
          <div>
            <h3>What the source says</h3>
            <p className="text-soft">
              {SOURCE_NAMES[line.source]}
              {line.check && `, ${line.check.outcome === "down" ? "tried" : "checked"} ${longDate(line.check.checkedOn)}`}
              {line.check?.checkedBy && (line.check.method === "by_hand" ? ` by ${[line.repeat?.checkedBy, line.check.checkedBy].filter((who) => who != null).map(name).join(" and ")}` : `, asked by ${name(line.check.checkedBy)}`)}
            </p>
            {line.check?.reference && line.state !== "confirm" && !line.hidden && <p className="mt-1">How: {line.check.reference}</p>}
            <div className="mt-3">
              {requirement.restricted && line.check?.answer ? (
                <Restricted caseId={caseId} lineId={line.id} allowed={person.role !== "compliance"} />
              ) : line.check ? (
                <Said line={line} name={name} />
              ) : (
                <p className="text-soft">{`Not asked yet.${line.state === "check" ? "" : " The document side comes first."}${comesUpAgain(line) ? " Something was wrong here on an earlier file. It comes up again once the source has been asked." : ""}`}</p>
              )}
            </div>
            {works && !failed && canAsk(line) && (
              <div className="mt-4">
                <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Ask the source" busy="Asking" />
              </div>
            )}
            {works && !failed && canAskAgain(line) && (
              <div className="mt-4">
                <p className="mb-2 max-w-[62ch] text-soft">
                  {line.check!.method === "by_hand" ? "A check by hand stands in for the source. Once the source answers for itself, that answer takes its place." : "This can change before the committee meets. If it does, the committee sees both."}
                </p>
                <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Ask the source again" busy="Asking" quiet />
              </div>
            )}
          </div>
        )}

        {line.review && (
          <p>
            Reviewed by <strong className="text-pen">{name(line.review.reviewedBy)}</strong> on {longDate(line.review.reviewedOn)}.
          </p>
        )}
        {works && line.state === "review" && (
          <div>
            <h3>Do these agree?</h3>
            <p className="mt-1 mb-3 max-w-[62ch]">{question(line)}</p>
            <ActionForm action={review} fields={{ caseId, lineId: line.id, fingerprint: line.fingerprint }} submit="Mark as reviewed" busy="Signing" />
            <details className="mt-4">
              <summary className="text-pen">Not sure? Ask a colleague</summary>
              <div className="mt-3">
                <AskColleague file={file} line={line} people={people} person={person} />
              </div>
            </details>
          </div>
        )}
        {next && (
          <p>
            Next:{" "}
            <Link href={`/cases/${caseId}?line=${encodeURIComponent(next.id)}`} scroll={false} className="font-bold">
              {next.name}
            </Link>
          </p>
        )}
        {!works && open && line.state !== "done" && person.role !== "coordinator" && <p className="text-soft">Next for a coordinator: {LINE_STATES[line.state].toLowerCase()}.</p>}
      </div>
    </section>
  );
}

const pretty = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? longDate(value)
    : value.replace(/^(yes|no)$/, (word) => word[0].toUpperCase() + word.slice(1)).replace(/\b\d{4}-\d{2}\b/g, (month) => monthName(month));

function question(line: Line): string {
  if (line.documents.length > 0 && line.source) return "Compare the document with the source. Your name goes on this line, so take the look you would want someone to take.";
  if (line.documents.length > 0) return "There is no outside source for this one. Check the values above against the page itself.";
  return "Read what the source sent back and confirm it is about this provider.";
}

/** Why a Data Bank finding was settled the way it was stays with the people who may open the result. */
function Problem({ finding, name, reads }: { finding: Finding; name: (id: string) => string; reads: boolean }) {
  const { resolution } = finding;
  return (
    <div className={resolution ? "" : "border-l-4 border-l-flag"}>
      <h3 className={resolution ? "" : "text-flag"}>{finding.title}</h3>
      <p className="mt-1 max-w-[66ch]">{finding.detail}</p>
      {resolution && (
        <p className="mt-2 max-w-[66ch] border-l-4 border-pen pl-3">
          <strong>{OUTCOME_NAMES[resolution.outcome]}.</strong> {reads ? resolution.reason : "Only the people who review the file can read why."}
          {resolution.identityCheck && ` ${resolution.identityCheck}`}
          <span className="block text-pen">
            {name(resolution.resolvedBy)}, {longDate(resolution.resolvedOn)}
          </span>
        </p>
      )}
    </div>
  );
}

/** What the source said. After a check by hand it stays hidden until a second person has done the same. */
function Said({ line, name }: { line: Line; name: (id: string) => string }) {
  const { check, repeat, requirement } = line;
  if (!check?.answer) return <p className="font-semibold text-flag">No answer. That says something about the source and nothing about the provider.</p>;
  if (line.hidden) return <p>{name(check.checkedBy!)} wrote down what it shows. That stays hidden until someone else has done the same check.</p>;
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
  if (!answer.found) return <p className="font-semibold">{answer.found === undefined ? "The answer is empty." : shape === "list" ? "Not on the list." : "No record found."}</p>;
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
