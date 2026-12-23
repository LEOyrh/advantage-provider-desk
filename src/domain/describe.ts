// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Clock, Evaluation, Line, LineState } from "./evaluate";
import type { CaseReason, CaseRecord, Grounds, Outcome, Person, Role, Subject } from "./types";

/** The words the screens use for things the rules work out. */

export const stateName = (code: string) => ({ OK: "Oklahoma", TX: "Texas" })[code] ?? code;

export const ROLE_NAMES: Record<Role, string> = {
  coordinator: "Credentialing coordinator",
  medical_director: "Medical director",
  committee_chair: "Committee chair",
  compliance: "Compliance",
  recruiter: "Provider recruiting",
  applicant: "Applicant",
};

/** What each of them does here, in a sentence or two. */
export const ROLE_DOES: Record<Role, string> = {
  coordinator: "Builds the file. Reads, asks the sources, and settles what does not match. Cannot decide.",
  medical_director: "Signs files with nothing wrong in them. Cannot sign one they worked on.",
  committee_chair: "Decides everything else with the committee. Only the committee can say no.",
  compliance: "Runs the monthly check and reads the log. Sees every file, and decides none.",
  recruiter: "Finds providers and invites them. Sees how far they are, and never what is in a file.",
  applicant: "Fills in the form, sends papers and answers questions. Sees only their own file.",
};

/** In the log. Applicants choose their own name, and it can be the name of someone at the plan. */
export const nameInLog = ({ name, role }: Person): string => (role === "applicant" ? `${name}, applicant` : name);

/** Why there is a file, in a few words. */
export const reasonOf = ({ reason, follows }: { reason: CaseReason; follows?: CaseRecord["follows"] | null }): string => (follows ? "New application after a decision" : REASON_NAMES[reason]);

export const REASON_NAMES: Record<CaseReason, string> = {
  initial: "First application",
  recredentialing: "Three-year review",
  monitoring: "Found between two reviews",
};

export const OUTCOME_NAMES: Record<Outcome, string> = {
  explained: "Explained",
  not_the_same_person: "Not the same person",
  same_person: "The same person",
  accepted_alternative: "Accepted in its place",
  for_committee: "Left for the committee",
};

export const GROUNDS_NAMES: Record<Grounds, string> = {
  excluded: "Excluded from federal health programs",
  license: "No license in effect",
  conduct: "Professional conduct",
  standards: "Does not meet the plan's standards",
  unfinished: "The full review was not finished in time",
  board_certification_only: "No board certification, and nothing else",
};

export const what = (subject: Subject) =>
  subject.kind === "practitioner" ? subject.specialty : subject.facilityType;

export const fullName = (subject: Subject) => (subject.kind === "practitioner" ? `${subject.name}, ${subject.profession}` : subject.name);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What to do next on a file, in the order it should happen. */
export function nextSteps(state: Evaluation): string[] {
  if (state.stage === "decided") return [state.decision!.outcome === "approved" ? "Approved" : "Declined"];
  if (state.stage === "ready") return [state.route === "committee" ? "Committee decides" : "Medical director signs"];
  const count = (wanted: LineState) => state.lines.filter((line) => line.state === wanted).length;
  const down = state.lines.filter((line) => line.state === "check" && line.findings.some((f) => f.kind === "source_down")).length;
  const asked = state.lines.filter((line) => line.escalation).length;
  const steps = [
    state.unfinished && "Not finished in time, so the committee can end it",
    count("ask_applicant") && `Ask for ${plural(count("ask_applicant"), "document")}`,
    count("read") && `Read ${plural(count("read"), "value")} by hand`,
    down && `Try ${plural(down, "source")} again`,
    count("check") - down && `Ask ${plural(count("check") - down, "source")}`,
    count("confirm") && `Repeat ${plural(count("confirm"), "check")} by hand`,
    count("settle") && `Settle ${plural(state.findings.filter((f) => !f.resolution && f.settledBy.length > 0).length, "problem")}`,
    count("review") && `Review ${plural(count("review"), "line")}`,
    asked && `Waiting for ${plural(asked, "answer")} from a colleague`,
    count("with_applicant") && `Waiting for ${plural(count("with_applicant"), "document")}`,
  ];
  return steps.filter((step): step is string => Boolean(step));
}

export const LINE_STATES: Record<LineState, string> = {
  ask_applicant: "Ask the applicant",
  with_applicant: "With the applicant",
  read: "Read by hand",
  check: "Ask the source",
  confirm: "Second person checks",
  settle: "Settle",
  with_colleague: "With a colleague",
  review: "Review",
  done: "Done",
  barred: "Rules out approval",
};

export const lineName = (line: Line) => (line.targetName ? `${line.requirement.title}, ${line.targetName}` : line.requirement.title);

/** Something was wrong here on an earlier file, and the source has not answered since. Until then it raises no problem. */
export const comesUpAgain = (line: Line) => line.earlier.length > 0 && line.check?.outcome !== "answered";
export const WRONG_BEFORE = "Something was wrong here on an earlier file. It comes up again once the source has answered.";

/** Why this goes to the committee, or that nothing calls for it. */
export function routeWords(state: Evaluation): string {
  if (state.routeReasons.length > 0) return state.routeReasons.join(" ");
  if (state.stage === "ready") return "Nothing on this file calls for the committee.";
  return `Nothing on this file calls for the committee so far.${state.lines.some(comesUpAgain) ? " But something was wrong on an earlier one. It comes up here once the source has answered again." : ""}`;
}

export function due(clock: Clock): string {
  if (clock.daysLeft < 0) return `${plural(-clock.daysLeft, "day")} late`;
  if (clock.daysLeft === 0) return "Due today";
  return `${plural(clock.daysLeft, "day")} left`;
}

export const initials = (name: string) =>
  name
    .replace(/^Dr\.? /, "")
    .split(/[\s-]+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 3);
