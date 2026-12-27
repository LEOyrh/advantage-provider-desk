// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { needsCommittee, openQuestions, type Clock, type Evaluation, type Line, type LineState } from "./evaluate";
import type { CaseReason, CaseRecord, Grounds, Outcome, Person, ProposedDecline, Role, Subject } from "./types";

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
  coordinator: "Prepares the file by reviewing documents, checking sources and resolving issues. Cannot approve or decline.",
  medical_director: "Approves files that do not need a committee decision. Cannot approve a file they worked on.",
  committee_chair: "Records the committee's decisions. The committee can approve or decline any provider, and only the committee can decline one.",
  compliance: "Runs monthly monitoring and reviews the activity log. Can view every file but cannot approve or decline.",
  recruiter: "Finds and invites providers. Can see each provider's progress but cannot open their file.",
  applicant: "Completes the application, sends documents and answers questions. Can see only their own file.",
};

/** In the log. Applicants choose their own name, and it can be the name of someone at the plan. */
export const nameInLog = ({ name, role }: Person): string => (role === "applicant" ? `${name}, applicant` : name);

/** Why there is a file, in a few words. */
export const reasonOf = ({ reason, follows }: { reason: CaseReason; follows?: CaseRecord["follows"] | null }): string => (follows ? "New application after a decision" : REASON_NAMES[reason]);

export const REASON_NAMES: Record<CaseReason, string> = {
  initial: "Initial application",
  recredentialing: "Recredentialing",
  monitoring: "Monitoring alert",
};

export const OUTCOME_NAMES: Record<Outcome, string> = {
  explained: "Explained",
  not_the_same_person: "Not the same person",
  same_person: "The same person",
  accepted_alternative: "Accepted as an alternative",
  for_committee: "Referred to the committee",
};

export const GROUNDS_NAMES: Record<Grounds, string> = {
  excluded: "Excluded from federal health programs",
  license: "No active license",
  conduct: "Professional conduct",
  standards: "Does not meet the plan's standards",
  unfinished: "Recredentialing was not completed in time",
  board_certification_only: "Only the lack of board certification",
};

export const what = (subject: Subject) =>
  subject.kind === "practitioner" ? subject.specialty : subject.facilityType;

export const fullName = (subject: Subject) => (subject.kind === "practitioner" ? `${subject.name}, ${subject.profession}` : subject.name);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What to do next on a file, in the order it should happen. `waiting` is a decline that waits for its second reviewer. */
export function nextSteps(state: Evaluation, waiting: ProposedDecline | null): string[] {
  if (state.stage === "decided") return [state.decision!.outcome === "approved" ? "Approved" : "Declined"];
  if (waiting) return ["Second review of the decline"];
  if (state.stage === "ready") return [needsCommittee(state) ? "Committee decision" : "Medical director approval"];
  const count = (wanted: LineState) => state.lines.filter((line) => line.state === wanted).length;
  const down = state.lines.filter((line) => line.state === "check" && line.findings.some((f) => f.kind === "source_down")).length;
  const asked = openQuestions(state).length;
  const steps = [
    state.unfinished && "Not completed in time, committee decision needed",
    count("ask_applicant") && `Request ${plural(count("ask_applicant"), "document")}`,
    count("read") && `Read ${plural(count("read"), "value")} manually`,
    down && `Try ${plural(down, "source")} again`,
    count("check") - down && `Check ${plural(count("check") - down, "source")}`,
    count("confirm") && `Repeat ${plural(count("confirm"), "check")} manually`,
    count("settle") && `Resolve ${plural(state.findings.filter((f) => !f.resolution && f.settledBy.length > 0).length, "issue")}`,
    count("review") && `Review ${plural(count("review"), "item")}`,
    asked && `Waiting for ${plural(asked, "answer")} from a colleague`,
    count("with_applicant") && `Waiting for ${plural(count("with_applicant"), "document")}`,
  ];
  return steps.filter((step): step is string => Boolean(step));
}

export const LINE_STATES: Record<LineState, string> = {
  ask_applicant: "Ask the applicant",
  with_applicant: "With the applicant",
  read: "Read manually",
  check: "Check the source",
  confirm: "Second manual check",
  settle: "Resolve",
  with_colleague: "With a colleague",
  review: "Review",
  done: "Complete",
  barred: "Cannot be approved",
};

export const lineName = (line: Line) => (line.targetName ? `${line.requirement.title}, ${line.targetName}` : line.requirement.title);

/** Something was wrong here on an earlier file, and the source has not answered since. Until then it raises no problem. */
export const comesUpAgain = (line: Line) => line.earlier.length > 0 && line.check?.outcome !== "answered";
export const WRONG_BEFORE = "There was an issue here on an earlier file. It will be shown again after the source is checked.";

/** Why this goes to the committee, or that nothing calls for it. */
export function routeWords(state: Evaluation): string {
  const reasons = state.voted ? [...state.routeReasons, "The committee chair has signed a decision to decline this provider before, so the committee has to decide again."] : state.routeReasons;
  if (reasons.length > 0) return [...new Set(reasons)].join(" ");
  if (state.stage === "ready") return "This file does not need a committee decision.";
  return `So far, this file does not need a committee decision.${state.lines.some(comesUpAgain) ? " An earlier file had an issue, which will be shown here after the source is checked again." : ""}`;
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
