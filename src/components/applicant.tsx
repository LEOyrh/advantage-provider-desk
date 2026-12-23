// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { sendDocument, writeLetter } from "@/app/actions";
import { addDays, longDate } from "@/domain/dates";
import { GROUNDS_NAMES, REASON_NAMES, fullName } from "@/domain/describe";
import type { Evaluation } from "@/domain/evaluate";
import { CLOCK, REQUIREMENTS } from "@/domain/policy";
import { canExplain } from "@/domain/remedy";
import type { CaseFile } from "@/domain/types";
import { CASES } from "@/seed/world";
import { ActionForm } from "./action-form";
import { Paper } from "./paper";

/**
 * What the applicant sees about their own file: what we need, what we have, and the decision. Reviewers' notes,
 * committee votes and Data Bank results are never passed to this page.
 */
export function ApplicantView({ file, state, owned }: { file: CaseFile; state: Evaluation; owned: boolean }) {
  const { subject } = file.record;
  const place = (target: string | null) => subject.locations.find((l) => l.id === target)?.name;
  const open = file.requests.filter((r) => !file.documents.some((d) => d.requestId === r.id));
  const decision = file.decision;
  return (
    <div className="max-w-3xl">
      <p className="text-soft">
        {REASON_NAMES[file.record.reason]}, received {longDate(file.record.receivedOn)}
      </p>
      <h1 className="mt-1">{fullName(subject)}</h1>

      <section className="sheet mt-6 p-6">
        {decision ? (
          <>
            <h2>{decision.outcome === "approved" ? "You are in the network" : "Your application was declined"}</h2>
            {decision.outcome === "approved" ? (
              <p className="mt-2">
                Approved on {longDate(decision.decidedOn)}. Your claims are paid as in-network from {longDate(addDays(decision.decidedOn, CLOCK.payableWithin))} at the
                latest.{file.record.reason !== "monitoring" && ` Your next full review is in ${decision.reviewInMonths} months.`}
              </p>
            ) : (
              <>
                <p className="mt-2">
                  <strong>{decision.grounds && GROUNDS_NAMES[decision.grounds]}.</strong> {decision.reason}
                </p>
                <p className="mt-3">
                  You can appeal this decision. You should get a letter with the reason and the steps to appeal by{" "}
                  {longDate(addDays(decision.decidedOn, CLOCK.denialNotice))}.
                </p>
              </>
            )}
          </>
        ) : (
          <>
            <h2>{open.length > 0 ? "We need something from you" : "Nothing to do right now"}</h2>
            <p className="mt-2">
              {open.length > 0
                ? "Your file keeps moving while you gather these."
                : state.stage === "ready"
                  ? "Your file is complete and waiting for a decision."
                  : "We are checking your file with licensing boards and other sources. We will write here if we need anything."}
            </p>
          </>
        )}
      </section>

      {open.map((request) => {
        const requirement = REQUIREMENTS.find((r) => r.id === request.requirementId)!;
        const line = state.lines.find((l) => l.requirement.id === request.requirementId && l.target === request.target);
        const sample = !owned && CASES.find((c) => c.id === file.record.id)?.held.some((h) => h.requirementId === request.requirementId && h.target === request.target);
        const fields = { caseId: file.record.id, requirementId: request.requirementId, target: request.target ?? "" };
        return (
          <section key={request.id} className="sheet mt-4 p-6">
            <h3>
              {requirement.title}
              {place(request.target) && `, ${place(request.target)}`}
            </h3>
            <p className="mt-1">{request.message}</p>
            <p className="mb-4 mt-1 text-soft">Please send it by {longDate(request.dueOn)}.</p>
            {sample ? (
              <ActionForm action={sendDocument} fields={fields} submit="Send the sample document" busy="Sending" />
            ) : line && canExplain(line) ? (
              <ActionForm action={writeLetter} fields={fields} submit="Send my letter" busy="Sending">
                <label className="block">
                  <span className="label">Your letter</span>
                  <textarea name="letter" className="field" rows={5} required minLength={30} maxLength={2000} />
                  <span className="text-sm text-soft">Say what happened and when. Leave out Social Security numbers.</span>
                </label>
              </ActionForm>
            ) : owned ? (
              <p className="border-t border-line pt-3">You will be able to send it here. That part is being built next.</p>
            ) : (
              <p className="border-t border-line pt-3">The demo has no sample document for this one.</p>
            )}
          </section>
        );
      })}

      <section className="mt-10">
        <h2>What we have from you</h2>
        <p className="mt-1 max-w-[62ch] text-soft">You can check all of it here. If something is wrong, write to the credentialing office and we will fix it.</p>
        <ul className="sheet mt-3 divide-y divide-line">
          {file.documents.map((document) => (
            <li key={document.id} className="px-5 py-3">
              <details>
                <summary>
                  <strong>{document.title}</strong>
                  {place(document.target) && `, ${place(document.target)}`}
                  <span className="text-soft"> received {longDate(document.receivedOn)}</span>
                </summary>
                <div className="mt-3">
                  <Paper document={document} readings={[]} typed={owned} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
