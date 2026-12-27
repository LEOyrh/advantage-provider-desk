// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Grounds, Person, Role } from "./types";

/**
 * Names and small wordings that the browser needs too. Nothing in here may import the rules, or every page would download
 * them. What describes a whole file is in describe.ts.
 */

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

export const GROUNDS_NAMES: Record<Grounds, string> = {
  excluded: "Excluded from federal health programs",
  license: "No active license",
  conduct: "Professional conduct",
  standards: "Does not meet the plan's standards",
  unfinished: "Recredentialing was not completed in time",
  board_certification_only: "Only the lack of board certification",
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const initials = (name: string) =>
  name
    .replace(/^Dr\.? /, "")
    .split(/[\s-]+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 3);
