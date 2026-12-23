// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { couldBeReal } from "@/domain/application";
import type { Location, Organization, Practitioner, Subject } from "@/domain/types";
import * as p from "./papers";
import type { Paper } from "./papers";
import { CASES, MEMBERS } from "./world";

/**
 * Papers for somebody who applied on this site, or who is in the network without a file here. Nobody can send their own,
 * so the app makes one up that fits what the plan has about them. The simulated sources go by the same facts, so a right copy passes and one with a mistake does not.
 *
 * Everything follows from the NPI number and the application, and the days are fixed. A source that is asked a month
 * later has to say the same as the paper from before.
 */

/** The start of the key of every file that arrived through this site. */
const KEY = "application-";
export const newKey = (random: string) => `${KEY}${random}`;
/** Did they apply here? Then nothing on their file was prepared, and every paper is made up when it is sent. */
export const appliedHere = (subject: Pick<Subject, "id">) => subject.id.startsWith(KEY);

const PREPARED = new Set(CASES.map((one) => one.subject.id));
const FROM_OLD_RECORDS = new Set(MEMBERS.map((one) => one.subject.id).filter((id) => !PREPARED.has(id)));
/** They applied here, or they are in the network from the plan's old records and have no file. */
export const nothingPrepared = (subject: Pick<Subject, "id">) => appliedHere(subject) || FROM_OLD_RECORDS.has(subject.id);

/** What to send: a copy that is right, or one with a mistake for the plan to find. */
export type Copy = "right" | "wrong";

export interface MadeUp {
  paper: Paper;
  /** What is wrong with it, for the person who sends it. The plan's side is never told. */
  mistake: string | null;
}

const ENDS = { license: "2027-12-31", insurance: "2027-07-01", stateDrugs: "2027-10-31", dea: "2028-06-30", accreditation: "2028-05-31", board: "2030-12-31" };

/** Null when no such paper exists, or when one would be about a person or an organization that can be real. */
export function madeUpPaper(subject: Subject, requirementId: string, target: string | null, copy: Copy): MadeUp | null {
  if (!nothingPrepared(subject) || couldBeReal(subject.npi)) return null;
  const place = subject.locations.find((l) => l.id === target) ?? null;
  const common = { key: `made-up/${requirementId}`, receivedOn: "", target };
  const make = subject.kind === "practitioner" ? forPerson(subject, place) : forOrganization(subject, place);
  return make[requirementId]?.(common, copy === "wrong") ?? null;
}

type Common = Parameters<typeof p.license>[0];
type Maker = (common: Common, wrong: boolean) => MadeUp | null;

const DIGIT = "One digit of the number is wrong.";
/** The same number with its last digit changed. */
const slip = (number: string) => number.replace(/\d(?=\D*$)/, (digit) => String((Number(digit) + 1) % 10));

/** A copy on which one value cannot be read. */
function smudge(paper: Paper, field: string): Paper {
  const { [field]: gone, ...truth } = paper.truth;
  const words = p.waysToWrite(gone as string).find((text) => paper.body.includes(text));
  if (!words) throw new Error(`${paper.title} does not show the ${field}.`);
  return { ...paper, body: paper.body.replace(words, "[not readable]"), truth };
}
const smudged = (paper: Paper, field: string, wrong: boolean): MadeUp => (wrong ? { paper: smudge(paper, field), mistake: "The date on it cannot be read." } : { paper, mistake: null });
const numbered = (number: string, wrong: boolean, paper: (number: string) => Paper): MadeUp => ({ paper: paper(wrong ? slip(number) : number), mistake: wrong ? DIGIT : null });

const BOARDS = {
  MD: { board: "Oklahoma State Board of Medical Licensure and Supervision", type: "physician", certifies: (specialty: string) => `American Board of ${specialty}` },
  DO: { board: "Oklahoma State Board of Osteopathic Examiners", type: "osteopathic physician", certifies: (specialty: string) => `American Osteopathic Board of ${specialty}` },
  NP: { board: "Oklahoma Board of Nursing", type: "nurse practitioner", certifies: () => "American Academy of Nurse Practitioners Certification Board" },
};

const cover = (name: string, npi: string, common: Common, wrong: boolean): MadeUp => ({
  paper: p.insurance(common, { name, carrier: "Prairie States Mutual", policy: `PL-${npi.slice(-5)}`, starts: "2026-07-01", ends: ENDS.insurance, ...(wrong && { perClaim: 500_000, aggregate: 1_000_000 }) }),
  mistake: wrong ? "The insurance is lower than the plan asks for." : null,
});

function forPerson(who: Practitioner, place: Location | null): Record<string, Maker> {
  const name = `${who.name}, ${who.profession}`;
  const { board, type, certifies } = BOARDS[who.profession as keyof typeof BOARDS];
  const born = Number(who.birthDate.slice(0, 4));
  const completed = Math.min(born + (who.profession === "NP" ? 27 : 30), 2025);
  return {
    license: (common, wrong) =>
      numbered(`${who.profession === "NP" ? "APRN" : who.profession === "DO" ? "DO" : "OK"}-DEMO-${who.npi.slice(-5)}`, wrong, (number) =>
        p.license(common, { name, board, type, number, state: place?.state ?? "OK", issued: `${completed}-08-01`, expires: ENDS.license }),
      ),
    training: (common, wrong) =>
      smudged(p.training(common, { name, program: who.profession === "NP" ? "Northeastern Plains University, Nurse Practitioner Program" : `Green Hills ${who.specialty} Residency`, completed: `${completed}-06-30` }), "completed_on", wrong),
    board_certification: (common, wrong) => smudged(p.boardCertificate(common, { name, board: certifies(who.specialty), specialty: who.specialty, expires: ENDS.board }), "certificate_expires", wrong),
    dea: (common, wrong) => numbered(`XX${who.npi.slice(-7)}`, wrong, (number) => p.dea(common, { name, number, expires: ENDS.dea })),
    state_drug_registration: (common, wrong) => numbered(`OBN-DEMO-${who.npi.slice(-4)}`, wrong, (number) => p.stateDrugs(common, { name, number, expires: ENDS.stateDrugs })),
    malpractice_cover: (common, wrong) => {
      // An employee of a tribal health program has a letter instead of a policy.
      if (!place?.tribalProgram || !place.employed) return cover(name, who.npi, common, wrong);
      return { paper: p.tortLetter(common, { name, employer: wrong ? "Redbird Creek Health Center" : place.name, signedOn: "2026-12-01" }), mistake: wrong ? "It is from another employer." : null };
    },
  };
}

const LICENSED_AS: Record<string, string> = {
  Hospital: "General medical surgical hospital",
  "Home health agency": "Home care agency",
  "Skilled nursing facility": "Nursing facility",
  "Surgery center": "Ambulatory surgical center",
  Hospice: "Hospice",
};

function forOrganization(of: Organization, place: Location | null): Record<string, Maker> {
  const { name, npi, facilityType } = of;
  return {
    facility_license: (common, wrong) => {
      const nth = of.locations.findIndex((l) => l.id === place?.id) + 1;
      if (nth === 0) return null;
      return numbered(`FA-DEMO-${npi.slice(-4)}${nth}`, wrong, (number) => p.facilityLicense(common, { name, number, expires: ENDS.license, type: LICENSED_AS[facilityType] ?? facilityType }));
    },
    medicare_agreement: (common, wrong) => numbered(`37-DEMO-${npi.slice(-3)}`, wrong, (ccn) => p.medicareAgreement(common, { name, ccn, from: "2016-02-01" })),
    accreditation: (common, wrong) =>
      smudged(p.accreditation(common, { name, body: facilityType === "Hospital" ? "The Joint Commission" : "Community Health Accreditation Partner", ends: ENDS.accreditation, program: facilityType }), "accreditation_expires", wrong),
    facility_cover: (common, wrong) => cover(name, npi, common, wrong),
  };
}
