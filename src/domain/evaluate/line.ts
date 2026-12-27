// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Requirement } from "../policy";
import type {
  CaseDocument, CaseFile, Decision, Elsewhere, Escalation, FindingKind, LineReview, Outcome, Reading, Resolution, SourceAnswer,
  SourceCheck, SourceId,
} from "../types";
import type { ListEntry } from "./checks";

/** What `evaluate` returns: a line for each requirement, with its findings. */

export interface Finding {
  id: string;
  lineId: string;
  kind: FindingKind;
  title: string;
  detail: string;
  /** The title it is stored under, see `Text`. */
  storedAs: string;
  /** Ways a person may settle it. Empty means only new evidence can fix it. */
  settledBy: Outcome[];
  fingerprint: string;
  /** The same problem on another file of this provider gives the same value, so it can be recognized next month. */
  sameAs: string;
  resolution: Resolution | null;
  /** The form it goes by, if they have signed more than one on this file. */
  form?: string;
}

export type LineState = "ask_applicant" | "with_applicant" | "read" | "check" | "confirm" | "settle" | "with_colleague" | "review" | "done" | "barred";

export interface Line {
  id: string;
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  /** About someone who does not work there any more. */
  gone: boolean;
  /** False if they say that they do without it. Then it is only here because of what a source said about it. */
  needed: boolean;
  documents: CaseDocument[];
  /** A letter takes the place of the state license here, so the state does not have to have a record. */
  byLetter: boolean;
  /** Letters in which the applicant explains something on this line. */
  letters: CaseDocument[];
  readings: Reading[];
  source: SourceId | null;
  /** The answer that counts. */
  check: SourceCheck | null;
  /** The same check by hand, done by someone else. */
  repeat: SourceCheck | null;
  /** Every time this was asked or checked, oldest first. */
  tries: SourceCheck[];
  /** What was wrong on earlier files that ended with a no. Somebody still has to weigh it, and it is no answer for today. */
  earlier: SourceCheck[];
  /** For the exclusion list: the names it had when it was asked for a place where they work, and nobody has ruled out there. */
  atWork: { what: ListEntry; on: string; place: string }[];
  /** Somebody checked by hand and nobody has repeated it yet, so what they wrote down is shown to no one. */
  hidden: boolean;
  /** A question to a colleague that has no answer yet. */
  escalation: Escalation | null;
  findings: Finding[];
  fingerprint: string;
  review: LineReview | null;
  state: LineState;
  /** The day this proof becomes too old to decide on. */
  goodUntil: string | null;
  /** Somebody compared the number here, and it is them. No later answer opens this file again: it is declined, and they apply anew. */
  confirmed: boolean;
  /** Somebody confirmed it on another file. Only what is said and compared after that day counts here. */
  elsewhere: Elsewhere | null;
  /** The answer that counts, and with it every action an earlier answer had and this one does not. */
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
  /** The committee has voted to decline this file before. It is not evidence, so it has no part in the route that people sign. */
  voted: boolean;
  /** Open questions to a colleague about an item that is not on the file any more, as when a newer form took it off. */
  leftover: Escalation[];
  clock: Clock | null;
  goodUntil: { on: string; line: string } | null;
  progress: { done: number; total: number };
  /** The last full review has run out, and something they were asked for in time never came. */
  unfinished: boolean;
  decision: Decision | null;
}

/** A file, with what the rules say about it on one day. */
export interface Moment {
  file: CaseFile;
  state: Evaluation;
}
