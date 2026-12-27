// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate } from "../dates";
import type { Requirement } from "../policy";
import type { ApplicantRequest, SourceCheck } from "../types";
import type { Line, LineState } from "./line";
import { onlyTheirs, wasAskedFor } from "./requests";

/** Works out the status of an item, which says what has to happen next, and how long its check is valid. */

export function stateOf(line: Omit<Line, "state" | "goodUntil">, request: ApplicantRequest | null): LineState {
  const own = stateWithoutColleague(line, request);
  // Nobody can sign the item until the colleague has answered. Requesting documents and checking sources can continue.
  return line.escalation && ["settle", "review", "done"].includes(own) ? "with_colleague" : own;
}

function stateWithoutColleague(line: Omit<Line, "state" | "goodUntil">, request: ApplicantRequest | null): LineState {
  const open = line.findings.filter((f) => !f.resolution);
  // An excluded person rules out approval of an organization for as long as they work there.
  if (!line.gone && line.confirmed) return "barred";
  // A license that isn't in effect rules out approval once a person has reviewed it. If the record may belong to
  // someone else, that has to be resolved first.
  if (line.findings.some((f) => f.kind === "not_in_effect" && f.resolution) && !open.some((f) => f.kind === "mismatch")) return "barred";
  // A problem reported about a provider who is in the network can be resolved before the documents arrive.
  if (line.check && open.some((f) => f.kind === "unreadable" || f.kind === "missing") && open.some((f) => f.settledBy.length > 0)) return "settle";
  const unreadable = open.filter((f) => f.kind === "unreadable");
  if (unreadable.length > 0) return wasAskedFor(request, unreadable) ? "with_applicant" : "read";
  // An earlier request about a different problem on this item doesn't count.
  const theirs = onlyTheirs(line);
  if (theirs.length > 0) return wasAskedFor(request, theirs) ? "with_applicant" : "ask_applicant";
  if (line.source && !line.check) return "check";
  if (open.some((f) => f.kind === "second_look" || f.kind === "hands_differ")) return "confirm";
  if (open.some((f) => ["source_down", "out_of_date", "not_found", "unclear", "expired"].includes(f.kind))) return "check";
  if (open.length > 0) return "settle";
  // Every problem is resolved now. The person who resolved one saw the evidence, so that counts as the review.
  return line.review || line.findings.length > 0 ? "done" : "review";
}

export function goodUntil(requirement: Requirement, check: SourceCheck | null, signedOn: string | null, today: string): string | null {
  if (requirement.maxAgeDays === null) return null;
  const from = requirement.source ? check?.checkedOn : signedOn;
  if (!from || !isDate(from)) return null;
  const until = addDays(from, requirement.maxAgeDays);
  return until >= today ? until : null;
}
