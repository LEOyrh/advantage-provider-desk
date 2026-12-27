// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useState } from "react";
import { decide } from "@/app/actions";
import { GROUNDS_NAMES } from "@/domain/labels";
import type { Grounds } from "@/domain/types";

interface Props {
  caseId: string;
  /** Hash of the evidence shown on this page. The server refuses the signature if the evidence has changed since. */
  fingerprint: string;
  /** Number of earlier declines shown on this page. The server refuses the signature if another one was added since. */
  declines: number;
  /** This file needs a committee vote, whatever the outcome. */
  committee: boolean;
  /** The signer is the committee chair, who is the only person who can record a decline. */
  chair: boolean;
  /** Monthly monitoring opened this file, so an approval doesn't change the date of the next full review. */
  monitoring: boolean;
  /** The reason this file can't be approved, or null. */
  barred: string | null;
  /**
   * The due date of a full review that the provider didn't finish. The only possible decision is then a removal from
   * the network.
   */
  unfinished: string | null;
  reviewers: { id: string; name: string }[];
  signer: string;
}

/**
 * The form a medical director or committee chair signs. The server repeats all of these checks. The database also
 * checks the signer, the vote, the reason category and the second reviewer.
 */
export function DecisionForm({ caseId, fingerprint, declines, committee, chair, monitoring, barred, unfinished, reviewers, signer }: Props) {
  const [state, run, pending] = useActionState(decide, null);
  const [outcome, setOutcome] = useState<"approved" | "declined" | "">(barred || unfinished ? "declined" : "");
  const declining = outcome === "declined";
  const voting = committee || declining;
  return (
    <form action={run} onReset={(event) => event.preventDefault()} className="max-w-2xl space-y-5">
      <input type="hidden" name="caseId" value={caseId} />
      <input type="hidden" name="fingerprint" value={fingerprint} />
      <input type="hidden" name="declines" value={declines} />
      {barred && <p className="border-l-4 border-flag pl-3">This file cannot be approved. {barred}</p>}
      {unfinished && (
        <p className="border-l-4 border-wait pl-3">
          This review was due {unfinished}, and the provider did not send what we requested. The committee can remove them from the network for this reason. If you prefer to wait, no action is needed, and the review continues when the documents are received.
        </p>
      )}

      <fieldset className="flex flex-wrap gap-3">
        <legend className="sr-only">Approve or decline</legend>
        {(["approved", "declined"] as const).map((choice) => {
          const off = (choice === "approved" && (barred !== null || unfinished !== null)) || (choice === "declined" && !chair);
          return (
            <label key={choice} className={`sheet flex items-center gap-2 px-4 py-2.5 font-semibold ${off ? "opacity-50" : ""}`}>
              <input type="radio" name="outcome" value={choice} required disabled={off} checked={outcome === choice} onChange={() => setOutcome(choice)} />
              {choice === "approved" ? "Approve" : unfinished ? "Remove from the network" : "Decline"}
            </label>
          );
        })}
      </fieldset>
      {!chair && <p className="text-soft">Only the committee can decline a provider. The committee chair can open this file and record the vote.</p>}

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
            <span>No voting member competes with this provider or has another conflict of interest.</span>
          </label>
        </>
      )}

      {declining && (
        <>
          <label className="block">
            <span className="label">Reason category</span>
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
            <span className="label">Second reviewer who will check for discrimination</span>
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
            <span className="text-sm text-soft">This person gets a notice. The decision is final when they have confirmed it.</span>
          </label>
        </>
      )}
      {outcome === "approved" && (
        <label className="block">
          <span className="label">Next recredentialing</span>
          <select name="reviewInMonths" className="field" defaultValue="36">
            <option value="36">{monitoring ? "On the date it was already due" : "In three years"}</option>
            <option value="12">In one year, for closer follow-up</option>
          </select>
        </label>
      )}

      <label className="block">
        <span className="label">Reason</span>
        <textarea name="reason" rows={3} className="field" required minLength={15} />
        <span className="text-sm text-soft">{declining ? "This text is included in the written notice to the provider." : "Write it so that an auditor can understand it later."}</span>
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
