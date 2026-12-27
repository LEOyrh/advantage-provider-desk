// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { EvidenceRecord } from "./evidence";

/** The types that the rules use. They are plain data, so the rules can be tested without a database. */

export type Role = "coordinator" | "medical_director" | "committee_chair" | "compliance" | "recruiter" | "applicant";

export interface Person {
  id: string;
  name: string;
  role: Role;
  /** Applicants only: the one file they can open. */
  caseId: string | null;
}

export interface Location {
  id: string;
  name: string;
  city: string;
  state: string;
  /** Run by a tribal health program under a self-determination contract or compact. */
  tribalProgram: boolean;
  /** The tribal license exemption only covers a practitioner who is employed there. */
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

/**
 * A result from the exclusion list that had this person's name while checking an organization where they work. It also
 * counts on the person's own file.
 */
export interface NamedAtWork {
  place: string;
  on: string;
  answer: SourceAnswer;
  /**
   * The names that a person ruled out, there or on the provider's own file, with the date. `sameAs` is
   * `Finding.sameAs`.
   */
  ruledOut: { sameAs: string; on: string }[];
}

/** The last confirmed match of a provider or an owner on a list, from any file. */
export interface Elsewhere {
  /** The ID of the matching item on a file about this provider. */
  line: string;
  /** The organization whose file has the confirmation. Null if it was an earlier file of the same provider. */
  place: string | null;
  on: string;
  /** The day the committee approved the provider again. Null while the match is in effect. */
  over: string | null;
}

export interface Owner {
  id: string;
  name: string;
  share: number;
}

/** A person on an organization's roster. The ID is their NPI. */
export interface Staff {
  id: string;
  name: string;
  /** True if the person is in the network. They are then checked on their own and not again here. */
  own: boolean;
  /** A match on the exclusion list was confirmed on any file and hasn't ended. */
  excluded: boolean;
  /** The last day on which a person confirmed that match. */
  confirmedOn: string | null;
  /** The day an earlier confirmed match ended. */
  clearedOn: string | null;
  leftOn: string | null;
}

/** Facility operators with special rules in federal law (25 U.S.C. 1647a, 5321(d)). */
export type Operator = "ihs" | "tribe" | "urban";

export interface Organization {
  kind: "organization";
  id: string;
  name: string;
  npi: string;
  facilityType: string;
  /** The operator named in the application. Missing if it is someone else or the question was never asked. */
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
  assignedTo: string;
  subject: Subject;
  /** The earlier decided file, when a provider applies again after a decline. */
  follows?: string;
  /** Recredentialing only: the day it is due. */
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
  /** The location or owner this document is about, if it isn't about the whole file. */
  target: string | null;
  body: string;
  receivedOn: string;
  requestId: string | null;
}

/** A value copied from a document, with the words it came from. */
export interface Reading {
  id: string;
  documentId: string;
  field: string;
  value: string;
  quote: string;
  readBy: "ai" | "person";
  /** Model and prompt version for AI, or the ID of the person who read it. */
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
 * A result from a source. A missing field that the rules need counts as a problem, so a source without any actions must
 * return `actions: []` and not leave it out.
 */
export interface SourceAnswer {
  /** Whether there is a record. For exclusion lists, true means that a name matched. */
  found: boolean;
  /** The name on the record, as the source writes it. */
  name?: string;
  number?: string;
  status?: string;
  /** YYYY-MM-DD. */
  expires?: string;
  detail?: string;
  actions?: { on: string; text: string }[];
  /** `since` is the first day on the list, if the list shows it. */
  matches?: { name: string; birthDate?: string; npi?: string; since?: string; text: string }[];
}

export interface SourceCheck {
  id: string;
  requirementId: string;
  target: string | null;
  source: SourceId;
  /** "down" means that the source didn't respond. It says nothing about the provider. */
  outcome: "answered" | "down";
  answer: SourceAnswer | null;
  checkedOn: string;
  method: "automatic" | "by_hand";
  /** Manual checks only: how the person did it. */
  reference: string | null;
  /** The person who started the check or did it manually. Null for checks in the sample data. */
  checkedBy: string | null;
  /**
   * The check on an earlier file that this was copied from. It shows a problem from then and isn't a result for today.
   */
  copyOf?: string;
}

/** A named person's review of one item, tied to the evidence they saw. */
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
  /** Hash of the evidence the person saw. The resolution stops counting when the evidence changes. */
  fingerprint: string;
  /** The name or action it is about, see `Finding.sameAs`. Rows from before version 0.15 don't have it. */
  sameAs?: string | null;
  outcome: Outcome;
  reason: string;
  /** How the Social Security number was compared. Required to resolve a possible match on the exclusion list. */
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
  /**
   * The problems that this request covers. Null for requests from before this was stored, which cover every problem on
   * the item.
   */
  about?: string[] | null;
  /** The day all of those problems were resolved. The request stays closed, even if a new problem appears later. */
  endedOn?: string | null;
}

/** A question about one item for one colleague. */
export interface Escalation {
  id: string;
  lineId: string;
  to: string;
  question: string;
  askedBy: string;
  askedOn: string;
  dueOn: string;
  /** Null until the colleague answers or the question is withdrawn. */
  reply: { kind: "answered" | "taken_back"; says: string | null; by: string; on: string } | null;
}

export type Grounds = "excluded" | "license" | "conduct" | "standards" | "unfinished" | "board_certification_only";

export interface Decision {
  /** Set by the database. A later decision has a higher number, even on the same day. */
  seq?: number;
  outcome: "approved" | "declined";
  route: "medical_director" | "committee";
  decidedBy: string;
  decidedOn: string;
  reason: string;
  /** Declines only: the category of the reason. */
  grounds: Grounds | null;
  /** Approvals only: the number of months until recredentialing is due. */
  reviewInMonths: number | null;
  /** Committee only. */
  votesFor: number | null;
  votesAgainst: number | null;
  /**
   * Declines only: the second reviewer, who confirmed the decline, see `ProposedDecline`. On declines from before that
   * step existed, the chair only named this person.
   */
  fairnessReviewer: string | null;
  /** The whole file as it was when the decision was signed, and the hash of that record. */
  evidence: EvidenceRecord;
  evidenceHash: string;
}

/**
 * A decline signed by the committee chair. It isn't final until the second reviewer confirms it, so nobody outside the
 * plan is notified and nothing in the network changes.
 */
export interface ProposedDecline {
  id: string;
  by: string;
  on: string;
  reason: string;
  grounds: Grounds;
  votesFor: number;
  votesAgainst: number;
  /** The only person who can confirm it or send it back. */
  reviewer: string;
  /** Hash of all the evidence on the day the chair signed. */
  evidenceHash: string;
  /** How it ended, or null while it waits. "lapsed" means that the evidence changed, so nobody had to sign the end. */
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
  /** Oldest first. Only one at a time can be open. */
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
