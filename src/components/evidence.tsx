// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { askApplicant, askSources, recordHandCheck, recordReading, review, settle } from "@/app/actions";
import { longDate, monthName } from "@/domain/dates";
import { LINE_STATES, OUTCOME_NAMES, lineName } from "@/domain/describe";
import { unread, type Finding, type Line } from "@/domain/evaluate";
import { hint, isList, label, usable } from "@/domain/fields";
import { SOURCE_NAMES } from "@/domain/policy";
import type { CaseFile, Outcome, Person, SourceAnswer } from "@/domain/types";
import { canAsk, canAskAgain } from "@/seed/build";
import { canRequest, isWaiting } from "@/server/commands";
import { ActionForm } from "./action-form";
import { Paper } from "./paper";
import { Restricted } from "./restricted";

interface Props {
  file: CaseFile;
  line: Line;
  people: Person[];
  person: Person;
  open: boolean;
  next: { id: string; name: string } | null;
}

/** Everything behind one line: the problem if there is one, the applicant's side, the source's side, and the signature. */
export function Evidence({ file, line, people, person, open, next }: Props) {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const works = open && person.role === "coordinator";
  const caseId = file.record.id;
  const { requirement } = line;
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
          <Problem key={finding.fingerprint} finding={finding} caseId={caseId} works={works && line.state === "settle"} name={name} />
        ))}

        {works && canRequest(line, file) && <AskFor line={line} caseId={caseId} />}
        {isWaiting(file, line) && <p className="font-semibold text-wait">Asked for. Waiting for the applicant to send it.</p>}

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
          const byHand = missing.filter((field) => !isList(field));
          return (
            <div key={document.id}>
              <h3>What the document says</h3>
              <p className="text-soft">
                {document.title}, received {longDate(document.receivedOn)}
              </p>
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
              {works && byHand.length > 0 && <ReadByHand caseId={caseId} documentId={document.id} fields={byHand} />}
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
              {line.check?.checkedBy && (line.check.method === "by_hand" ? ` by ${name(line.check.checkedBy)}` : `, asked by ${name(line.check.checkedBy)}`)}
            </p>
            {line.check?.reference && <p className="mt-1">How: {line.check.reference}</p>}
            <div className="mt-3">
              {requirement.restricted && line.check?.answer ? (
                <Restricted caseId={caseId} lineId={line.id} allowed={person.role !== "compliance"} />
              ) : line.check?.answer ? (
                <Answer answer={line.check.answer} shape={requirement.shape} />
              ) : line.check ? (
                <p className="font-semibold text-flag">No answer. That says something about the source and nothing about the provider.</p>
              ) : (
                <p className="text-soft">{line.state === "check" ? "Not asked yet." : "Not asked yet. The document side comes first."}</p>
              )}
            </div>
            {works && canAsk(line) && (
              <div className="mt-4 space-y-4">
                <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit={line.check ? "Ask again" : "Ask the source"} busy="Asking" />
                {requirement.shape === "credential" && line.check && <CheckByHand caseId={caseId} line={line} />}
              </div>
            )}
            {works && canAskAgain(line) && (
              <div className="mt-4">
                <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Ask again" busy="Asking" quiet />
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

function Problem({ finding, caseId, works, name }: { finding: Finding; caseId: string; works: boolean; name: (id: string) => string }) {
  const { resolution } = finding;
  return (
    <div className={resolution ? "" : "border-l-4 border-l-flag"}>
      <h3 className={resolution ? "" : "text-flag"}>{finding.title}</h3>
      <p className="mt-1 max-w-[66ch]">{finding.detail}</p>
      {resolution ? (
        <p className="mt-2 max-w-[66ch] border-l-4 border-pen pl-3">
          <strong>{OUTCOME_NAMES[resolution.outcome]}.</strong> {resolution.reason}
          {resolution.identityCheck && ` ${resolution.identityCheck}`}
          <span className="block text-pen">
            {name(resolution.resolvedBy)}, {longDate(resolution.resolvedOn)}
          </span>
        </p>
      ) : (
        works &&
        finding.settledBy.length > 0 && (
          <details className="mt-3" open={finding.settledBy.length > 0 && finding.kind === "possible_match"}>
            <summary className="font-semibold text-pen">Settle this</summary>
            <div className="mt-3">
              <ActionForm action={settle} fields={{ caseId, findingId: finding.id, fingerprint: finding.fingerprint }} submit="Settle and sign" busy="Signing">
                <fieldset>
                  <legend className="label">What did you find?</legend>
                  {finding.settledBy.map((outcome) => (
                    <label key={outcome} className="flex items-baseline gap-2 py-0.5">
                      <input type="radio" name="outcome" value={outcome} required defaultChecked={finding.settledBy.length === 1} />
                      <span>{CHOICES[outcome]}</span>
                    </label>
                  ))}
                </fieldset>
                {finding.kind === "possible_match" && (
                  <label className="block">
                    <span className="label">How did you compare the Social Security number?</span>
                    <input name="identityCheck" className="field" required placeholder="OIG verify page, compared with the number on the W-9" />
                    <span className="text-sm text-soft">Say how. Leave the number itself out.</span>
                  </label>
                )}
                <label className="block">
                  <span className="label">Why?</span>
                  <textarea name="reason" className="field" rows={2} required minLength={15} />
                </label>
              </ActionForm>
            </div>
          </details>
        )
      )}
    </div>
  );
}

const CHOICES: Record<Outcome, string> = {
  explained: "It is explained, and it changes nothing",
  not_the_same_person: "Not the same person",
  same_person: "The same person. This rules out approval",
  accepted_alternative: "Accept this in place of the usual proof",
  for_committee: "Leave it for the committee to weigh",
};

function AskFor({ line, caseId }: { line: Line; caseId: string }) {
  const wanted =
    line.state === "ask_applicant" ? `Please send us this: ${lineName(line)}.`
    : line.state === "read" ? `We could not read all of this: ${lineName(line)}. Please send a clear copy.`
    : (ASK_ABOUT[line.requirement.id] ?? "Please explain this in a short letter.");
  return (
    <div>
      <h3>{line.state === "settle" ? "Ask the applicant to explain" : "Ask the applicant for it"}</h3>
      <div className="mt-2">
        <ActionForm action={askApplicant} fields={{ caseId, line: line.id }} submit="Send the request" busy="Sending" quiet={line.state !== "ask_applicant"}>
          <label className="block">
            <span className="sr-only">Message</span>
            <textarea name="message" className="field" rows={2} defaultValue={wanted} required minLength={15} />
          </label>
        </ActionForm>
      </div>
    </div>
  );
}

const ASK_ABOUT: Record<string, string> = {
  work_history: "There is a gap in your work history. Please tell us what you did in that time.",
  discipline: "A licensing board has a record that does not match your answer to question 3.3. Please explain it in a short letter.",
};

function ReadByHand({ caseId, documentId, fields }: { caseId: string; documentId: string; fields: string[] }) {
  return (
    <div className="mt-4 rounded-[3px] border border-line bg-ground/50 p-4">
      <p className="mb-3 font-semibold">Read it yourself</p>
      <ActionForm action={recordReading} fields={{ caseId, documentId, ...(fields.length === 1 ? { field: fields[0] } : {}) }} submit="Save my reading" busy="Saving">
        {fields.length > 1 && (
          <label className="block">
            <span className="label">Which value?</span>
            <select name="field" className="field">
              {fields.map((field) => (
                <option key={field} value={field}>
                  {label(field)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="label first-letter:uppercase">{fields.length === 1 ? label(fields[0]) : "Value"}</span>
          <input name="value" className="field" required />
          <span className="block text-sm text-soft">{[...new Set(fields.map(hint))].join(" ")}</span>
        </label>
        <label className="block">
          <span className="label">The words in the document that show it</span>
          <input name="quote" className="field" required />
        </label>
      </ActionForm>
    </div>
  );
}

function CheckByHand({ caseId, line }: { caseId: string; line: Line }) {
  // A training letter has no number and never ends, so the form does not ask for either.
  const has = (part: RegExp) => line.requirement.fields.some((field) => part.test(field));
  return (
    <details>
      <summary className="font-semibold text-pen">Check it by hand</summary>
      <div className="mt-3">
        <ActionForm action={recordHandCheck} fields={{ caseId, lineId: line.id }} submit="Record and sign" busy="Signing">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Name on the record</span>
              <input name="name" className="field" required autoComplete="off" />
            </label>
            {has(/number|ccn/) && (
              <label>
                <span className="label">Number on the record</span>
                <input name="number" className="field" required autoComplete="off" />
              </label>
            )}
            <label>
              <span className="label">Status</span>
              <select name="status" className="field">
                <option>Active</option>
                <option>On probation</option>
                <option>Inactive</option>
                <option>Suspended</option>
                <option>Revoked</option>
              </select>
            </label>
            {has(/expires/) && (
              <label>
                <span className="label">Expires</span>
                <input name="expires" type="date" className="field" required />
              </label>
            )}
          </div>
          <label className="block">
            <span className="label">How did you check?</span>
            <input name="reference" className="field" required minLength={10} placeholder="Phoned the board, licensing desk, 10:40 AM" />
          </label>
        </ActionForm>
      </div>
    </details>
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
