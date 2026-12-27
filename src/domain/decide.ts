// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { needsCommittee, openQuestions } from "./evaluate";
import type { Evaluation } from "./evaluate/line";
import { PLAN } from "./policy";
import type { Grounds, Person, ProposedDecline } from "./types";

/** What a decision has to contain, and who may make it. The database checks the same rules again. */

export interface DecisionInput {
  outcome: "approved" | "declined";
  reason: string;
  /** What the decline rests on. */
  grounds: Grounds | null;
  /** Approvals only: when the next full review is due. */
  reviewInMonths: number | null;
  /** Committee only. */
  votesFor: number | null;
  votesAgainst: number | null;
  /** Committee only: the chair states that nobody who voted competes with this provider. */
  noConflicts: boolean;
  /** Declines only: who checks it for discrimination. It is final once this person has confirmed it. */
  fairnessReviewer: string | null;
}

/** Said to someone who may not make this decision, however well the form is filled in. */
export const NOT_ALLOWED = {
  worked: "You worked on this file, so someone else has to make the decision.",
  committee: "This file needs a committee decision.",
  decline: "Only the committee can decline a provider.",
  reviewer: "Only the second reviewer named on this decline can confirm it or send it back.",
  signer: "Only the person who signed this decline can withdraw it.",
} as const;

/** The two roles that decide files. Which files each of them may decide is in `cannotDecide`. */
export const isDecider = (person: Person) => person.role === "medical_director" || person.role === "committee_chair";

/** Can this person decide this file at all? Returns the reason if not. `waiting` is a decline that waits for its second reviewer. */
export function cannotDecide(evaluation: Evaluation, person: Person, workedOn: Set<string>, waiting: ProposedDecline | null): string | null {
  if (evaluation.decision) return "A decision has already been made on this file.";
  if (!isDecider(person)) {
    return "Only the medical director or the committee chair can make this decision.";
  }
  if (workedOn.has(person.id)) return NOT_ALLOWED.worked;
  if (waiting) return "The committee chair signed a decline that is waiting for the second review. No other decision can be made until then.";
  if (openQuestions(evaluation).length > 0) return "A question to a colleague is still open. It has to be answered or withdrawn first.";
  if (evaluation.stage !== "ready" && !(evaluation.unfinished && person.role === "committee_chair")) {
    const left = evaluation.progress.total - evaluation.progress.done;
    return `${left} ${left === 1 ? "item is" : "items are"} still open.`;
  }
  if (needsCommittee(evaluation) && person.role !== "committee_chair") {
    return NOT_ALLOWED.committee;
  }
  return null;
}

/** Who may check a decline for discrimination: someone who could decide files, and had no part in this one. */
export const canCheckFairness = (reviewer: Person, decider: Person, workedOn: Set<string>) =>
  isDecider(reviewer) && reviewer.id !== decider.id && !workedOn.has(reviewer.id);

/** A decline takes two people who had no part in the file: the chair, and someone who checks it for discrimination. */
export const canStillDecline = (people: Person[], workedOn: Set<string>) =>
  people.some((chair) => chair.role === "committee_chair" && !workedOn.has(chair.id) && people.some((p) => canCheckFairness(p, chair, workedOn)));

/** A decline is always the committee's, so it needs a vote even when the file is clean. */
export const needsVote = (evaluation: Evaluation, outcome: DecisionInput["outcome"]) => needsCommittee(evaluation) || outcome === "declined";

/** Is this decision complete and allowed? Returns the reason if not. */
export function refuseDecision(evaluation: Evaluation, input: DecisionInput, person: Person, workedOn: Set<string>, people: Person[], waiting: ProposedDecline | null): string | null {
  const blocked = cannotDecide(evaluation, person, workedOn, waiting);
  if (blocked) return blocked;
  if (evaluation.unfinished && (input.outcome !== "declined" || input.grounds !== "unfinished")) return "The file is incomplete. The only decision available now is that recredentialing was not completed in time.";
  if (input.grounds === "unfinished" && !evaluation.unfinished) return "This reason applies only when recredentialing is past due and the provider did not send something we requested in time.";
  if (input.reason.trim().length < 15) return "Write the reason in a full sentence. It is kept for audits.";

  // Only the committee declines, and the reason has to stand up.
  if (input.outcome === "declined" && person.role !== "committee_chair") return NOT_ALLOWED.decline;
  if (needsVote(evaluation, input.outcome)) {
    const { votesFor, votesAgainst } = input;
    if (votesFor === null || votesAgainst === null || votesFor + votesAgainst < 3) return "Record the committee's vote. At least three members must vote.";
    if (input.outcome === "approved" ? votesFor <= votesAgainst : votesAgainst <= votesFor) return "The vote does not match the decision.";
    if (!input.noConflicts) return "Confirm that no voting member competes with this provider.";
  }

  if (input.outcome === "approved") {
    if (evaluation.barred.length > 0) return `This file cannot be approved. ${evaluation.barred[0]}`;
    if (input.reviewInMonths !== PLAN.reviewMonths && input.reviewInMonths !== PLAN.closerReviewMonths) return "Choose when recredentialing is due.";
    return null;
  }
  if (!input.grounds) return "Choose the reason category for this decision.";
  if (input.grounds === "board_certification_only") return "Oklahoma law does not allow a plan to decline a provider only for lack of board certification (36 O.S. 4405.1).";
  const reviewer = people.find((p) => p.id === input.fairnessReviewer);
  if (!reviewer) return "Choose the second reviewer who will check this decline for discrimination.";
  if (!canCheckFairness(reviewer, person, workedOn)) return "The second reviewer must be a medical director or committee chair who did not decide or work on this file.";
  return null;
}
