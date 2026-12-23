// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useState } from "react";
import { decide } from "@/app/actions";
import { GROUNDS_NAMES } from "@/domain/describe";
import type { Grounds } from "@/domain/types";

interface Props {
  caseId: string;
  /** Hash of the evidence on this page. If it changes before they sign, the server refuses. */
  fingerprint: string;
  /** This file needs a committee vote whatever the outcome. */
  committee: boolean;
  /** Only the committee chair can record a decline. */
  chair: boolean;
  /** The monthly check opened this file, so approving it keeps the date of the next full review. */
  monitoring: boolean;
  /** Why this file cannot be approved, if it cannot. */
  barred: string | null;
  /** The day a full review was due that the provider did not finish. Then there is one thing left to decide. */
  unfinished: string | null;
  reviewers: { id: string; name: string }[];
  signer: string;
}

/**
 * The form a medical director or committee chair signs. The server checks all of it again. The database checks who
 * signed, the vote, the grounds and the second reviewer once more.
 */
export function DecisionForm({ caseId, fingerprint, committee, chair, monitoring, barred, unfinished, reviewers, signer }: Props) {
  const [state, run, pending] = useActionState(decide, null);
  const [outcome, setOutcome] = useState<"approved" | "declined" | "">(barred || unfinished ? "declined" : "");
  const declining = outcome === "declined";
  const voting = committee || declining;
  return (
    <form action={run} onReset={(event) => event.preventDefault()} className="max-w-2xl space-y-5">
      <input type="hidden" name="caseId" value={caseId} />
      <input type="hidden" name="fingerprint" value={fingerprint} />
      {barred && <p className="border-l-4 border-flag pl-3">This file cannot be approved. {barred}</p>}
      {unfinished && (
        <p className="border-l-4 border-wait pl-3">
          This review was due {unfinished}, and what the provider was asked for in time never came. The committee can end their place in the network for that. If you would
          rather wait, do nothing, and the file goes on as soon as it comes.
        </p>
      )}

      <fieldset className="flex flex-wrap gap-3">
        <legend className="sr-only">Approve or decline</legend>
        {(["approved", "declined"] as const).map((choice) => {
          const off = (choice === "approved" && (barred !== null || unfinished !== null)) || (choice === "declined" && !chair);
          return (
            <label key={choice} className={`sheet flex items-center gap-2 px-4 py-2.5 font-semibold ${off ? "opacity-50" : ""}`}>
              <input type="radio" name="outcome" value={choice} required disabled={off} checked={outcome === choice} onChange={() => setOutcome(choice)} />
              {choice === "approved" ? "Approve" : unfinished ? "End their place" : "Decline"}
            </label>
          );
        })}
      </fieldset>
      {!chair && <p className="text-soft">Only the committee can decline a provider. Its chair can open this file and record the vote.</p>}

      {voting && (
        <>
          <div className="grid max-w-md grid-cols-2 gap-3">
            <label>
              <span className="label">Votes for approval</span>
              <input name="votesFor" type="number" min={0} max={50} required className="field" />
            </label>
            <label>
              <span className="label">Votes against</span>
              <input name="votesAgainst" type="number" min={0} max={50} required className="field" />
            </label>
          </div>
          <label className="flex items-baseline gap-2">
            <input type="checkbox" name="noConflicts" value="yes" required />
            <span>Nobody who voted competes with this provider or has another conflict.</span>
          </label>
        </>
      )}

      {declining && (
        <>
          <label className="block">
            <span className="label">What does it rest on?</span>
            <select name="grounds" className="field" required defaultValue={unfinished ? "unfinished" : ""}>
              <option value="" disabled>
                Choose one
              </option>
              {(Object.keys(GROUNDS_NAMES) as Grounds[]).filter((g) => (g === "unfinished") === (unfinished !== null)).map((g) => (
                <option key={g} value={g}>
                  {GROUNDS_NAMES[g]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Who checked this decision for discrimination?</span>
            <select name="fairnessReviewer" className="field" required defaultValue="">
              <option value="" disabled>
                Choose a second reviewer
              </option>
              {reviewers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {outcome === "approved" && (
        <label className="block">
          <span className="label">Next full review</span>
          <select name="reviewInMonths" className="field" defaultValue="36">
            <option value="36">{monitoring ? "When it was already due" : "In three years"}</option>
            <option value="12">In one year, to keep a closer eye on it</option>
          </select>
        </label>
      )}

      <label className="block">
        <span className="label">Reason</span>
        <textarea name="reason" rows={3} className="field" required minLength={15} />
        <span className="text-sm text-soft">{declining ? "This goes in the written notice to the provider." : "An auditor will read this without you in the room."}</span>
      </label>

      <div className="flex flex-wrap items-center gap-4">
        <button className="btn" disabled={pending}>
          {pending ? "Signing" : `Sign as ${signer}`}
        </button>
        <p role="status" className="font-semibold text-flag">
          {!pending && state?.ok === false ? state.error : ""}
        </p>
      </div>
    </form>
  );
}
