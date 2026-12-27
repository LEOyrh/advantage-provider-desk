// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate } from "../dates";
import type { Requirement } from "../policy";
import type { ApplicantRequest, SourceCheck } from "../types";
import type { Line, LineState } from "./line";
import { onlyTheirs, wasAskedFor } from "./requests";

/** What has to happen next on a line, and how long its proof is good for. */

export function stateOf(line: Omit<Line, "state" | "goodUntil">, request: ApplicantRequest | null): LineState {
  const own = stateWithoutColleague(line, request);
  // Whoever asked a colleague wants to hear the answer before signing. Work that is still missing can go on.
  return line.escalation && ["settle", "review", "done"].includes(own) ? "with_colleague" : own;
}

function stateWithoutColleague(line: Omit<Line, "state" | "goodUntil">, request: ApplicantRequest | null): LineState {
  const open = line.findings.filter((f) => !f.resolution);
  // An excluded person rules out the place they work at for as long as they work there.
  if (!line.gone && line.confirmed) return "barred";
  // A license that is not in effect rules out approval once a person has looked at it, whoever is deciding. If the
  // record may belong to someone else, that has to be answered first.
  if (line.findings.some((f) => f.kind === "not_in_effect" && f.resolution) && !open.some((f) => f.kind === "mismatch")) return "barred";
  // Something a source says about somebody in the network does not wait for their papers.
  if (line.check && open.some((f) => f.kind === "unreadable" || f.kind === "missing") && open.some((f) => f.settledBy.length > 0)) return "settle";
  const unreadable = open.filter((f) => f.kind === "unreadable");
  if (unreadable.length > 0) return wasAskedFor(request, unreadable) ? "with_applicant" : "read";
  // Whoever was asked about something else on this line has not been asked for it.
  const theirs = onlyTheirs(line);
  if (theirs.length > 0) return wasAskedFor(request, theirs) ? "with_applicant" : "ask_applicant";
  if (line.source && !line.check) return "check";
  if (open.some((f) => f.kind === "second_look" || f.kind === "hands_differ")) return "confirm";
  if (open.some((f) => ["source_down", "out_of_date", "not_found", "unclear", "expired"].includes(f.kind))) return "check";
  if (open.length > 0) return "settle";
  // By now every problem is settled. Settling one means the person had the evidence in front of them, so it counts as
  // reviewing the line.
  return line.review || line.findings.length > 0 ? "done" : "review";
}

export function goodUntil(requirement: Requirement, check: SourceCheck | null, signedOn: string | null, today: string): string | null {
  if (requirement.maxAgeDays === null) return null;
  const from = requirement.source ? check?.checkedOn : signedOn;
  if (!from || !isDate(from)) return null;
  const until = addDays(from, requirement.maxAgeDays);
  return until >= today ? until : null;
}
