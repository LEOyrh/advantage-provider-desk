import type { Evaluation } from "./evaluate";
import { PLAN } from "./policy";
import type { Grounds, Person } from "./types";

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
  /** Declines only: a second reviewer confirms the decision was not discriminatory. */
  fairnessReviewer: string | null;
}

export const DECIDERS = { medical_director: "medical director", committee: "committee" } as const;

/** Can this person decide this file at all? Returns the reason if not. */
export function cannotDecide(evaluation: Evaluation, person: Person, workedOn: Set<string>): string | null {
  if (evaluation.decision) return "This file already has a decision.";
  if (person.role !== "medical_director" && person.role !== "committee_chair") {
    return "Only the medical director or the committee chair can decide a file.";
  }
  if (workedOn.has(person.id)) return "You worked on this file, so someone else has to decide it.";
  if (evaluation.stage !== "ready") {
    const left = evaluation.progress.total - evaluation.progress.done;
    return `${left} ${left === 1 ? "line is" : "lines are"} still open.`;
  }
  if (evaluation.route === "committee" && person.role !== "committee_chair") {
    return "This file is not clean, so it goes to the committee.";
  }
  return null;
}

/** Is this decision complete and allowed? Returns the reason if not. */
export function refuseDecision(evaluation: Evaluation, input: DecisionInput, person: Person, workedOn: Set<string>): string | null {
  const blocked = cannotDecide(evaluation, person, workedOn);
  if (blocked) return blocked;
  if (input.reason.trim().length < 15) return "Write the reason in a full sentence. An auditor will read it.";

  if (evaluation.route === "committee") {
    const { votesFor, votesAgainst } = input;
    if (votesFor === null || votesAgainst === null || votesFor + votesAgainst < 3) return "Record the committee's vote. At least three members have to vote.";
    if (input.outcome === "approved" ? votesFor <= votesAgainst : votesAgainst <= votesFor) return "The vote does not match the decision.";
    if (!input.noConflicts) return "Confirm that nobody who voted competes with this provider.";
  }

  if (input.outcome === "approved") {
    if (evaluation.barred.length > 0) return `This file cannot be approved. ${evaluation.barred[0]}`;
    if (input.reviewInMonths !== PLAN.reviewMonths && input.reviewInMonths !== PLAN.closerReviewMonths) return "Choose when the next full review is due.";
    return null;
  }
  // Only the committee declines, and the reason has to stand up.
  if (person.role !== "committee_chair") return "Only the committee can decline a provider.";
  if (!input.grounds) return "Choose what the decision rests on.";
  if (input.grounds === "board_certification_only") return "Oklahoma law does not allow a denial that rests only on board certification (36 O.S. 4405.1).";
  if (!input.fairnessReviewer) return "Name the second reviewer who checked this decision for discrimination.";
  if (input.fairnessReviewer === person.id || workedOn.has(input.fairnessReviewer)) return "The second reviewer has to be someone who did not decide or work on this file.";
  return null;
}
