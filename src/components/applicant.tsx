// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { sendDocument, writeLetter } from "@/app/actions";
import { addDays, longDate } from "@/domain/dates";
import { fullName, reasonOf } from "@/domain/describe";
import type { Evaluation } from "@/domain/evaluate/line";
import { awaited, awaitedOn } from "@/domain/evaluate/requests";
import { GROUNDS_NAMES } from "@/domain/labels";
import { couldBeReal } from "@/domain/npi";
import { CLOCK, REQUIREMENTS } from "@/domain/policy";
import { takesLetter } from "@/domain/remedy";
import { formLine } from "@/domain/review";
import type { ApplicantRequest, CaseDocument, CaseFile, Decision } from "@/domain/types";
import { CASES } from "@/seed/world";
import { papersToSend } from "@/server/papers";
import { ActionForm } from "./action-form";
import { ApplyAgain, SignedBefore, type AgainProps } from "./again";
import { Paper } from "./paper";
import { PapersToSend } from "./papers";
import { ReviewForm, type ReviewFormProps } from "./review-form";

interface Props {
  file: CaseFile;
  state: Evaluation;
  owned: boolean;
  /** What has happened after the decision on this file. */
  since?: { endedOn: string | null; appliedAgainOn: string | null };
  /** What they need to apply again, when they can. */
  again?: Omit<AgainProps, "caseId"> | null;
  /** What they need to sign a full review, while it waits for that. */
  review?: (Omit<ReviewFormProps, "caseId" | "before" | "again"> & { before: CaseDocument[]; dueOn: string }) | null;
}

/**
 * What the applicant sees about their own file: what we need, what we have, and the decision. Reviewers' notes,
 * committee votes and Data Bank results are never passed to this page.
 */
export function ApplicantView({ file, state, owned, since = { endedOn: null, appliedAgainOn: null }, again = null, review = null }: Props) {
  const { subject } = file.record;
  const open = file.decision ? [] : awaited(file, state);
  // Only the day we gave for this signature counts: no day of another question, and none from before the last signature became too old.
  const form = formLine(state);
  const signBy = form?.state === "with_applicant" ? awaitedOn(file, form)!.dueOn : null;
  const decision = file.decision;
  const papers = !decision && !review ? papersToSend(file, state) : [];

  return (
    <div data-guide="applicant" className="max-w-3xl">
      <p className="text-soft">
        {reasonOf(file.record)}, {review ? "opened" : "received"} {longDate(file.record.receivedOn)}
      </p>
      <h1 className="mt-1">{fullName(subject)}</h1>

      <section className="sheet mt-6 p-6">
        {decision ? (
          <Decided file={file} decision={decision} endedOn={since.endedOn} />
        ) : review ? (
          <SignReview file={file} review={review} signBy={signBy} />
        ) : (
          <InProgress state={state} needed={open.length > 0 || papers.length > 0} real={owned && couldBeReal(subject.npi)} />
        )}
      </section>

      {since.appliedAgainOn && (
        <p className="mt-6">You applied again on {longDate(since.appliedAgainOn)}. That application has its own page.</p>
      )}
      {again && <ApplyAgain caseId={file.record.id} {...again} />}
      <PapersToSend file={file} wanted={papers} />

      {open.map((request) => {
        const line = state.lines.find((l) => l.requirement.id === request.requirementId && l.target === request.target);
        const explains = line !== undefined && takesLetter(request, line);
        if (review && line?.requirement.shape === "statement") return null; // the form above asks for it
        if (!explains && papers.some((one) => one.line === line)) return null; // it is on the list above
        return <RequestCard key={request.id} file={file} request={request} explains={explains} owned={owned} />;
      })}

      {file.documents.length > 0 && <InformationGiven file={file} />}
    </div>
  );
}

/** The decision, in words for the person it is about. `endedOn` is the day they left the network, if they were approved and have left. */
function Decided({ file, decision, endedOn }: { file: CaseFile; decision: Decision; endedOn: string | null }) {
  const left = decision.outcome === "approved" && endedOn !== null;
  const wasIn = file.record.reason !== "initial";
  return (
    <>
      <h2>
        {decision.outcome === "declined"
          ? (wasIn ? "The plan has ended your place in the network" : "Your application was declined")
          : left
            ? "Your place in the network has ended"
            : file.record.reason === "recredentialing"
              ? "Your recredentialing is complete"
              : "You are in the network"}
      </h2>
      {left ? (
        <p className="mt-2">
          Approved on {longDate(decision.decidedOn)}, and ended on {longDate(endedOn)}. You should have received a letter with the reason
          and your right to a hearing.
        </p>
      ) : decision.outcome === "approved" ? (
        <p className="mt-2">
          Approved on {longDate(decision.decidedOn)}.{" "}
          {wasIn
            ? "You stay in the network."
            : `Your claims are paid as in-network from ${longDate(addDays(decision.decidedOn, CLOCK.payableWithin))} at the latest.`}
          {file.record.reason !== "monitoring" && ` Your next recredentialing is in ${decision.reviewInMonths} months.`}
        </p>
      ) : (
        <>
          <p className="mt-2">
            <strong>{decision.grounds && GROUNDS_NAMES[decision.grounds]}.</strong> {decision.reason}
          </p>
          <p className="mt-3">
            You can appeal this decision. You will receive a letter with the reason and the steps to appeal by{" "}
            {longDate(addDays(decision.decidedOn, CLOCK.denialNotice))}.
          </p>
        </>
      )}
    </>
  );
}

/** A full review that waits for their signature. */
function SignReview({ file, review, signBy }: { file: CaseFile; review: NonNullable<Props["review"]>; signBy: string | null }) {
  const { subject } = file.record;
  return (
    <>
      <h2>{review.before.length > 0 ? "Please sign your recredentialing form again" : "It is time for your recredentialing"}</h2>
      <p className="mt-2 max-w-[62ch]">
        {review.before.length > 0
          ? `Our review took too long. You signed on ${longDate(review.before[0].receivedOn)}, and that signature is now too old to use for a decision. `
          : `Every plan has to review its doctors, hospitals and clinics at least every three years. Yours is due by ${longDate(review.dueOn)}. `}
        Review your information, answer {subject.kind === "organization" ? "two" : "seven"} questions and sign. You stay in the network
        during the review.
      </p>
      {signBy && <p className="mt-2 font-semibold">Please sign by {longDate(signBy)}.</p>}
      <div className="mt-8 max-w-[66ch]">
        <ReviewForm
          {...review}
          caseId={file.record.id}
          again={false}
          before={review.before.length > 0 && <SignedBefore forms={review.before} />}
        />
      </div>
    </>
  );
}

/** No decision yet. `needed` says that we wait for something from them, and `real` that the NPI number can belong to a real person. */
function InProgress({ state, needed, real }: { state: Evaluation; needed: boolean; real: boolean }) {
  return (
    <>
      <h2>{needed ? "We need something from you" : "No action needed right now"}</h2>
      <p className="mt-2">
        {needed
          ? "We continue to review the rest of your file in the meantime."
          : state.stage === "ready"
            ? "Your file is complete and waiting for a decision."
            : "We are checking your file with licensing boards and other sources. We will post a message here if we need anything."}
      </p>
      {real && (
        <p className="mt-3 max-w-[62ch]">
          <strong>This application stops here,</strong> because the NPI number on it can belong to a real person. This prototype does not
          accept real documents or create sample results for real people. To see the next steps, apply again with the button that fills in a
          sample provider.
        </p>
      )}
    </>
  );
}

const placeName = (file: CaseFile, target: string | null) => file.record.subject.locations.find((l) => l.id === target)?.name;

/** One thing we asked for. `explains` says that a letter from them answers it. */
function RequestCard({ file, request, explains, owned }: { file: CaseFile; request: ApplicantRequest; explains: boolean; owned: boolean }) {
  const requirement = REQUIREMENTS.find((r) => r.id === request.requirementId)!;
  const place = placeName(file, request.target);
  const held = CASES.find((c) => c.id === file.record.id)?.held;
  const sample = !owned && held?.some((h) => h.requirementId === request.requirementId && h.target === request.target);
  const fields = { caseId: file.record.id, requirementId: request.requirementId, target: request.target ?? "" };
  return (
    <section className="sheet mt-4 p-6">
      <h3>
        {requirement.title}
        {place && `, ${place}`}
      </h3>
      <p className="mt-1">{request.message}</p>
      <p className="mb-4 mt-1 text-soft">Please send it by {longDate(request.dueOn)}.</p>
      {sample ? (
        <ActionForm action={sendDocument} fields={fields} submit="Send the sample document" busy="Sending" />
      ) : explains ? (
        <ActionForm action={writeLetter} fields={fields} submit="Send my letter" busy="Sending">
          <label className="block">
            <span className="label">Your letter</span>
            <textarea name="letter" className="field" rows={5} required minLength={30} maxLength={2000} />
            <span className="text-sm text-soft">Describe what happened and when. Do not include Social Security numbers.</span>
          </label>
        </ActionForm>
      ) : (
        <p className="border-t border-line pt-3">
          {owned ? "This document cannot be sent here." : "The demo does not have a sample for this document."}
        </p>
      )}
    </section>
  );
}

function InformationGiven({ file }: { file: CaseFile }) {
  return (
    <section className="mt-10">
      <h2>Information you gave us</h2>
      <p className="mt-1 max-w-[62ch] text-soft">
        You can review all of it here. If something is wrong, contact the credentialing office and we will correct it.
      </p>
      <ul className="sheet mt-3 divide-y divide-line">
        {file.documents.map((document) => (
          <li key={document.id} className="px-5 py-3">
            <details>
              <summary>
                <strong>{document.title}</strong>
                {placeName(file, document.target) && `, ${placeName(file, document.target)}`}
                <span className="text-soft"> received {longDate(document.receivedOn)}</span>
              </summary>
              <div className="mt-3">
                <Paper
                  document={document}
                  readings={[]}
                  typed={file.readings.some((r) => r.documentId === document.id && r.reader === file.record.id)}
                />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
