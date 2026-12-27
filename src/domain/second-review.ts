// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { NOT_ALLOWED, canCheckFairness } from "./decide";
import { evaluate, peopleWhoWorkedOn } from "./evaluate";
import type { Evaluation } from "./evaluate/line";
import { evidenceHash, evidenceRecord } from "./evidence";
import { sha256 } from "./hash";
import type { CaseFile, Person, ProposedDecline } from "./types";

/**
 * A decline needs two signatures. The committee chair signs the committee's decision, and the second reviewer then
 * checks it for discrimination. Both sign the same evidence.
 */

/** The decline that hasn't been confirmed, sent back, withdrawn or canceled yet. */
export const openDecline = (file: CaseFile): ProposedDecline | null => (file.decision ? null : (file.proposedDeclines.find((p) => p.end === null) ?? null));

/**
 * The parts of a file that can change just because time passes. The text of a finding is left out, because it can
 * contain a number of days.
 */
const standing = ({ stage, unfinished, route, barred, lines }: Evaluation) =>
  sha256([stage, unfinished, route, barred, lines.map((line) => [line.id, line.state, line.check?.id ?? null, line.findings.map((f) => f.id)])]);

/**
 * True if the evidence is still what the chair signed. Evaluated as of the signing day, the file has to give the same
 * hash, so new evidence is noticed. The time since then must not have changed anything either, such as a check that has
 * expired.
 */
export function stillStands(file: CaseFile, now: Evaluation, proposed: ProposedDecline): boolean {
  const then = evaluate(file, proposed.on);
  return evidenceHash(evidenceRecord(file, then)) === proposed.evidenceHash && standing(then) === standing(now);
}

/**
 * The decline that is waiting for its second review. Null if the evidence has changed, because the chair then has to
 * decide again.
 */
export function waitingDecline(file: CaseFile, now: Evaluation): ProposedDecline | null {
  const proposed = openDecline(file);
  return proposed && stillStands(file, now, proposed) ? proposed : null;
}

export const DECLINE_LAPSED = "The evidence changed after the committee chair signed, so this decline can no longer be confirmed. The file needs a new decision.";

/**
 * Returns why this person can't confirm the decline or send it back, or null if they can. `id` is the decline shown on
 * their page.
 */
export function cannotAnswer(file: CaseFile, now: Evaluation, id: string, person: Person, people: Person[]): string | null {
  const proposed = openDecline(file);
  if (!proposed || proposed.id !== id) return "This decline is no longer waiting for a review. Reload the page to see what changed.";
  if (proposed.reviewer !== person.id) return NOT_ALLOWED.reviewer;
  if (!canCheckFairness(person, people.find((p) => p.id === proposed.by)!, peopleWhoWorkedOn(file))) return NOT_ALLOWED.worked;
  return stillStands(file, now, proposed) ? null : DECLINE_LAPSED;
}

/** Only the chair who signed the decline can withdraw it, and only while it is open. */
export function cannotWithdraw(file: CaseFile, id: string, person: Person): string | null {
  const proposed = openDecline(file);
  if (!proposed || proposed.id !== id) return "This decline is no longer waiting for a review. Reload the page to see what changed.";
  return proposed.by === person.id ? null : NOT_ALLOWED.signer;
}
