// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { EvidenceRecord } from "./evidence";

/** The words this system uses. Everything here is plain data, so the rules can be tested without a database. */

export type Role = "coordinator" | "medical_director" | "committee_chair" | "compliance" | "recruiter" | "applicant";

export interface Person {
  id: string;
  name: string;
  role: Role;
  /** Set only for applicants: the one case they may open. */
  caseId: string | null;
}

export interface Location {
  id: string;
  name: string;
  city: string;
  state: string;
  /** Run by a tribal health program under a self-determination contract or compact. */
  tribalProgram: boolean;
  /** Is the practitioner employed there? The tribal license exemption covers employees only. */
  employed: boolean;
}

export interface Practitioner {
  kind: "practitioner";
  id: string;
  name: string;
  formerNames: string[];
  birthDate: string;
  npi: string;
  profession: "MD" | "DO" | "NP";
  specialty: string;
  locations: Location[];
  confirmed?: Elsewhere[];
  namedAtWork?: NamedAtWork[];
}

/** The exclusion list was asked about somebody for a place where they work, and it had the name. That says as much on a file of their own. */
export interface NamedAtWork {
  place: string;
  on: string;
  answer: SourceAnswer;
  /** The names that somebody compared there, or on a file of their own, and ruled out, by `Finding.sameAs`, and the day of it. */
  ruledOut: { sameAs: string; on: string }[];
}

/** Somebody confirmed on a file that a provider, or an owner, is on a list. If it happened more than once, this is the last time. */
export interface Elsewhere {
  /** The line it belongs to on a file about them. */
  line: string;
  /** Where they work, if it was on the file of that place. Null for an earlier file of their own. */
  place: string | null;
  on: string;
  /** The day the committee let them back in. Null while it is not over. */
  over: string | null;
}

export interface Owner {
  id: string;
  name: string;
  share: number;
}

/** Somebody on the roster of an organization. Their number is their id. */
export interface Staff {
  id: string;
  name: string;
  /** In the network themselves. Then the plan checks them there, and not once more here. */
  own: boolean;
  /** Confirmed on the exclusion list on any file, and that is not over. */
  excluded: boolean;
  /** The last day on which somebody confirmed them on that list. */
  confirmedOn: string | null;
  /** They were confirmed once, and since this day that is over. */
  clearedOn: string | null;
  leftOn: string | null;
}

/** The operators of a facility for which federal law has rules of its own (25 U.S.C. 1647a, 5321(d)). */
export type Operator = "ihs" | "tribe" | "urban";

export interface Organization {
  kind: "organization";
  id: string;
  name: string;
  npi: string;
  facilityType: string;
  /** What the application says about who operates it. Left out for everybody else, and for whoever was never asked. */
  operatedBy?: Operator;
  locations: Location[];
  owners: Owner[];
  confirmed?: Elsewhere[];
  staff: Staff[];
}

export type Subject = Practitioner | Organization;

export type CaseReason = "initial" | "recredentialing" | "monitoring";

export interface CaseRecord {
  id: string;
  reason: CaseReason;
  receivedOn: string;
  /** The coordinator who works the file. */
  assignedTo: string;
  subject: Subject;
  /** The decided file they applied with before, for a new application after a no. */
  follows?: string;
  /** For a full review: the day the last one runs out. */
  dueOn?: string;
}

export type DocumentKind =
  | "application"
  | "license"
  | "board_certificate"
  | "training_letter"
  | "dea_certificate"
  | "state_drug_registration"
  | "insurance"
  | "federal_tort_letter"
  | "explanation"
  | "facility_license"
  | "license_letter"
  | "medicare_agreement"
  | "accreditation"
  | "survey_report"
  | "ownership";

export interface CaseDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  /** Which location or owner this document is about, when that matters. */
  target: string | null;
  body: string;
  receivedOn: string;
  /** The request it answers, if someone asked for it. */
  requestId: string | null;
}

/** A value copied out of a document, with the words it came from. */
export interface Reading {
  id: string;
  documentId: string;
  field: string;
  value: string;
  quote: string;
  readBy: "ai" | "person";
  /** Model and prompt version for AI, person id for a person. */
  reader: string;
  grounded: boolean;
}

export type SourceId =
  | "nppes"
  | "ok_medical_board"
  | "ok_osteopathic_board"
  | "ok_nursing_board"
  | "tx_medical_board"
  | "fsmb"
  | "nursys"
  | "specialty_board"
  | "training_program"
  | "dea"
  | "ok_narcotics_bureau"
  | "insurer"
  | "npdb"
  | "oig_exclusions"
  | "sam"
  | "cms_preclusion"
  | "cms_opt_out"
  | "ok_health_department"
  | "cms_certification"
  | "accreditor"
  | "plan_records";

/**
 * What a source said. An answer that leaves out something the rules need is not a pass, so an adapter that has no
 * actions to report says `actions: []`, and never leaves them out.
 */
export interface SourceAnswer {
  /** Is there a record? For exclusion lists this means a name matched. */
  found: boolean;
  /** Whose record it is, as the source writes it. */
  name?: string;
  number?: string;
  status?: string;
  /** YYYY-MM-DD. */
  expires?: string;
  detail?: string;
  actions?: { on: string; text: string }[];
  /** `since` is the first day on the list, where the list says it. */
  matches?: { name: string; birthDate?: string; npi?: string; since?: string; text: string }[];
}

export interface SourceCheck {
  id: string;
  requirementId: string;
  target: string | null;
  source: SourceId;
  /** "down" is an answer about the source, never about the provider. */
  outcome: "answered" | "down";
  answer: SourceAnswer | null;
  checkedOn: string;
  method: "automatic" | "by_hand";
  /** How a person did it, when done by hand. */
  reference: string | null;
  /** The person who asked, or who did it by hand. Null for the checks that were made before the demo opens. */
  checkedBy: string | null;
  /** The check on an earlier file that this is a copy of. It says what was wrong then, and is no answer for today. */
  copyOf?: string;
}

/** A named person confirming one line of the file. Tied to the evidence they saw. */
export interface LineReview {
  id: string;
  lineId: string;
  fingerprint: string;
  reviewedBy: string;
  reviewedOn: string;
}

export type FindingKind =
  | "missing"
  | "unreadable"
  | "expired"
  | "out_of_date"
  | "source_down"
  | "second_look"
  | "hands_differ"
  | "not_found"
  | "unclear"
  | "mismatch"
  | "gap"
  | "not_in_effect"
  | "board_action"
  | "not_disclosed"
  | "disclosed"
  | "declared"
  | "changed"
  | "taken_back"
  | "owner_gone"
  | "claims_history"
  | "possible_match"
  | "license_exemption"
  | "facility_exemption"
  | "tort_cover"
  | "low_cover"
  | "accreditation_lapsed";

export type Outcome = "explained" | "not_the_same_person" | "same_person" | "accepted_alternative" | "for_committee";

export interface Resolution {
  id: string;
  findingId: string;
  /** Hash of the evidence the person was looking at. If the evidence changes, this stops counting. */
  fingerprint: string;
  /** The name, or the action, that it is about, see `Finding.sameAs`. Rows from before version 0.15 do not have it. */
  sameAs?: string | null;
  outcome: Outcome;
  reason: string;
  /** Record of the Social Security number check. Required to settle a possible exclusion match. */
  identityCheck: string | null;
  resolvedBy: string;
  resolvedOn: string;
}

export interface ApplicantRequest {
  id: string;
  requirementId: string;
  target: string | null;
  message: string;
  sentBy: string;
  sentOn: string;
  dueOn: string;
  /** The problems that were open on its line that day. It counts for no other. Null for one from before this was kept, which counts for all. */
  about?: string[] | null;
  /** The day all of that was settled. It stays over, whatever goes wrong there later. */
  endedOn?: string | null;
}

/** A question about one line, for one colleague. */
export interface Escalation {
  id: string;
  lineId: string;
  to: string;
  question: string;
  askedBy: string;
  askedOn: string;
  dueOn: string;
  /** What came of it. Null while the colleague has not answered. */
  reply: { kind: "answered" | "taken_back"; says: string | null; by: string; on: string } | null;
}

export type Grounds = "excluded" | "license" | "conduct" | "standards" | "unfinished" | "board_certification_only";

export interface Decision {
  /** Later decisions have higher numbers, also on the same day. The database gives it. */
  seq?: number;
  outcome: "approved" | "declined";
  route: "medical_director" | "committee";
  decidedBy: string;
  decidedOn: string;
  reason: string;
  /** Declines only: what the decision rests on. */
  grounds: Grounds | null;
  /** Approvals only: when the next full review is due. */
  reviewInMonths: number | null;
  /** Committee only. */
  votesFor: number | null;
  votesAgainst: number | null;
  /** Declines only: the second reviewer. This person has confirmed it, see `ProposedDecline`. On declines from before that step, the chair only named them. */
  fairnessReviewer: string | null;
  /** The whole file as it stood when this was signed, and the hash of exactly that. */
  evidence: EvidenceRecord;
  evidenceHash: string;
}

/**
 * A decline that the committee chair has signed. It is no decision until the second reviewer has confirmed it, so
 * nobody outside the plan hears of it, and nothing in the network changes.
 */
export interface ProposedDecline {
  id: string;
  by: string;
  on: string;
  reason: string;
  grounds: Grounds;
  votesFor: number;
  votesAgainst: number;
  /** The one person who can confirm it or send it back. */
  reviewer: string;
  /** Hash of all the evidence on the day the chair signed. */
  evidenceHash: string;
  /** What came of it. Null while it waits. When the evidence has changed, it is over without anybody signing that. */
  end: { kind: "confirmed" | "sent_back" | "withdrawn" | "lapsed"; reason: string | null; by: string | null; on: string } | null;
}

export interface CaseFile {
  record: CaseRecord;
  documents: CaseDocument[];
  readings: Reading[];
  checks: SourceCheck[];
  reviews: LineReview[];
  resolutions: Resolution[];
  requests: ApplicantRequest[];
  escalations: Escalation[];
  /** Oldest first. Only one at a time can be without an end. */
  proposedDeclines: ProposedDecline[];
  decision: Decision | null;
}

export interface Membership {
  providerId: string;
  status: "active" | "ended";
  since: string;
  nextReviewOn: string | null;
  endedOn: string | null;
}
