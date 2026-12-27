// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { DocumentKind, FindingKind, Operator, Outcome, Practitioner, SourceId, Subject } from "./types";

/**
 * What the plan requires, written as data. Compliance can read this file, the Rules page prints it,
 * and `evaluate` applies it. A few rules are in the code that uses them: which lists stop payment (`NO_PAY` in feed.ts),
 * that the committee decides on every facility (evaluate/index.ts), and which statuses of a license can be approved
 * (evaluate/checks.ts).
 * Sources for every rule: docs/reference/rules.md
 */

export type Strength = "Federal" | "Indian health law" | "State" | "NCQA" | "Plan choice";

export interface Citation {
  text: string;
  cite: string;
  strength: Strength;
}

export type Shape =
  | "statement" // only the applicant can say it
  | "work_history"
  | "credential" // a source confirms it is real and in effect
  | "discipline"
  | "cover" // an insurance document
  | "claims"
  | "list" // exclusion-type list: no record is the good answer
  | "accreditation"
  | "identity"
  | "performance"; // the plan's own quality and complaint records

export interface Requirement {
  id: string;
  title: string;
  asks: string;
  track: Subject["kind"];
  per: "subject" | "location" | "owner" | "staff";
  shape: Shape;
  /** Documents that can supply the applicant's side, best first. Empty when nothing is needed from them. */
  documents: DocumentKind[];
  fields: string[];
  /** Null when CMS accepts the document itself. Then a person confirms the reading against the page. */
  source: ((subject: Subject, state: string) => SourceId) | null;
  /** How old the proof may be on the day of the decision. */
  maxAgeDays: number | null;
  /** Not for a medical group. The plan reviews its people instead. */
  facilitiesOnly?: boolean;
  /** Leave out to apply to both a first application and a later full review. */
  only?: "initial" | "recredentialing";
  /** Checked again every month after approval. */
  monthly: boolean;
  /** Data Bank results: hidden from applicants, never sent to a model. */
  restricted?: boolean;
  rules: Citation[];
}

/** Stored with every decision, so an auditor knows which rules it was made under. Change it with the rules. */
export const RULES_VERSION = "2026-12-24.1";

export const PLAN = {
  /** Assumption: the plan's own malpractice minimum. CMS leaves the amount to the plan. */
  minimumCover: { perClaim: 1_000_000, aggregate: 3_000_000 },
  workHistoryYears: 5,
  longestUnexplainedGapMonths: 6,
  surveyAcceptedForMonths: 36,
  reviewMonths: 36,
  closerReviewMonths: 12,
} as const;

/** Oklahoma's clock (36 O.S. 4405.1), kept as the plan's own service target. */
export const CLOCK = {
  tellApplicant: 10,
  startChecks: 7,
  decideClean: 45,
  whole: 180,
  denialNotice: 10,
  payableWithin: 31,
  /** Our choice: how long a colleague has to answer a question about a line. */
  colleague: 3,
  /** Our choice: how long members still find a provider whose name is on an exclusion list and has not been compared. */
  compareName: 1,
} as const;

/** Our choice: after this many tries without an answer, the next step is a person on the phone. */
export const TRIES = 2;

/** A yes to one of these does not rule anyone out. It has to reach the committee, with what the person wrote about it. */
export const DECLARED: Record<string, string> = {
  discipline_disclosed: "action against a license",
  privileges_lost: "lost or limited privileges",
  felony: "a felony conviction",
  work_limits: "a limit on their ability to work",
  illegal_drugs: "current illegal drug use",
};

/** The same for an organization. */
export const DECLARED_BY_ORGANIZATION: Record<string, string> = {
  agency_action: "action by an agency or an accreditor",
  barred_people: "a conviction, or a ban from a federal program",
};

const PSV: Citation = {
  text: "Verify licensure or certification from primary sources, disciplinary status, and eligibility for payment under Medicare.",
  cite: "42 CFR 422.204(b)(2)(i)",
  strength: "Federal",
};
const NO_EXCLUDED: Citation = {
  text: "No contract with, and no payment to, anyone excluded from federal programs.",
  cite: "42 CFR 422.204(b)(4), 422.224",
  strength: "Federal",
};
const MONTHLY: Citation = {
  text: "Check again at least every 30 calendar days between reviews.",
  cite: "NCQA CR 5, Element A",
  strength: "NCQA",
};
const DAYS_120: Citation = { text: "Proof no more than 120 days old on the decision date.", cite: "NCQA CR 3", strength: "NCQA" };
const STANDARDS: Citation = {
  text: "Licensed to operate in the state, and in compliance with state and federal requirements.",
  cite: "42 CFR 422.204(b)(1)(i)",
  strength: "Federal",
};

export const licensingBoard = (subject: Subject, state: string): SourceId => {
  if (state === "TX") return "tx_medical_board";
  const profession = (subject as Practitioner).profession;
  if (profession === "DO") return "ok_osteopathic_board";
  return profession === "NP" ? "ok_nursing_board" : "ok_medical_board";
};
const from = (id: SourceId) => () => id;

/** The requirement of an item, from the id of the item. */
export const requirementOf = (lineId: string): Requirement => REQUIREMENTS.find((r) => r.id === lineId.split(":")[0])!;

export const REQUIREMENTS: Requirement[] = [
  {
    id: "application",
    title: "Signed application",
    asks: "Complete, signed and dated by the practitioner, with a statement that it is correct.",
    track: "practitioner",
    per: "subject",
    shape: "statement",
    documents: ["application"],
    // Certification and controlled drugs decide which other lines apply, so a file cannot move on until they are read.
    fields: ["full_name", "attestation_date", "board_certified", "prescribes_controlled", ...Object.keys(DECLARED)],
    source: null,
    maxAgeDays: 120,
    monthly: false,
    rules: [
      { text: "Written application, signed and dated, with an attestation that it is correct and complete.", cite: "42 CFR 422.204(b)(2)(i)", strength: "Federal" },
      { text: "A statement about limits on the ability to work, a lost license or felony conviction, and lost privileges or discipline.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "A statement about current illegal drug use.", cite: "NCQA CR 3 (secondary sources)", strength: "NCQA" },
      { text: "Information no more than six months old when the decision is made.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "Signed no more than 120 days before the decision. The plan chose this limit itself. NCQA's 2025 guide allows accredited plans 180 days.", cite: "NCQA CR 3", strength: "NCQA" },
    ],
  },
  {
    id: "identity",
    title: "NPI number",
    asks: "The number belongs to this practitioner. An NPI identifies a provider but does not show that they are licensed.",
    track: "practitioner",
    per: "subject",
    shape: "identity",
    documents: ["application"],
    fields: ["npi"],
    source: from("nppes"),
    maxAgeDays: 120,
    monthly: false,
    rules: [{ text: "Match every record to the right person before relying on it.", cite: "Plan procedure", strength: "Plan choice" }],
  },
  {
    id: "license",
    title: "State license",
    asks: "In effect on the decision date, in the state where this location is.",
    track: "practitioner",
    per: "location",
    shape: "credential",
    documents: ["license"],
    fields: ["license_number", "license_state", "license_expires"],
    source: licensingBoard,
    maxAgeDays: 120,
    monthly: true,
    rules: [
      PSV,
      { text: "Primary source only. The license must be in effect at the time of the decision.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "A tribal health program may employ someone licensed in any state.", cite: "25 U.S.C. 1621t", strength: "Indian health law" },
    ],
  },
  {
    id: "discipline",
    title: "Board discipline, every state",
    asks: "Any action against a license in any state, compared with the practitioner's answer.",
    track: "practitioner",
    per: "subject",
    shape: "discipline",
    documents: [],
    fields: [],
    source: (subject) => ((subject as Practitioner).profession === "NP" ? "nursys" : "fsmb"),
    maxAgeDays: 120,
    monthly: true,
    rules: [
      PSV,
      { text: "Sanctions and license limits come from the state board or the Federation of State Medical Boards.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      MONTHLY,
    ],
  },
  {
    id: "training",
    only: "initial",
    title: "Highest training",
    asks: "Residency, or the last program completed.",
    track: "practitioner",
    per: "subject",
    shape: "credential",
    documents: ["training_letter"],
    fields: ["program", "completed_on"],
    source: from("training_program"),
    maxAgeDays: 180,
    monthly: false,
    rules: [{ text: "Verify the highest level of education or training with the program itself.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" }],
  },
  {
    id: "board_certification",
    title: "Board certification",
    asks: "Verified when the practitioner reports a certification. The plan cannot decline a provider only for not having one.",
    track: "practitioner",
    per: "subject",
    shape: "credential",
    documents: ["board_certificate"],
    fields: ["certified_specialty", "certificate_expires"],
    source: from("specialty_board"),
    maxAgeDays: 120,
    monthly: false,
    rules: [
      { text: "Verify with the certifying board if the practitioner says they are certified.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "A denial may not rest solely on a lack of board certification.", cite: "36 O.S. 4405.1(E)(4)", strength: "State" },
    ],
  },
  {
    id: "dea",
    title: "DEA registration",
    asks: "Needed only if they prescribe controlled drugs.",
    track: "practitioner",
    per: "subject",
    shape: "credential",
    documents: ["dea_certificate"],
    fields: ["dea_number", "dea_expires"],
    source: from("dea"),
    maxAgeDays: 120,
    monthly: false,
    rules: [{ text: "A valid DEA or state controlled drug certificate, unless the practitioner does not prescribe.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" }],
  },
  {
    id: "state_drug_registration",
    title: "Oklahoma drug registration",
    asks: "Oklahoma's own registration, required in addition to the federal one.",
    track: "practitioner",
    per: "subject",
    shape: "credential",
    documents: ["state_drug_registration"],
    fields: ["registration_number", "registration_expires"],
    source: from("ok_narcotics_bureau"),
    maxAgeDays: 120,
    monthly: false,
    rules: [{ text: "Anyone who prescribes controlled drugs in Oklahoma registers with the Bureau of Narcotics.", cite: "63 O.S. 2-302", strength: "State" }],
  },
  {
    id: "malpractice_cover",
    title: "Malpractice coverage",
    asks: "In force, and at least the plan's minimum of $1 million per claim and $3 million a year.",
    track: "practitioner",
    per: "location",
    shape: "cover",
    documents: ["insurance", "federal_tort_letter"],
    fields: ["insured_name", "per_claim", "aggregate", "policy_expires"],
    source: null,
    maxAgeDays: null,
    monthly: false,
    rules: [
      { text: "Current coverage that meets the plan's requirement. The certificate is acceptable proof.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "Employees of a tribal health program are covered by the Federal Tort Claims Act for work inside its federal contract.", cite: "25 U.S.C. 5321(d)", strength: "Indian health law" },
    ],
  },
  {
    id: "claims_history",
    title: "Malpractice and adverse action reports",
    asks: "Reports held by the National Practitioner Data Bank.",
    track: "practitioner",
    per: "subject",
    shape: "claims",
    documents: [],
    fields: [],
    source: from("npdb"),
    maxAgeDays: 120,
    monthly: true,
    restricted: true,
    rules: [
      { text: "Settlements and judgments come from the insurer or the Data Bank.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "Data Bank results are used only for this review and are not passed on.", cite: "45 CFR 60.20", strength: "Federal" },
      DAYS_120,
    ],
  },
  {
    id: "work_history",
    only: "initial",
    title: "Work history",
    asks: "The last five years, with any gap over six months explained.",
    track: "practitioner",
    per: "subject",
    shape: "work_history",
    documents: ["application"],
    fields: ["job"],
    source: null,
    maxAgeDays: 180,
    monthly: false,
    rules: [
      { text: "The application covers at least five years of work history.", cite: "Medicare Managed Care Manual ch. 6, 60.3", strength: "Federal" },
      { text: "Gaps over six months are explained.", cite: "NCQA CR 3 (secondary sources)", strength: "NCQA" },
    ],
  },
  {
    id: "exclusion",
    title: "Federal exclusion list",
    asks: "Not barred from federal health programs by the Office of Inspector General.",
    track: "practitioner",
    per: "subject",
    shape: "list",
    documents: [],
    fields: [],
    source: from("oig_exclusions"),
    maxAgeDays: 30,
    monthly: true,
    rules: [
      NO_EXCLUDED,
      { text: "A name match has to be confirmed with a Social Security number.", cite: "OIG search guidance", strength: "Federal" },
      MONTHLY,
    ],
  },
  {
    id: "preclusion",
    title: "Medicare Preclusion List",
    asks: "Not on the CMS list of providers who cannot be paid.",
    track: "practitioner",
    per: "subject",
    shape: "list",
    documents: [],
    fields: [],
    source: from("cms_preclusion"),
    maxAgeDays: 30,
    monthly: true,
    rules: [{ text: "Follow the Preclusion List rules.", cite: "42 CFR 422.204(c), 422.222", strength: "Federal" }, MONTHLY],
  },
  {
    id: "opt_out",
    title: "Medicare opt-out",
    asks: "Has not opted out of Medicare.",
    track: "practitioner",
    per: "subject",
    shape: "list",
    documents: [],
    fields: [],
    source: from("cms_opt_out"),
    maxAgeDays: 30,
    monthly: true,
    rules: [{ text: "A plan may not pay practitioners who opted out, apart from emergency and urgent care.", cite: "42 CFR 422.220", strength: "Federal" }],
  },
  {
    id: "performance",
    only: "recredentialing",
    title: "Record with this plan",
    asks: "Complaints, appeals and quality results since the last credentialing decision.",
    track: "practitioner",
    per: "subject",
    shape: "performance",
    documents: [],
    fields: [],
    source: from("plan_records"),
    maxAgeDays: 120,
    monthly: false,
    rules: [{ text: "Recredentialing at least every three years, including quality, complaint and appeal data as well as new checks.", cite: "42 CFR 422.204(b)(2)(ii)", strength: "Federal" }],
  },
  {
    id: "facility_application",
    title: "Signed application and ownership",
    asks: "Signed by an officer, listing everyone who owns 5% or more and any past agency action.",
    track: "organization",
    per: "subject",
    shape: "statement",
    documents: ["ownership"],
    fields: ["legal_name", "attestation_date", ...Object.keys(DECLARED_BY_ORGANIZATION), "owner"],
    source: null,
    maxAgeDays: 180,
    monthly: false,
    rules: [
      { text: "A documented process for every contracted provider. The 5% line is this plan's choice, and the one Medicare uses.", cite: "42 CFR 422.204(b), CMS-855A sections 5 and 6", strength: "Plan choice" },
      { text: "The same questions about sanctions and convictions that Medicare asks a facility.", cite: "CMS-855A section 3", strength: "Plan choice" },
    ],
  },
  {
    id: "facility_identity",
    title: "NPI number of the organization",
    asks: "The number belongs to this organization. An NPI identifies a provider but does not show that it is licensed.",
    track: "organization",
    per: "subject",
    shape: "identity",
    documents: ["ownership"],
    fields: ["npi"],
    source: from("nppes"),
    maxAgeDays: 120,
    monthly: false,
    rules: [{ text: "Match every record to the right organization before relying on it.", cite: "Plan procedure", strength: "Plan choice" }],
  },
  {
    id: "facility_license",
    title: "State facility license",
    asks: "Licensed by the Oklahoma State Department of Health.",
    track: "organization",
    facilitiesOnly: true,
    per: "location",
    shape: "credential",
    documents: ["facility_license", "license_letter"],
    fields: ["license_number", "license_expires"],
    source: from("ok_health_department"),
    maxAgeDays: 120,
    monthly: true,
    rules: [
      STANDARDS,
      { text: "A facility operated by the Indian Health Service, a tribe, a tribal organization or an urban Indian organization can take part in a federal health care program without a state license if it meets all the standards for one. Whether this also applies to a plan's credentialing is a question for counsel.", cite: "25 U.S.C. 1647a(a)(2)", strength: "Indian health law" },
      { text: "This does not apply to a facility that is excluded, or whose license the state has suspended or revoked.", cite: "25 U.S.C. 1647a(b)(1)", strength: "Indian health law" },
    ],
  },
  {
    id: "medicare_agreement",
    title: "Medicare provider agreement",
    asks: "Home health agencies, hospitals and nursing facilities need one with CMS.",
    track: "organization",
    facilitiesOnly: true,
    per: "subject",
    shape: "credential",
    documents: ["medicare_agreement"],
    fields: ["ccn"],
    source: from("cms_certification"),
    maxAgeDays: 120,
    monthly: true,
    rules: [{ text: "Basic benefits may only come from providers of services that have an agreement with CMS.", cite: "42 CFR 422.204(b)(3)", strength: "Federal" }],
  },
  {
    id: "accreditation",
    title: "Accreditation or inspection",
    asks: "Accredited, or passed a government survey in the last 36 months.",
    track: "organization",
    facilitiesOnly: true,
    per: "subject",
    shape: "accreditation",
    documents: ["accreditation", "survey_report"],
    fields: ["accreditor", "accreditation_expires"],
    source: from("accreditor"),
    maxAgeDays: 120,
    monthly: false,
    rules: [
      { text: "Approved by an accrediting body, or meets standards the plan sets itself.", cite: "42 CFR 422.204(b)(1)(ii)", strength: "Federal" },
      { text: "Without accreditation, an on-site assessment. A recent government survey can be used instead.", cite: "NCQA CR 7", strength: "NCQA" },
    ],
  },
  {
    id: "facility_cover",
    title: "Liability coverage",
    asks: "In force, and at least the plan's minimum.",
    track: "organization",
    per: "subject",
    shape: "cover",
    documents: ["insurance", "federal_tort_letter"],
    fields: ["insured_name", "per_claim", "aggregate", "policy_expires"],
    source: null,
    maxAgeDays: null,
    monthly: false,
    rules: [
      { text: "Current liability insurance.", cite: "Common plan policy", strength: "Plan choice" },
      { text: "A tribe or tribal organization is covered by the Federal Tort Claims Act for work under its federal contract. The Indian Health Service is covered as a federal agency.", cite: "25 U.S.C. 5321(d), 28 U.S.C. 2671-2680", strength: "Indian health law" },
    ],
  },
  {
    id: "facility_exclusion",
    title: "Exclusion list, the facility",
    asks: "The organization itself is not excluded.",
    track: "organization",
    per: "subject",
    shape: "list",
    documents: [],
    fields: [],
    source: from("oig_exclusions"),
    maxAgeDays: 30,
    monthly: true,
    rules: [NO_EXCLUDED, MONTHLY],
  },
  {
    id: "facility_preclusion",
    title: "Preclusion List, the facility",
    asks: "The organization is not on the CMS list.",
    track: "organization",
    per: "subject",
    shape: "list",
    documents: [],
    fields: [],
    source: from("cms_preclusion"),
    maxAgeDays: 30,
    monthly: true,
    rules: [{ text: "Follow the Preclusion List rules.", cite: "42 CFR 422.204(c), 422.222", strength: "Federal" }],
  },
  {
    id: "owner_exclusion",
    title: "Exclusion list, each owner",
    asks: "No owner of the facility is excluded. The Preclusion List has missed excluded owners before, so each owner is checked separately.",
    track: "organization",
    per: "owner",
    shape: "list",
    documents: [],
    fields: [],
    source: from("oig_exclusions"),
    maxAgeDays: 30,
    monthly: true,
    rules: [
      NO_EXCLUDED,
      { text: "Plans paid $72 million to providers missing from the Preclusion List, some because an excluded owner was not caught.", cite: "OIG data brief A-02-24-01013, Sept 2026", strength: "Plan choice" },
    ],
  },
  {
    id: "staff_exclusion",
    title: "Exclusion list, each person on the roster",
    asks: "No one who works there is excluded. People with their own file are checked on that file.",
    track: "organization",
    per: "staff",
    shape: "list",
    documents: [],
    fields: [],
    source: from("oig_exclusions"),
    maxAgeDays: 30,
    monthly: true,
    rules: [{ text: "No contract with an organization that employs an excluded person to give care.", cite: "42 CFR 422.204(b)(4), 422.752(a)(8)", strength: "Federal" }, MONTHLY],
  },
];

export const HOSPITAL = "Hospital";
/** Not a facility: federal rules ask the plan to review each of its people (42 CFR 422.204(b)(2)). */
export const MEDICAL_GROUP = "Medical group";
export const isGroup = (subject: Subject) => subject.kind === "organization" && subject.facilityType === MEDICAL_GROUP;

/** The kinds that can apply on this site, and what the choice is called. The state health department licenses the first five. */
export const FACILITY_TYPES: Record<string, string> = {
  [HOSPITAL]: "Hospital",
  "Home health agency": "Home health agency",
  "Skilled nursing facility": "Skilled nursing facility",
  "Surgery center": "Surgery center",
  Hospice: "Hospice",
  [MEDICAL_GROUP]: "Medical group or clinic",
};

/** What an organization can answer when we ask who operates it. The first three are stored, and the last one says that no exception applies. */
export const OPERATORS: Record<Operator, string> = {
  ihs: "The Indian Health Service",
  tribe: "A tribe or tribal organization",
  urban: "An urban Indian organization",
};
export const OPERATED_BY: Record<string, string> = { ...OPERATORS, other: "None of these" };
export const isOperator = (answer: string): answer is Operator => Object.hasOwn(OPERATORS, answer);

/** Whose facilities can have a letter in place of a state license (25 U.S.C. 1647a(a)(2)). */
export const LETTER_FOR_LICENSE: ReadonlySet<string> = new Set<Operator>(["ihs", "tribe", "urban"]);
/**
 * Whose facilities the Federal Tort Claims Act covers. An urban Indian organization is not in 25 U.S.C. 5321(d). It can be
 * covered under another law, and this app has no rule for that.
 */
export const LETTER_FOR_POLICY: ReadonlySet<string> = new Set<Operator>(["ihs", "tribe"]);

export const isFor = (requirement: Requirement, subject: Subject) =>
  requirement.track === subject.kind && !(requirement.facilitiesOnly && subject.kind === "organization" && subject.facilityType === MEDICAL_GROUP);

export const SOURCE_NAMES: Record<SourceId, string> = {
  nppes: "NPI registry (NPPES)",
  ok_medical_board: "Oklahoma Medical Board",
  ok_osteopathic_board: "Oklahoma Board of Osteopathic Examiners",
  ok_nursing_board: "Oklahoma Board of Nursing",
  tx_medical_board: "Texas Medical Board",
  fsmb: "Federation of State Medical Boards",
  nursys: "Nursys, the national nurse license database",
  specialty_board: "Certifying board",
  training_program: "Training program",
  dea: "DEA registration check",
  ok_narcotics_bureau: "Oklahoma Bureau of Narcotics",
  insurer: "Insurer",
  npdb: "National Practitioner Data Bank",
  oig_exclusions: "OIG exclusion list",
  sam: "SAM.gov",
  cms_preclusion: "CMS Preclusion List",
  cms_opt_out: "CMS opt-out list",
  ok_health_department: "Oklahoma State Department of Health",
  cms_certification: "CMS certification records",
  accreditor: "Accrediting body",
  plan_records: "Plan quality and complaint records",
};

/** What a person records after a manual check when the source does not have the facility at all. */
export const NO_RECORD = "No record";

/** Without one of these in effect, federal rules leave the plan no choice (42 CFR 422.204(b)). */
export const MUST_BE_IN_EFFECT: ReadonlySet<string> = new Set(["license", "facility_license", "medicare_agreement"]);

/**
 * How each kind of problem can be settled by a person. A kind that is not listed can only be fixed with new evidence,
 * so nobody can wave through ended insurance or a source that is down. A license that is not in effect can go to the
 * committee, but only to be declined: once a person has confirmed it, the file cannot be approved.
 */
export const SETTLED_BY: Partial<Record<FindingKind, Outcome[]>> = {
  mismatch: ["explained", "for_committee"],
  gap: ["explained", "for_committee"],
  not_in_effect: ["for_committee"],
  board_action: ["for_committee"],
  not_disclosed: ["for_committee"],
  disclosed: ["for_committee"],
  declared: ["for_committee"],
  changed: ["explained", "for_committee"],
  taken_back: ["for_committee"],
  owner_gone: ["explained", "for_committee"],
  claims_history: ["for_committee"],
  possible_match: ["not_the_same_person", "same_person"],
  license_exemption: ["accepted_alternative", "for_committee"],
  facility_exemption: ["accepted_alternative", "for_committee"],
  tort_cover: ["accepted_alternative", "for_committee"],
  low_cover: ["for_committee"],
  accreditation_lapsed: ["accepted_alternative", "for_committee"],
};

/** Settling one of these takes judgment, so the file stops being clean and goes to the committee. The Rules page prints this list. */
export const NEEDS_COMMITTEE: Partial<Record<FindingKind, string>> = {
  not_in_effect: "A license or Medicare agreement that is not in effect. In this case, the committee can only decline the provider.",
  board_action: "Any action by a board or agency, past or current.",
  not_disclosed: "An action that was not disclosed on the application.",
  disclosed: "An action the applicant reported that no board has on record.",
  declared: "Action against a license, lost privileges, a felony conviction, a limit on the ability to work or illegal drug use, reported by the applicant.",
  taken_back: "An answer that changed from yes on an earlier form to no on the new one.",
  owner_gone: "An owner who, according to the new form, no longer owns 5 percent or more of the facility.",
  claims_history: "A malpractice or adverse action report in the Data Bank.",
  license_exemption: "A license from another state, used under the tribal health program exemption.",
  facility_exemption: "A letter instead of a state license, for a facility operated by the Indian Health Service, a tribe or tribal organization, or an urban Indian organization.",
  tort_cover: "Federal tort coverage in place of a policy.",
  low_cover: "Malpractice or liability coverage below the plan's minimum.",
  accreditation_lapsed: "A government survey in place of accreditation.",
};
