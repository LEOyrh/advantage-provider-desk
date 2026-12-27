// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { LineState } from "@/domain/evaluate/line";
import type { Strength } from "@/domain/policy";

/** What the help says about each page, column, status and button. Trade terms are in glossary.ts. */

export const PAGE_HELP: Record<string, string> = {
  "/overview": "Every provider by stage, the open work and who does it.",
  "/queue": "Open files sorted by deadline, with the next step for each one.",
  "/problems": "Every open issue in one list, with the steps to resolve it.",
  "/scans": "Two AI models and a text recognition tool read pages that are faxed, photographed or filled in by hand.",
  "/network": "All providers and organizations, their locations and rosters, and who can see members.",
  "/monitoring": "Checks everyone in the network against the federal lists and licensing boards again every 30 days.",
  "/feed": "What the member directory and the claims system have received, and what is still waiting.",
  "/rules": "Every item a file needs, the source that verifies it and the rule behind it.",
  "/log": "Every change with the person and time. Compliance can also see who opened each file.",
  "/alerts": "Examples of the security and system alerts a real installation would have. This page is a mock-up.",
  "/invitations": "Providers who were invited to apply, how far they are and who needs a follow-up call.",
};

export const BUTTON_HELP = {
  today: "This demo has its own calendar, so the date can differ from today's date. It starts on December 28, 2026 when you open or reset the demo, and moves forward one day for every real day.",
  tour: "A guided tour through every step of the process. It does not change any data.",
  notices: "Updates for the person you are viewing as, such as a file that needs their attention.",
  person: "In this demo you can switch to any of these people to see what each role can do.",
  reset: "Restores the original sample files and deletes everything you changed in this demo.",
} as const;

export const STEP_HELP = {
  items: "Each row is one requirement, such as a license or an insurance policy. Select a row to see its evidence.",
  read: "AI copied this value from the document, together with the exact text it came from.",
  verified: "The source, such as the licensing board, was checked and its result was saved with the date.",
  reviewed: "A coordinator compared the document with the source result and signed off on the item.",
} as const;

export const STAGE_HELP = {
  invited: "The provider has a link to the application form and has not submitted it yet.",
  checking: "Documents are read, sources are checked and issues are resolved. Some items may be waiting for the applicant.",
  ready: "Every item is complete, so the medical director or the committee can decide.",
  network: "The provider was approved and can see members. Monthly monitoring continues until they leave.",
} as const;

export const COLUMN_HELP = {
  next: "What has to happen before this file can move forward.",
  progress: "How many of the required items have been read, verified and reviewed.",
  deadline: "The time limits come from Oklahoma’s credentialing law, which the plan uses as its own target.",
  coordinator: "The person who prepares this file. Coordinators cannot approve or decline.",
  canSee: "Whether a provider may treat members of this health plan.",
  nextReview: "Every provider and organization is reviewed again at least every three years.",
  validFor: "How old a result can be on the day of the decision. If it is older, the source has to be checked again.",
  source: "The organization that can confirm this item. In this prototype most sources are simulated.",
  route: "The medical director can approve a file on their own if no rule sends it to the committee.",
  validUntil: "Results expire, so after this date at least one source has to be checked again before a decision.",
} as const;

export const LINE_STATE_HELP: Record<LineState, string> = {
  ask_applicant: "Something is missing, and only the applicant can provide it. Send them a request.",
  with_applicant: "The applicant was asked for something and has not answered yet.",
  read: "A value is missing or was not read reliably. A person has to enter it or ask the applicant for a new copy.",
  check: "The document has been read. The source still has to be checked.",
  confirm: "One person verified this manually. A second person has to do the same without knowing what the first one found.",
  settle: "There is an open issue. It has to be resolved before the item can be complete.",
  with_colleague: "A question to a colleague is open. The item waits for the answer.",
  review: "The source result is in. A coordinator has to review and sign off on this item.",
  done: "The item has been read, verified and reviewed.",
  barred: "A rule does not allow this provider to be approved.",
};

export const STRENGTH_HELP: Record<Strength, string> = {
  Federal: "Required by a federal rule for Medicare Advantage plans.",
  "Indian health law": "A federal law about Indian health programs. Counsel has to confirm how it applies to a Medicare Advantage plan.",
  State: "Oklahoma law. Counsel has to confirm whether it applies to a Medicare Advantage plan.",
  NCQA: "An accreditation standard. It is binding only if the plan is accredited or a contract requires it.",
  "Plan choice": "Set by the plan itself, not by a law or a standard.",
};
