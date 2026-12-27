// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Requirement } from "../policy";
import type {
  CaseDocument, CaseFile, Decision, Elsewhere, Escalation, FindingKind, LineReview, Outcome, Reading, Resolution, SourceAnswer,
  SourceCheck, SourceId,
} from "../types";
import type { ListEntry } from "./checks";

/** What `evaluate` returns: the items of a file, each with its findings. */

export interface Finding {
  id: string;
  lineId: string;
  kind: FindingKind;
  title: string;
  detail: string;
  /** The title used in stored records, see `Text`. */
  storedAs: string;
  /** The ways a person can resolve it. Empty if only new evidence can. */
  settledBy: Outcome[];
  fingerprint: string;
  /** Gives the same value for the same problem on any file of this provider, so monthly monitoring can recognize it. */
  sameAs: string;
  resolution: Resolution | null;
  /** The form this is about, if the applicant has signed more than one on this file. */
  form?: string;
}

export type LineState = "ask_applicant" | "with_applicant" | "read" | "check" | "confirm" | "settle" | "with_colleague" | "review" | "done" | "barred";

export interface Line {
  id: string;
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  /** The person this item is about has left the organization. */
  gone: boolean;
  /**
   * False if the applicant says they don't have or need it. The item is then only here because a source reported a
   * problem with it.
   */
  needed: boolean;
  documents: CaseDocument[];
  /** A letter replaces the state license, so the state doesn't need to have a record. */
  byLetter: boolean;
  /** Letters from the applicant that explain an issue on this item. */
  letters: CaseDocument[];
  readings: Reading[];
  source: SourceId | null;
  check: SourceCheck | null;
  /** The same manual check, done by a second person. */
  repeat: SourceCheck | null;
  /** Every check of this item on this file, oldest first. */
  tries: SourceCheck[];
  /**
   * Problems from earlier files that were declined. A person still has to review them, but they aren't results for
   * today.
   */
  earlier: SourceCheck[];
  /**
   * For the exclusion list: matching names found while checking a place where this person works, and not ruled out
   * there.
   */
  atWork: { what: ListEntry; on: string; place: string }[];
  /** One person checked this manually and nobody has repeated it yet, so the result is hidden from everyone. */
  hidden: boolean;
  /** A question to a colleague that is still open. */
  escalation: Escalation | null;
  findings: Finding[];
  fingerprint: string;
  review: LineReview | null;
  state: LineState;
  /** The last day on which a decision can still use this check or signature. */
  goodUntil: string | null;
  /**
   * A person confirmed the match on this file. A later result doesn't reopen it: the committee declines, and the
   * provider can apply again.
   */
  confirmed: boolean;
  /** The match was confirmed on another file. Only results and comparisons from after that day count here. */
  elsewhere: Elsewhere | null;
  /** The current result, plus every action that was only in earlier results. */
  said: SourceAnswer | null;
}

export interface Clock {
  label: string;
  dueOn: string;
  daysLeft: number;
}

export type Stage = "with_applicant" | "working" | "ready" | "decided";

export interface Evaluation {
  lines: Line[];
  findings: Finding[];
  stage: Stage;
  barred: string[];
  route: "medical_director" | "committee";
  routeReasons: string[];
  /**
   * The chair has signed a decline of this file before. It isn't evidence, so it isn't part of the route that is
   * signed.
   */
  voted: boolean;
  /**
   * Open questions to colleagues about items that are no longer on the file, for example because a newer form removed
   * them.
   */
  leftover: Escalation[];
  clock: Clock | null;
  goodUntil: { on: string; line: string } | null;
  progress: { done: number; total: number };
  /** Recredentialing is past due, and the applicant didn't send something by its deadline. */
  unfinished: boolean;
  decision: Decision | null;
}

/** A file and its evaluation on one day. */
export interface Moment {
  file: CaseFile;
  state: Evaluation;
}
