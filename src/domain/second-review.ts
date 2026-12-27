// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { NOT_ALLOWED, canCheckFairness } from "./decide";
import { evaluate, peopleWhoWorkedOn } from "./evaluate";
import type { Evaluation } from "./evaluate/line";
import { evidenceHash, evidenceRecord } from "./evidence";
import { sha256 } from "./hash";
import type { CaseFile, Person, ProposedDecline } from "./types";

/**
 * A decline takes two signatures. The committee chair signs what the committee wants, and it waits until the second
 * reviewer has checked it for discrimination under their own name. Both sign the same evidence.
 */

/** The one that nobody has answered, withdrawn or ended yet. */
export const openDecline = (file: CaseFile): ProposedDecline | null => (file.decision ? null : (file.proposedDeclines.find((p) => p.end === null) ?? null));

/** What the calendar can change on a file. The words of an issue are left out, because some of them count days. */
const standing = ({ stage, unfinished, route, barred, lines }: Evaluation) =>
  sha256([stage, unfinished, route, barred, lines.map((line) => [line.id, line.state, line.check?.id ?? null, line.findings.map((f) => f.id)])]);

/**
 * Is the evidence still what the chair signed? Read as of that day, it has to give the same fingerprint, so anything new
 * shows. And the days since then must not have changed anything on their own, as when a check runs out.
 */
export function stillStands(file: CaseFile, now: Evaluation, proposed: ProposedDecline): boolean {
  const then = evaluate(file, proposed.on);
  return evidenceHash(evidenceRecord(file, then)) === proposed.evidenceHash && standing(then) === standing(now);
}

/** The decline that waits for its second reviewer. Null as well when the evidence has changed, because then the chair decides again. */
export function waitingDecline(file: CaseFile, now: Evaluation): ProposedDecline | null {
  const proposed = openDecline(file);
  return proposed && stillStands(file, now, proposed) ? proposed : null;
}

export const DECLINE_LAPSED = "The evidence changed after the committee chair signed, so this decline can no longer be confirmed. The file needs a new decision.";

/** Can this person confirm the decline, or send it back? Returns the reason if not. `id` is the one that was on their page. */
export function cannotAnswer(file: CaseFile, now: Evaluation, id: string, person: Person, people: Person[]): string | null {
  const proposed = openDecline(file);
  if (!proposed || proposed.id !== id) return "This decline is no longer waiting for a review. Reload the page to see what changed.";
  if (proposed.reviewer !== person.id) return NOT_ALLOWED.reviewer;
  if (!canCheckFairness(person, people.find((p) => p.id === proposed.by)!, peopleWhoWorkedOn(file))) return NOT_ALLOWED.worked;
  return stillStands(file, now, proposed) ? null : DECLINE_LAPSED;
}

/** Whoever signed it can withdraw it, for as long as nobody has answered. */
export function cannotWithdraw(file: CaseFile, id: string, person: Person): string | null {
  const proposed = openDecline(file);
  if (!proposed || proposed.id !== id) return "This decline is no longer waiting for a review. Reload the page to see what changed.";
  return proposed.by === person.id ? null : NOT_ALLOWED.signer;
}
