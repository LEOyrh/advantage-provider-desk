// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { DecisionForm } from "@/components/decision";
import { EndedDeclines, WaitingDecline } from "@/components/proposed";
import { longDate } from "@/domain/dates";
import { canCheckFairness, isDecider } from "@/domain/decide";
import { needsCommittee, peopleWhoWorkedOn } from "@/domain/evaluate";
import type { Evaluation } from "@/domain/evaluate/line";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import type { CaseFile, Person, ProposedDecline } from "@/domain/types";

interface Props {
  file: CaseFile;
  state: Evaluation;
  people: Person[];
  person: Person;
  /** A decline that waits for its second reviewer. */
  proposed: ProposedDecline | null;
  /** Why this person cannot decide the file, or null if they can. */
  refusal: string | null;
}

/** The end of an open file: the form to decide it, a decline that waits for its second signature, or what has to happen first. */
export function DecisionSection({ file, state, people, person, proposed, refusal }: Props) {
  const { id, reason, dueOn } = file.record;
  const worked = peopleWhoWorkedOn(file);
  return (
    <section id="decision" data-guide="decision" className="mt-12 scroll-mt-6">
      <h2>Decision</h2>
      <EndedDeclines declines={file.proposedDeclines.filter((p) => p !== proposed)} people={people} />
      {proposed ? (
        <WaitingDecline proposed={proposed} record={file.record} people={people} person={person} />
      ) : refusal === null ? (
        <div className="sheet mt-3 p-6">
          <DecisionForm
            caseId={id}
            fingerprint={evidenceHash(evidenceRecord(file, state))}
            declines={file.proposedDeclines.length}
            committee={needsCommittee(state)}
            chair={person.role === "committee_chair"}
            monitoring={reason === "monitoring"}
            barred={state.barred[0] ?? null}
            unfinished={state.unfinished ? longDate(dueOn!) : null}
            reviewers={people.filter((p) => canCheckFairness(p, person, worked)).map(({ id, name }) => ({ id, name }))}
            signer={person.name}
          />
        </div>
      ) : (
        <p className="mt-2 max-w-[62ch]">{isDecider(person) ? refusal : waitingText(state)}</p>
      )}
    </section>
  );
}

const waitingText = (state: Evaluation) =>
  state.stage === "ready"
    ? `This file is ready for a decision by the ${needsCommittee(state) ? "committee" : "medical director"}.`
    : `When all items are complete, this file goes to the ${needsCommittee(state) ? "committee" : "medical director"}.`;
