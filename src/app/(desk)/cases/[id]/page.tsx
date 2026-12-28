// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { ApplicantView } from "@/components/applicant";
import { Evidence } from "@/components/evidence/evidence";
import { LeftoverQuestions } from "@/components/remedy";
import { Follow } from "@/components/follow";
import { History } from "@/components/history";
import { WhoWasTold } from "@/components/notices";
import { nameIn } from "@/components/people";
import { SignedDecision } from "@/components/signed";
import { loadAudit, loadChanges, loadFiles } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { cannotDecide } from "@/domain/decide";
import { fullName, lineName, reasonOf, what } from "@/domain/describe";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import { stillMatches } from "@/domain/evidence";
import { waitsForSignature } from "@/domain/review";
import { waitingDecline } from "@/domain/second-review";
import { logAccess } from "@/server/access";
import { otherFiles } from "@/server/again";
import { loadToldAbout } from "@/server/notices";
import { getSession } from "@/server/session";
import { DecisionSection } from "./decision-section";
import { ItemTable } from "./item-table";
import { loadApplicantView } from "./load-applicant-view";
import { nextItem, openItem } from "./open-item";
import { OtherFiles } from "./other-files";
import { Standing } from "./standing";

export const metadata: Metadata = { title: "File" };

export default async function CasePage({ params, searchParams }: PageProps<"/cases/[id]">) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, getSession()]);
  const { db, workspaceId, person, people, now } = session;
  if (person.role === "recruiter" || (person.role === "applicant" && person.caseId !== id)) {
    await logAccess(session, "refused", id, "Tried to open a file they do not have access to.");
    redirect(person.role === "recruiter" ? "/invitations" : `/cases/${person.caseId}`);
  }

  const [file] = await loadFiles(db, workspaceId, id);
  if (!file) notFound();
  // Log the access before showing anything. If the log entry can't be saved, the page fails and the file isn't shown.
  await logAccess(session, "opened", id, "Opened the file.");
  const state = evaluate(file, dayIn(now));
  const others = await otherFiles(db, workspaceId, file.record);
  if (person.role === "applicant") return <ApplicantView {...await loadApplicantView(session, file, state, others)} />;

  const { subject, reason, receivedOn } = file.record;
  const chosen = openItem(state.lines, person, query.line);
  const next = nextItem(state.lines, person, chosen);
  const proposed = waitingDecline(file, state);
  const refusal = cannotDecide(state, person, peopleWhoWorkedOn(file), proposed);
  const [events, told, changes] = await Promise.all([
    loadAudit(db, workspaceId, id),
    loadToldAbout(db, workspaceId, id),
    file.decision ? loadChanges(db, workspaceId, 100, id) : [],
  ]);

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

      {others.length > 0 && <OtherFiles others={others} />}

      <Standing state={state} waiting={proposed && { ...proposed, reviewer: people.find((p) => p.id === proposed.reviewer)!.name }} />
      {(refusal === null || proposed?.reviewer === person.id) && (
        <p className="mt-5">
          <a href="#decision" className="btn inline-block no-underline" style={{ color: "white" }}>
            {proposed ? "Go to the second review" : "Go to the decision"}
          </a>
        </p>
      )}
      {file.decision && (
        <SignedDecision
          decision={file.decision}
          confirmed={file.proposedDeclines.find((p) => p.end?.kind === "confirmed") ?? null}
          people={people}
          record={file.record}
          intact={stillMatches(file)}
          told={changes}
        />
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <ItemTable file={file} state={state} people={people} chosen={chosen} person={person} works={person.role === "coordinator" && !file.decision} />
        <Follow watch={chosen.id}>
          <Evidence
            key={`${chosen.id}-${person.id}`}
            file={file}
            line={chosen}
            people={people}
            person={person}
            open={!file.decision}
            events={events}
            next={next && { id: next.id, name: lineName(next) }}
          />
        </Follow>
      </div>

      {!file.decision && state.leftover.length > 0 && (
        <LeftoverQuestions file={file} leftover={state.leftover} person={person} name={nameIn(people)} />
      )}

      {!file.decision && (
        <DecisionSection file={file} state={state} people={people} person={person} proposed={proposed} refusal={refusal} />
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
