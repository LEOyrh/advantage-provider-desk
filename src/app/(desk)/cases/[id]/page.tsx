// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Fragment } from "react";
import { askSources } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ApplicantView } from "@/components/applicant";
import { DecisionForm } from "@/components/decision";
import { Evidence } from "@/components/evidence";
import { Follow } from "@/components/follow";
import { History } from "@/components/history";
import { WhoWasTold } from "@/components/notices";
import { MarkCells } from "@/components/marks";
import { SignedDecision } from "@/components/signed";
import { loadAudit, loadChanges, loadFiles } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { canCheckFairness, cannotDecide } from "@/domain/decide";
import { LINE_STATES, due, fullName, lineName, reasonOf, what } from "@/domain/describe";
import { evaluate, peopleWhoWorkedOn, type Evaluation, type Line } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { waitsFor } from "@/domain/remedy";
import { reviewStatement, waitsForSignature } from "@/domain/review";
import type { Person } from "@/domain/types";
import { canAsk } from "@/seed/build";
import { noteLook } from "@/server/access";
import { trialPassword } from "@/server/accounts";
import { membershipOf, otherFiles, whyNotAgain } from "@/server/again";
import { formOn, startOf } from "@/server/carry";
import { reviewMark } from "@/server/sign-review";
import { currentAccount, getDesk } from "@/server/desk";
import { loadToldAbout } from "@/server/notices";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "File" };

export default async function CasePage({ params, searchParams }: PageProps<"/cases/[id]">) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, getSession()]);
  const { db, workspaceId, person, people, now, owned } = session;
  if (person.role === "recruiter" || (person.role === "applicant" && person.caseId !== id)) {
    await noteLook(session, "refused", id, "Tried to open a file that is not theirs.");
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
    const { says, agrees } = reviewStatement(subject.kind === "organization");
    return (
      <ApplicantView
        file={file}
        state={state}
        owned={owned}
        since={{ endedOn: member?.endedOn ?? null, appliedAgainOn: next?.receivedOn ?? null }}
        again={
          start && whyNotAgain(file, start.files, member) === null
            ? { known: start.known, before: start.before, today, signer: person.name, shown: reviewMark(start.known, start.before), password }
            : null
        }
        review={start && dueOn && waits ? { known: start.known, dueOn, today, signer: subject.name, says, agrees, shown: reviewMark(start.known), password, signedOn: formOn(file)?.receivedOn ?? null } : null}
      />
    );
  }

  const { subject, reason, receivedOn } = file.record;
  const chosen = state.lines.find((line) => line.id === query.line) ?? state.lines.find((line) => line.escalation?.to === person.id) ?? state.lines.find((line) => needs(person, line)) ?? state.lines[0];
  // Once a line is finished, offer the next one that needs this person.
  const next = person.role === "coordinator" && !needs(person, chosen) ? (state.lines.find((line) => needs(person, line)) ?? null) : null;
  const askable = state.lines.filter(canAsk);
  const worked = peopleWhoWorkedOn(file);
  const refusal = cannotDecide(state, person, worked);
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
          Also about them:{" "}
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

      <Standing state={state} />
      {decides && refusal === null && (
        <p className="mt-5">
          <a href="#decision" className="btn inline-block no-underline" style={{ color: "white" }}>
            Go to the decision
          </a>
        </p>
      )}
      {file.decision && <SignedDecision decision={file.decision} people={people} record={file.record} intact={stillMatches(file)} told={changes} />}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <section aria-label="Lines in this file" className="sheet overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-line text-sm text-soft">
              <tr>
                <th className="px-4 py-2 font-normal">
                  {state.progress.done} of {state.progress.total} lines done
                </th>
                <th className="w-14 px-2 py-2 text-center font-normal">Read</th>
                <th className="w-24 px-2 py-2 text-center font-normal">Checked</th>
                <th className="w-20 px-2 py-2 text-center font-normal">Reviewed</th>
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
              <ActionForm action={askSources} fields={{ caseId: id, lineId: "" }} submit={`Ask all ${askable.length} sources`} busy="Asking" />
            </div>
          )}
        </section>
        <Follow watch={chosen.id}>
          <Evidence key={`${chosen.id}-${person.id}`} file={file} line={chosen} people={people} person={person} open={!file.decision} events={events} next={next && { id: next.id, name: lineName(next) }} />
        </Follow>
      </div>

      {!file.decision && (
        <section id="decision" className="mt-12 scroll-mt-6">
          <h2>Decision</h2>
          {decides && refusal === null ? (
            <div className="sheet mt-3 p-6">
              <DecisionForm
                caseId={id}
                fingerprint={evidenceHash(evidenceRecord(file, state))}
                committee={state.route === "committee"}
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
        <h2>What happened on this file</h2>
        <History events={events} people={people} />
      </section>

      {told.length > 0 && (
        <section className="mt-12">
          <h2>Who was told</h2>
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
    ? `This file is ready. The ${state.route === "committee" ? "committee" : "medical director"} decides from here.`
    : `Once every line is done, this goes to the ${state.route === "committee" ? "committee" : "medical director"}.`;

function Standing({ state }: { state: Evaluation }) {
  if (state.stage === "decided") return null;
  const reasons = state.routeReasons;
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
          <p className={`font-bold ${state.clock.daysLeft < 0 ? "text-flag" : state.clock.daysLeft <= 3 ? "text-wait" : ""}`}>{due(state.clock)}</p>
          <p className="text-soft">
            {state.clock.label} by {longDate(state.clock.dueOn)}
          </p>
        </div>
      )}
      <div className="max-w-[60ch]">
        <p className="font-bold">{state.route === "committee" ? "Goes to the committee" : "Goes to the medical director"}</p>
        <p className="text-soft">{reasons.length > 0 ? reasons.join(" ") : `Nothing on this file calls for the committee${state.stage === "ready" ? "" : " so far"}.`}</p>
      </div>
      {state.goodUntil && (
        <div className="max-w-[36ch]">
          <p className="font-bold">Good until {longDate(state.goodUntil.on)}</p>
          <p className="text-soft">That is when the oldest check runs out: {state.goodUntil.line}.</p>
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
          <span className="font-semibold">{line.requirement.title}</span>
          {line.targetName && <span className="block text-sm text-soft">{line.targetName}</span>}
          {(waiting || line.state === "barred") && (
            <span className={`block text-sm font-semibold ${line.state === "barred" || line.state === "settle" ? "text-flag" : "text-wait"}`}>{LINE_STATES[line.state]}</span>
          )}
        </Link>
      </th>
      <MarkCells line={line} people={people} />
    </tr>
  );
}
