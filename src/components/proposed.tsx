// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { confirmDecline, sendBackDecline, withdrawDecline } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { GROUNDS_NAMES } from "@/domain/labels";
import type { CaseRecord, Person, ProposedDecline } from "@/domain/types";
import { ActionForm } from "./action-form";
import { Fact } from "./fact";
import { nameIn } from "./people";

/**
 * A decline that the committee chair has signed and the second reviewer hasn't confirmed yet, with the actions open to
 * this person.
 */
export function WaitingDecline({ proposed, record, people, person }: { proposed: ProposedDecline; record: CaseRecord; people: Person[]; person: Person }) {
  const name = nameIn(people);
  const fields = { caseId: record.id, proposalId: proposed.id };
  return (
    <div className="sheet mt-3 max-w-3xl p-6">
      <h3>{record.reason === "initial" ? "Decline" : "Removal from the network"}, waiting for the second review</h3>
      <p className="mt-2 max-w-[66ch]">{proposed.reason}</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        <Fact term="Committee vote">
          {proposed.votesFor} for, {proposed.votesAgainst} against. No conflicts of interest.
        </Fact>
        <Fact term="Reason category">{GROUNDS_NAMES[proposed.grounds]}</Fact>
        <Fact term="Signed by">
          {name(proposed.by)}, {longDate(proposed.on)}
        </Fact>
        <Fact term="Second reviewer">{name(proposed.reviewer)}</Fact>
      </dl>
      {person.id === proposed.reviewer ? (
        <div className="mt-6 space-y-6 border-t border-line pt-5">
          <ActionForm action={confirmDecline} fields={fields} submit={`Confirm as ${person.name}`} busy="Signing">
            <p className="max-w-[66ch]">
              Read the reason and the evidence above before you sign. Your signature makes the decline final
              {record.reason === "initial" ? "" : `, and ${record.subject.name} leaves the network`}.
            </p>
            <label className="flex items-baseline gap-2">
              <input type="checkbox" name="reviewed" value="yes" required />
              <span>I reviewed this decline and its evidence for discrimination, and I found none.</span>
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
          {name(proposed.reviewer)} has to confirm this decline or send it back. If the evidence changes before then, the decline is canceled and the file needs a new decision.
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

/** Earlier declines that didn't become final. The next decision maker needs to know what the second reviewer said. */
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
              {name(one.by)} signed a decline on {longDate(one.on)}. It was canceled because the evidence changed before the second review, and the file needs a new decision.
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
