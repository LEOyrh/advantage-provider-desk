// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { confirmDecline, sendBackDecline, withdrawDecline } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { GROUNDS_NAMES } from "@/domain/describe";
import type { CaseRecord, Person, ProposedDecline } from "@/domain/types";
import { ActionForm } from "./action-form";

const nameIn = (people: Person[]) => (id: string) => people.find((p) => p.id === id)?.name ?? id;

/** A decline between its two signatures: what the committee chair signed, and what this person can do about it. */
export function WaitingDecline({ proposed, record, people, person }: { proposed: ProposedDecline; record: CaseRecord; people: Person[]; person: Person }) {
  const name = nameIn(people);
  const fields = { caseId: record.id, proposalId: proposed.id };
  return (
    <div className="sheet mt-3 max-w-3xl p-6">
      <h3>{record.reason === "initial" ? "Decline" : "Removal from the network"}, waiting for the second review</h3>
      <p className="mt-2 max-w-[66ch]">{proposed.reason}</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        <div>
          <dt className="text-soft">Committee vote</dt>
          <dd>
            {proposed.votesFor} for, {proposed.votesAgainst} against. No conflicts of interest.
          </dd>
        </div>
        <div>
          <dt className="text-soft">Reason category</dt>
          <dd>{GROUNDS_NAMES[proposed.grounds]}</dd>
        </div>
        <div>
          <dt className="text-soft">Signed by</dt>
          <dd>
            {name(proposed.by)}, {longDate(proposed.on)}
          </dd>
        </div>
        <div>
          <dt className="text-soft">Second reviewer</dt>
          <dd>{name(proposed.reviewer)}</dd>
        </div>
      </dl>
      {person.id === proposed.reviewer ? (
        <div className="mt-6 space-y-6 border-t border-line pt-5">
          <ActionForm action={confirmDecline} fields={fields} submit={`Confirm as ${person.name}`} busy="Signing">
            <p className="max-w-[66ch]">
              Read the reason and the evidence above before you sign. When you confirm, the decline is final today
              {record.reason === "initial" ? "" : `, and ${record.subject.name} leaves the network`}.
            </p>
            <label className="flex items-baseline gap-2">
              <input type="checkbox" name="reviewed" value="yes" required />
              <span>I reviewed this decision and its evidence for discrimination, and I found none.</span>
            </label>
          </ActionForm>
          <div className="border-t border-line pt-5">
            <ActionForm action={sendBackDecline} fields={fields} submit={`Send back to ${name(proposed.by)}`} busy="Sending" quiet>
              <label className="block max-w-2xl">
                <span className="label">If you do not confirm it, write the reason for the committee chair</span>
                <textarea name="reason" rows={3} className="field" required minLength={15} />
              </label>
            </ActionForm>
          </div>
        </div>
      ) : (
        <p className="mt-4 max-w-[66ch]">
          {name(proposed.reviewer)} has to confirm this decision or send it back. If the evidence changes before then, the decline ends and the committee chair has to decide again.
        </p>
      )}
      {person.id === proposed.by && (
        <div className="mt-4">
          <ActionForm action={withdrawDecline} fields={fields} submit="Withdraw this decline" busy="Withdrawing" quiet />
        </div>
      )}
    </div>
  );
}

/** What became of the declines that did not go through. Whoever decides next has to know what the last reviewer said. */
export function EndedDeclines({ declines, people }: { declines: ProposedDecline[]; people: Person[] }) {
  const name = nameIn(people);
  if (declines.length === 0) return null;
  return (
    <ul className="mt-3 max-w-[66ch] space-y-3">
      {declines.map((one) => (
        <li key={one.id} className="border-l-4 border-wait pl-3">
          {one.end?.kind === "sent_back" ? (
            <>
              {name(one.reviewer)} sent a decline back to {name(one.by)} on {longDate(one.end.on)}. Reason: {one.end.reason}
            </>
          ) : one.end?.kind === "withdrawn" ? (
            <>
              {name(one.by)} withdrew a decline on {longDate(one.end.on)}, before the second review.
            </>
          ) : (
            <>
              {name(one.by)} signed a decline on {longDate(one.on)}. The evidence changed before the second review, so that decline has ended and the file needs a new decision.
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
