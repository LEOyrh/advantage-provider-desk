// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { Fragment } from "react";
import { askSources } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ApplicantView } from "@/components/applicant";
import { DecisionForm } from "@/components/decision";
import { Evidence } from "@/components/evidence";
import { LeftoverQuestions } from "@/components/remedy";
import { Follow } from "@/components/follow";
import { History } from "@/components/history";
import { WhoWasTold } from "@/components/notices";
import { MarkCells } from "@/components/marks";
import { EndedDeclines, WaitingDecline } from "@/components/proposed";
import { SignedDecision } from "@/components/signed";
import { loadAudit, loadChanges, loadFiles } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { canCheckFairness, cannotDecide } from "@/domain/decide";
import { LINE_STATES, due, fullName, lineName, reasonOf, routeWords, what } from "@/domain/describe";
import { evaluate, needsCommittee, peopleWhoWorkedOn } from "@/domain/evaluate";
import type { Evaluation, Line } from "@/domain/evaluate/line";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { canAsk, waitsFor } from "@/domain/remedy";
import { reviewStatement, waitsForSignature } from "@/domain/review";
import { waitingDecline } from "@/domain/second-review";
import type { Person, ProposedDecline } from "@/domain/types";
import { COLUMN_HELP, LINE_STATE_HELP, STEP_HELP } from "@/guide/texts";
import { noteLook } from "@/server/access";
import { trialPassword } from "@/server/accounts";
import { membershipOf, otherFiles, whyNotAgain } from "@/server/again";
import { formOn, startOf } from "@/server/carry";
import { againMark, reviewMark } from "@/server/sign-review";
import { currentAccount, getDesk } from "@/server/desk";
import { loadToldAbout } from "@/server/notices";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "File" };

export default async function CasePage({ params, searchParams }: PageProps<"/cases/[id]">) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, getSession()]);
  const { db, workspaceId, person, people, now, owned } = session;
  if (person.role === "recruiter" || (person.role === "applicant" && person.caseId !== id)) {
    await noteLook(session, "refused", id, "Tried to open a file they do not have access to.");
    redirect(person.role === "recruiter" ? "/invitations" : `/cases/${person.caseId}`);
  }

  const [file] = await loadFiles(db, workspaceId, id);
  if (!file) notFound();
  // Before the page is made. If this cannot be written down, nobody gets to see the file.
  await noteLook(session, "opened", id, "Opened the file.");
  const today = dayIn(now);
  const state = evaluate(file, today);
  const others = await otherFiles(db, workspaceId, file.record);
  if (person.role === "applicant") {
    const member = await membershipOf(db, workspaceId, file.record.subject.id);
    const waits = waitsForSignature(file, state);
    const start = file.decision || waits ? await startOf(db, workspaceId, file) : null;
    const account = owned ? await currentAccount() : null;
    const next = others.find((one) => one.follows === id);
    const { subject, dueOn } = file.record;
    const password = account ? trialPassword((await getDesk()).secret, account) : ("not asked" as const);
    const { says, agrees } = reviewStatement(subject.kind === "organization", formOn(file) !== null);
    return (
      <ApplicantView
        file={file}
        state={state}
        owned={owned}
        since={{ endedOn: member?.endedOn ?? null, appliedAgainOn: next?.receivedOn ?? null }}
        again={
          start && whyNotAgain(file, start.files, member) === null
            ? { known: start.known, before: start.before, today, signer: person.name, shown: againMark(start.known, start.before), password }
            : null
        }
        review={start && dueOn && waits ? { known: start.known, before: start.before, dueOn, today, signer: subject.name, says, agrees, shown: reviewMark(start.known, start.before), password } : null}
      />
    );
  }

  const { subject, reason, receivedOn } = file.record;
  const chosen = state.lines.find((line) => line.id === query.line) ?? state.lines.find((line) => line.escalation?.to === person.id) ?? state.lines.find((line) => needs(person, line)) ?? state.lines[0];
  // Once a line is finished, offer the next one that needs this person.
  const next = person.role === "coordinator" && !needs(person, chosen) ? (state.lines.find((line) => needs(person, line)) ?? null) : null;
  const askable = state.lines.filter(canAsk);
  const worked = peopleWhoWorkedOn(file);
  const proposed = waitingDecline(file, state);
  const refusal = cannotDecide(state, person, worked, proposed);
  const decides = person.role === "medical_director" || person.role === "committee_chair";
  const [events, told, changes] = await Promise.all([loadAudit(db, workspaceId, id), loadToldAbout(db, workspaceId, id), file.decision ? loadChanges(db, workspaceId, 100, id) : []]);

  return (
    <>
      <p className="text-soft">
        {reasonOf(file.record)}, {reason === "monitoring" || waitsForSignature(file, state) ? "opened" : "received"} {longDate(receivedOn)}
      </p>
      <h1 className="mt-1">
        <Link href={`/network/${subject.id}`} className="text-ink no-underline hover:underline">
          {fullName(subject)}
        </Link>
      </h1>
      <p className="mt-1 text-lg text-soft">
        {what(subject)} at {subject.locations.map((l) => l.name).join(" and ")}
      </p>

      {others.length > 0 && (
        <p className="mt-2">
          Other files for this provider:{" "}
          {others.map((one, i) => (
            <Fragment key={one.id}>
              {i > 0 && ", "}
              <Link href={`/cases/${one.id}`}>
                {reasonOf(one).toLowerCase()} of {longDate(one.receivedOn)}
              </Link>{" "}
              ({one.outcome ? `${one.outcome} ${longDate(one.decidedOn!)}` : "open"})
            </Fragment>
          ))}
          .
        </p>
      )}

      <Standing state={state} waiting={proposed && { ...proposed, reviewer: people.find((p) => p.id === proposed.reviewer)!.name }} />
      {((decides && refusal === null) || proposed?.reviewer === person.id) && (
        <p className="mt-5">
          <a href="#decision" className="btn inline-block no-underline" style={{ color: "white" }}>
            {proposed ? "Go to the second review" : "Go to the decision"}
          </a>
        </p>
      )}
      {file.decision && <SignedDecision decision={file.decision} confirmed={file.proposedDeclines.find((p) => p.end?.kind === "confirmed") ?? null} people={people} record={file.record} intact={stillMatches(file)} told={changes} />}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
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
                <LineRow key={line.id} line={line} caseId={id} people={people} chosen={line.id === chosen.id} />
              ))}
            </tbody>
          </table>
          {person.role === "coordinator" && !file.decision && askable.length > 1 && (
            <div className="border-t border-line px-4 py-4">
              <ActionForm action={askSources} fields={{ caseId: id, lineId: "" }} submit={`Check all ${askable.length} sources`} busy="Checking" />
            </div>
          )}
        </section>
        <Follow watch={chosen.id}>
          <Evidence key={`${chosen.id}-${person.id}`} file={file} line={chosen} people={people} person={person} open={!file.decision} events={events} next={next && { id: next.id, name: lineName(next) }} />
        </Follow>
      </div>

      {!file.decision && state.leftover.length > 0 && <LeftoverQuestions file={file} leftover={state.leftover} person={person} name={(one) => people.find((p) => p.id === one)?.name ?? one} />}

      {!file.decision && (
        <section id="decision" data-guide="decision" className="mt-12 scroll-mt-6">
          <h2>Decision</h2>
          <EndedDeclines declines={file.proposedDeclines.filter((p) => p !== proposed)} people={people} />
          {proposed ? (
            <WaitingDecline proposed={proposed} record={file.record} people={people} person={person} />
          ) : decides && refusal === null ? (
            <div className="sheet mt-3 p-6">
              <DecisionForm
                caseId={id}
                fingerprint={evidenceHash(evidenceRecord(file, state))}
                declines={file.proposedDeclines.length}
                committee={needsCommittee(state)}
                chair={person.role === "committee_chair"}
                monitoring={reason === "monitoring"}
                barred={state.barred[0] ?? null}
                unfinished={state.unfinished ? longDate(file.record.dueOn!) : null}
                reviewers={people.filter((p) => canCheckFairness(p, person, worked)).map(({ id, name }) => ({ id, name }))}
                signer={person.name}
              />
            </div>
          ) : (
            <p className="mt-2 max-w-[62ch]">{decides ? refusal : waitingText(state)}</p>
          )}
        </section>
      )}

      <section className="mt-12">
        <h2>File history</h2>
        <History events={events} people={people} />
      </section>

      {told.length > 0 && (
        <section className="mt-12">
          <h2>Notifications sent</h2>
          <WhoWasTold told={told} people={people} />
        </section>
      )}
    </>
  );
}

/** The line a person most likely came to see. */
const needs = (person: Person, line: Line) =>
  waitsFor(person, line) || (person.role !== "coordinator" && line.findings.length > 0);

const waitingText = (state: Evaluation) =>
  state.stage === "ready"
    ? `This file is ready for a decision by the ${needsCommittee(state) ? "committee" : "medical director"}.`
    : `When all items are complete, this file goes to the ${needsCommittee(state) ? "committee" : "medical director"}.`;

function Standing({ state, waiting }: { state: Evaluation; waiting: ProposedDecline | null }) {
  if (state.stage === "decided") return null;
  return (
    <div className="mt-5 flex flex-wrap gap-x-12 gap-y-4 border-y border-line py-4">
      {state.barred.length > 0 && (
        <div className="max-w-[44ch]">
          <p className="font-bold text-flag">Cannot be approved</p>
          <p>{state.barred.join(" ")}</p>
        </div>
      )}
      {state.clock && (
        <div>
          <p data-help={COLUMN_HELP.deadline} className={`font-bold ${state.clock.daysLeft < 0 ? "text-flag" : state.clock.daysLeft <= 3 ? "text-wait" : ""}`}>{due(state.clock)}</p>
          <p className="text-soft">
            {state.clock.label} by {longDate(state.clock.dueOn)}
          </p>
        </div>
      )}
      {waiting ? (
        <div className="max-w-[60ch]">
          <p className="font-bold text-wait">Decline waiting for the second review</p>
          <p className="text-soft">
            Signed on {longDate(waiting.on)}. It becomes final when {waiting.reviewer} has confirmed it.
          </p>
        </div>
      ) : (
        <div className="max-w-[60ch]">
          <p data-help={COLUMN_HELP.route} className="font-bold">
            {needsCommittee(state) ? "Committee decision needed" : "Medical director decision"}
          </p>
          <p className="text-soft">{routeWords(state)}</p>
        </div>
      )}
      {state.goodUntil && (
        <div className="max-w-[36ch]">
          <p data-help={COLUMN_HELP.validUntil} className="font-bold">
            Checks valid until {longDate(state.goodUntil.on)}
          </p>
          <p className="text-soft">First to expire: {state.goodUntil.line}.</p>
        </div>
      )}
    </div>
  );
}

function LineRow({ line, caseId, people, chosen }: { line: Line; caseId: string; people: Person[]; chosen: boolean }) {
  const waiting = !["done", "barred"].includes(line.state);
  return (
    <tr className={`border-b border-line last:border-0 ${chosen ? "bg-ground" : "hover:bg-ground/50"}`}>
      <th scope="row" className="p-0 font-normal">
        <Link
          href={`/cases/${caseId}?line=${encodeURIComponent(line.id)}`}
          scroll={false}
          aria-current={chosen ? "true" : undefined}
          className={`block border-l-4 px-3 py-2.5 text-ink no-underline ${chosen ? "border-ink" : "border-transparent"}`}
        >
          <span data-help={line.requirement.asks} className="font-semibold">
            {line.requirement.title}
          </span>
          {line.targetName && <span className="block text-sm text-soft">{line.targetName}</span>}
          {(waiting || line.state === "barred") && (
            <span data-help={LINE_STATE_HELP[line.state]} className={`w-fit block text-sm font-semibold ${line.state === "barred" || line.state === "settle" ? "text-flag" : "text-wait"}`}>{LINE_STATES[line.state]}</span>
          )}
        </Link>
      </th>
      <MarkCells line={line} people={people} />
    </tr>
  );
}
