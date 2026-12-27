// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { normalizePersonName } from "@/domain/names";
import { couldBeReal } from "@/domain/npi";
import type { SourceAnswer, SourceId, Subject } from "@/domain/types";
import { madeUpPaper, nothingPrepared } from "@/seed/made-up";
import { ALL_PAPERS, CASES } from "@/seed/world";

/**
 * Where the app looks things up in outside sources. Everything behind `ask` is simulated in this prototype.
 *
 * A real source could be a public API (NPI registry, SAM.gov), a monthly file (OIG, CMS), a verification vendor or a person
 * on the phone. The answer would have the same shape, so the rules and the pages would stay as they are, but the callers
 * would change. `ask` is synchronous, and server/commands.ts and server/screening.ts call it inside an open transaction. A
 * real source takes time to answer, so it has to be asked before the transaction starts. commands.ts already does that for
 * the NPI registry, see registry.ts.
 */

export interface Question {
  source: SourceId;
  requirementId: string;
  subject: Subject;
  /** A location, an owner or someone on the roster, when the question is about one. */
  target: string | null;
  /** What the file calls them, for an owner that only the form names. */
  name?: string;
  /** How many times this has been asked before. */
  attempt: number;
  on: string;
}

export type Reply = { outcome: "answered"; answer: SourceAnswer } | { outcome: "down" };

export function ask(question: Question): Reply {
  // Nothing may be made up about a real person. Whoever calls this has made sure already, and this is the last chance to.
  if ([question.subject.npi, question.target ?? ""].some(couldBeReal)) return { outcome: "down" };
  const special = SPECIAL[`${question.subject.id}/${question.source}`]?.(question);
  return special ?? { outcome: "answered", answer: ordinaryAnswer(question) };
}

/** The interesting records. Everyone else gets a plain, clean answer. */
const SPECIAL: Record<string, (question: Question) => Reply | null> = {
  "kessler/fsmb": () => ({
    outcome: "answered",
    answer: {
      found: true,
      name: "Renata Kessler",
      actions: [
        {
          on: "2022-05-13",
          text: "Texas Medical Board, public reprimand for late operative notes. A record keeping course was required and completed.",
        },
      ],
    },
  }),

  "kessler/npdb": () => ({
    outcome: "answered",
    answer: {
      found: true,
      name: "Renata Kessler-Boyd", // The Data Bank answers about the person the plan asked for.
      actions: [{ on: "2019-09-20", text: "Malpractice settlement, $185,000. Delayed diagnosis of a bile duct injury after surgery. No admission of fault." }],
    },
  }),

  // Down for the first two tries, then back. A person can also check by hand at any point.
  "tillery/ok_osteopathic_board": ({ attempt }) => (attempt < 2 ? { outcome: "down" } : null),

  "redbud/accreditor": () => ({
    outcome: "answered",
    answer: { found: true, name: "Redbud Trail Home Health", status: "Lapsed", expires: "2026-09-30", detail: "Accredited until September 30, 2026. The renewal was not completed." },
  }),

  "hartwell/ok_medical_board": ({ on }) =>
    on < "2026-12-15"
      ? null
      : {
          outcome: "answered",
          answer: {
            found: true,
            name: "Lena Hartwell",
            number: "OK-DEMO-00078",
            status: "Suspended",
            detail: "Emergency suspension on December 15, 2026, while the board investigates prescribing.",
          },
        },
  "hartwell/fsmb": ({ on }) =>
    on < "2026-12-15"
      ? null
      : {
          outcome: "answered",
          answer: {
            found: true,
            name: "Lena Hartwell",
            actions: [{ on: "2026-12-15", text: "Oklahoma State Board of Medical Licensure and Supervision, emergency suspension while it investigates prescribing." }],
          },
        },
};

/** The people on the made-up exclusion list. Most entries in the real one have no NPI, so both are searched by name. */
const EXCLUDED: NonNullable<SourceAnswer["matches"]> = [
  { name: "James Calloway", birthDate: "1961-02-17", since: "2014-09-18", text: "Listed in Florida, born 1961, excluded in 2014 for health care fraud. This applicant was born in 1978." },
  { name: "Victor Stroud", since: "2021-05-20", text: "Listed in Oklahoma, excluded in 2021 for false billing at a home health agency." },
  // On the staff of the hospital. The list means someone else.
  { name: "Leon Mabry", since: "2019-10-20", text: "Listed in Arkansas, a nurse aide born in 1991, excluded in 2019 after a conviction for patient abuse." },
  // On the list the medical group sends in the demo. Here the list means the same person.
  { name: "Carla Dunmore", since: "2024-03-20", text: "Listed in Oklahoma, a nurse, excluded in 2024 when her license was revoked." },
];

function onExclusionList({ requirementId, subject, target, name: called }: Question): SourceAnswer {
  const people = subject.kind === "organization" ? [...subject.owners, ...subject.staff] : [];
  // An owner that only the form names is not in the profile yet.
  const name = ["owner_exclusion", "staff_exclusion"].includes(requirementId) ? (people.find((one) => one.id === target)?.name ?? called ?? "") : subject.name;
  const matches = EXCLUDED.filter((one) => normalizePersonName(one.name) === normalizePersonName(name));
  return matches.length > 0 ? { found: true, matches } : { found: false };
}

const LISTS: SourceId[] = ["cms_preclusion", "cms_opt_out", "sam"];

function ordinaryAnswer(question: Question): SourceAnswer {
  const { source, requirementId, subject, target, on } = question;
  if (source === "oig_exclusions") return onExclusionList(question);
  if (LISTS.includes(source)) return { found: false };
  if (requirementId === "discipline" || requirementId === "claims_history") return { found: true, name: subject.name, actions: [] };
  if (requirementId === "performance") {
    return { found: true, name: subject.name, detail: "Two member complaints since the last review, both about waiting times and both closed. No appeals. Quality measures at or above the plan average." };
  }
  if (requirementId === "identity" || requirementId === "facility_identity") return { found: true, name: subject.name, number: subject.npi, status: "Active" };

  const paper = nothingPrepared(subject) ? madeUpPaper(subject, requirementId, target, "right", on)?.paper : paperFor(source, requirementId, subject.id, target);
  // It has a letter because the state never gave it a license, so the state has no record of it.
  if (paper?.kind === "license_letter") return { found: false };
  const truth = paper?.truth;
  const text = (field: string) => (typeof truth?.[field] === "string" ? (truth[field] as string) : undefined);
  return {
    found: true,
    name: subject.name,
    status: "Active",
    number: text("license_number") ?? text("dea_number") ?? text("registration_number") ?? text("ccn"),
    expires: text("license_expires") ?? text("dea_expires") ?? text("registration_expires") ?? text("certificate_expires") ?? text("accreditation_expires"),
  };
}

const PAPER_KINDS: Record<string, string> = {
  license: "license",
  training: "training_letter",
  board_certification: "board_certificate",
  dea: "dea_certificate",
  state_drug_registration: "state_drug_registration",
  facility_license: "facility_license",
  medicare_agreement: "medicare_agreement",
  accreditation: "accreditation",
};

/** A clean source record says the same thing as the matching document, so it is built from that document. */
function paperFor(source: SourceId, requirementId: string, subjectId: string, target: string | null) {
  if (!CASES.some((c) => c.id === subjectId)) return undefined;
  const papers = ALL_PAPERS.filter((paper) => paper.key.startsWith(`${subjectId}/`) && paper.kind === PAPER_KINDS[requirementId]);
  if (requirementId !== "license") return papers.find((paper) => paper.target === target) ?? papers[0];
  const state = source === "tx_medical_board" ? "TX" : "OK";
  return papers.find((paper) => paper.truth.license_state === state && (paper.target === null || paper.target === target));
}
