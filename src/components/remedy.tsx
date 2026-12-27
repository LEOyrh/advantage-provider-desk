// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { answerColleague, askApplicant, askColleague, askSources, recordHandCheck, recordReading, settle, takeBackQuestion } from "@/app/actions";
import type { AuditEvent } from "@/db/load";
import { longDate } from "@/domain/dates";
import { lineName } from "@/domain/describe";
import type { Finding, Line } from "@/domain/evaluate/line";
import { readable } from "@/domain/evaluate/readings";
import { targetNameOf } from "@/domain/evaluate/targets";
import { hint, label } from "@/domain/fields";
import { ROLE_NAMES } from "@/domain/labels";
import { CLOCK, NO_RECORD, SOURCE_NAMES, requirementOf } from "@/domain/policy";
import {
  REVIEWERS, bestToAsk, canAsk, canAskAgain, canAskColleague, canBeAsked, canRequest, mustStayIndependent, missingQuestions, lineHistory,
  resolutionSteps, type Way,
} from "@/domain/remedy";
import type { CaseFile, Escalation, Outcome, Person } from "@/domain/types";
import { ActionForm } from "./action-form";
import { when } from "./history";

interface Props {
  file: CaseFile;
  line: Line;
  people: Person[];
  person: Person;
  /** The viewer is a coordinator and the file is still open. */
  works: boolean;
  name: (id: string) => string;
}

/** The ways to resolve an item with an issue, in the order to try them, each with its form. */
export function Remedy(props: Props) {
  const { file, line, works, name } = props;
  const steps = resolutionSteps(file, line, name);
  if (steps.length === 0) return null;
  return (
    <div>
      <h3 id="ways-out">How to resolve this</h3>
      <ol aria-labelledby="ways-out" className="mt-3 space-y-3">
        {steps.map(({ way, says, stands, note }, i) => {
          const form = works ? formFor(way, props) : null;
          const heading = (
            <>
              <span className={stands === "now" ? "font-bold" : stands === "done" ? "text-soft" : ""}>{says}</span>
              {note && <span className="block text-soft">{note}</span>}
            </>
          );
          return (
            <li key={way} aria-current={stands === "now" ? "step" : undefined} className="grid grid-cols-[2rem_1fr] items-baseline">
              <span className={`font-bold ${stands === "now" ? "text-pen" : "text-soft"}`}>
                {stands === "done" ? (
                  <>
                    <span aria-hidden>✓</span>
                    <span className="sr-only">Done:</span>
                  </>
                ) : (
                  `${i + 1}.`
                )}
              </span>
              <div>
                {form ? (
                  <details open={stands === "now"}>
                    <summary>{heading}</summary>
                    <div className="mt-3 pb-2">{form}</div>
                  </details>
                ) : (
                  <p>{heading}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function formFor(way: Way, { file, line, people, person }: Props): ReactNode {
  const caseId = file.record.id;
  switch (way) {
    case "read": {
      const open = line.documents.map((document) => ({ document, fields: readable(line, document) })).filter(({ fields }) => fields.length > 0);
      return open.length === 0 ? null : open.map(({ document, fields }) => <ReadByHand key={document.id} caseId={caseId} documentId={document.id} fields={fields} />);
    }
    case "ask_source":
      return canAsk(line) || canAskAgain(line) ? <ActionForm action={askSources} fields={{ caseId, lineId: line.id }} submit="Try again" busy="Checking" quiet={line.state === "settle"} /> : null;
    case "by_hand":
      return canAsk(line) ? <CheckByHand caseId={caseId} line={line} /> : null;
    case "repeat":
      if (line.state !== "confirm") return null;
      if (!line.repeat && line.check!.checkedBy === person.id) return <p>You did the first check, so a colleague has to do this one.</p>;
      return <CheckByHand caseId={caseId} line={line} />;
    case "ask_applicant":
      return canRequest(line, file) ? <AskFor line={line} caseId={caseId} /> : null;
    case "settle": {
      const open = line.findings.filter((f) => !f.resolution && f.settledBy.length > 0);
      return open.length === 0 || line.state !== "settle" ? null : (
        <div className="space-y-6">
          {open.map((finding) => (
            <Settle key={finding.fingerprint} finding={finding} caseId={caseId} named={open.length > 1} />
          ))}
        </div>
      );
    }
    case "ask_colleague":
      if (line.escalation) return <ActionForm action={takeBackQuestion} fields={{ caseId, escalationId: line.escalation.id }} submit="Withdraw the question" busy="Withdrawing" quiet />;
      return <AskColleague file={file} line={line} people={people} person={person} />;
  }
}

const CHOICES: Record<Outcome, string> = {
  explained: "Explained and accepted",
  not_the_same_person: "Not the same person",
  same_person: "The same person. The file cannot be approved",
  accepted_alternative: "Accept this instead of the usual document",
  for_committee: "Refer to the committee",
};

function Settle({ finding, caseId, named }: { finding: Finding; caseId: string; named: boolean }) {
  return (
    <ActionForm action={settle} fields={{ caseId, findingId: finding.id, fingerprint: finding.fingerprint }} submit="Resolve and sign" busy="Signing">
      <fieldset>
        <legend className="label">{named ? `${finding.title}. What did you find?` : "What did you find?"}</legend>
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
          <input name="identityCheck" className="field" required placeholder="Compared the OIG verification page with the number on the W-9" />
          <span className="text-sm text-soft">Describe how you compared it. Do not include the number.</span>
        </label>
      )}
      <label className="block">
        <span className="label">Why?</span>
        <textarea name="reason" className="field" rows={2} required minLength={15} />
      </label>
    </ActionForm>
  );
}

function AskFor({ line, caseId }: { line: Line; caseId: string }) {
  const missing = line.state === "read" ? missingQuestions(line) : [];
  const wanted =
    line.state === "ask_applicant" ? `Please send us this: ${lineName(line)}.`
    : missing.length > 0 ? `The form you sent does not contain ${missing.length === 1 ? "this question" : "these questions"}: ${missing.map((one) => `"${one}"`).join(" and ")} Please fill in the complete form and send it again.`
    : line.state === "read" ? `We could not read this document completely: ${lineName(line)}. Please send a clear copy.`
    : (ASK_ABOUT[line.requirement.id] ?? "Please explain this in a short letter.");
  return (
    <ActionForm action={askApplicant} fields={{ caseId, line: line.id }} submit="Send the request" busy="Sending">
      <label className="block">
        <span className="sr-only">Message</span>
        <textarea name="message" className="field" rows={2} defaultValue={wanted} required minLength={15} />
      </label>
    </ActionForm>
  );
}

const ASK_ABOUT: Record<string, string> = {
  work_history: "There is a gap in your work history. Please tell us what you did during that time.",
  discipline: "A licensing board has a record that does not match your answer to question 3.3. Please explain it in a short letter.",
};

function ReadByHand({ caseId, documentId, fields }: { caseId: string; documentId: string; fields: string[] }) {
  return (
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
        <span className="label">Text in the document that shows it</span>
        <input name="quote" className="field" required />
      </label>
    </ActionForm>
  );
}

function CheckByHand({ caseId, line }: { caseId: string; line: Line }) {
  // Some documents, such as a training letter, have no number or expiry date, so the form asks only for what applies.
  const has = (part: RegExp) => line.requirement.fields.some((field) => part.test(field));
  return (
    <ActionForm action={recordHandCheck} fields={{ caseId, lineId: line.id }} submit="Record and sign" busy="Signing">
      <p className="text-soft">
        Enter what the {SOURCE_NAMES[line.source!]} shows, even if it differs from the document.
        {line.byLetter && ` If the source has no record of the facility, choose "${NO_RECORD}" and leave the other boxes empty.`}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="label">Name on the record</span>
          <input name="name" className="field" required={!line.byLetter} autoComplete="off" />
        </label>
        {has(/number|ccn/) && (
          <label>
            <span className="label">Number on the record</span>
            <input name="number" className="field" required={!line.byLetter} autoComplete="off" />
          </label>
        )}
        <label>
          <span className="label">Status</span>
          <select name="status" className="field" required defaultValue="">
            <option value="">Choose the status</option>
            {line.byLetter && <option>{NO_RECORD}</option>}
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
            <input name="expires" type="date" className="field" required={!line.byLetter} />
          </label>
        )}
      </div>
      <label className="block">
        <span className="label">How did you verify this?</span>
        <input name="reference" className="field" required minLength={10} placeholder="Phoned the board, licensing desk, 10:40 AM" />
      </label>
    </ActionForm>
  );
}

/** Asks a colleague about this item. The role most likely to know the answer is preselected. */
export function AskColleague({ file, line, people, person }: { file: CaseFile; line: Line; people: Person[]; person: Person }) {
  if (!canAskColleague(line)) return null;
  const could = people.filter((p) => canBeAsked(p, person, line) && !mustStayIndependent(p, file, people));
  return (
    <ActionForm action={askColleague} fields={{ caseId: file.record.id, lineId: line.id }} submit="Send the question" busy="Sending" quiet>
      <label className="block">
        <span className="label">Who?</span>
        <select name="to" className="field" defaultValue={could.find((p) => p.role === bestToAsk(line))?.id}>
          {could.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {ROLE_NAMES[p.role].toLowerCase()}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Your question</span>
        <textarea name="question" className="field" rows={2} required minLength={15} maxLength={500} />
      </label>
      <p className="text-soft">They have {CLOCK.colleague} days to answer. Answering counts as work on this file, so they will not be able to approve or decline this provider.</p>
    </ActionForm>
  );
}

/** The questions asked about this item and their answers. The colleague who was asked can answer here. */
export function Questions({ file, line, person, open, name }: { file: CaseFile; line: Pick<Line, "id" | "requirement">; person: Person; open: boolean; name: (id: string) => string }) {
  const asked = file.escalations.filter((e) => e.lineId === line.id && e.reply?.kind !== "taken_back");
  if (asked.length > 0 && line.requirement.restricted && !REVIEWERS.includes(person.role)) return <p>A question was asked about this result. It is visible only to people who review the file.</p>;
  return asked.map((e) => (
    <div key={e.id} className="border-l-4 border-l-pen">
      <h3>
        {name(e.askedBy)} asked {e.to === person.id ? "you" : name(e.to)}
      </h3>
      <p className="mt-1 max-w-[62ch]">
        <q>{e.question}</q>
      </p>
      {e.reply ? (
        <p className="mt-2 max-w-[62ch]">
          <q>{e.reply.says}</q>
          <span className="block text-pen">
            {name(e.reply.by)}, {longDate(e.reply.on)}
          </span>
        </p>
      ) : open && e.to === person.id ? (
        <div className="mt-3">
          <ActionForm action={answerColleague} fields={{ caseId: file.record.id, escalationId: e.id }} submit="Send my answer" busy="Sending">
            <label className="block">
              <span className="label">Your answer</span>
              <textarea name="answer" className="field" rows={3} required minLength={15} maxLength={1000} />
            </label>
            <p className="text-soft">Please answer by {longDate(e.dueOn)}. Answering counts as work on this file, so you will not be able to approve or decline this provider.</p>
          </ActionForm>
        </div>
      ) : (
        <p className="mt-1 text-soft">{open ? `No answer yet. Due ${longDate(e.dueOn)}.` : "It was not answered."}</p>
      )}
    </div>
  ));
}

/**
 * Questions about items that are no longer part of the file. They are listed here because the file can't be decided
 * while one is open.
 */
export function LeftoverQuestions({ file, leftover, person, name }: { file: CaseFile; leftover: Escalation[]; person: Person; name: (id: string) => string }) {
  return (
    <section className="sheet mt-8 space-y-5 p-6">
      <h2>Open questions about removed items</h2>
      <p className="max-w-[62ch]">These items are no longer part of the file. Before anyone can approve or decline this provider, each question has to be answered or withdrawn.</p>
      {leftover.map((e) => (
        <div key={e.id} className="space-y-3 [&>.border-l-4]:pl-4">
          <p className="font-semibold">
            {requirementOf(e.lineId).title}
            {targetNameOf(file, e.lineId) && <span className="block text-sm font-normal text-soft">{targetNameOf(file, e.lineId)}</span>}
          </p>
          <Questions file={{ ...file, escalations: [e] }} line={{ id: e.lineId, requirement: requirementOf(e.lineId) }} person={person} open name={name} />
          {person.role === "coordinator" && <ActionForm action={takeBackQuestion} fields={{ caseId: file.record.id, escalationId: e.id }} submit="Withdraw the question" busy="Withdrawing" quiet />}
        </div>
      ))}
    </section>
  );
}

/** Everything that was done about an item that had an issue, in order. */
export function Story({ line, events, name }: { line: Line; events: AuditEvent[]; name: (id: string) => string }) {
  const beats = lineHistory(line, events);
  const over = line.state === "done";
  return (
    <details open={over}>
      <summary className="font-semibold">{over ? "How this issue was resolved" : "Steps taken so far"}</summary>
      <ol className="mt-3 space-y-2">
        {beats.map((beat, i) => (
          <li key={i} className={`border-l-4 pl-3 ${beat.went === "wrong" ? "border-l-flag" : beat.went === "right" ? "border-l-pen" : "border-l-line"}`}>
            {beat.says}
            <span className="block text-sm text-soft">
              {beat.who === "system" ? "System" : name(beat.who)}, {beat.at.length === 10 ? longDate(beat.at) : when(beat.at)}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
