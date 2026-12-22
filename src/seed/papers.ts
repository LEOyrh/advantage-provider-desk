// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { DocumentKind } from "@/domain/types";

/**
 * Builds the made-up documents. Each one is written from known values, and those values are kept beside it as
 * `truth`, so the AI's reading can be scored against what the document really says.
 */

export interface Paper {
  /** Stable name. Recorded readings are stored under it. */
  key: string;
  kind: DocumentKind;
  title: string;
  target: string | null;
  body: string;
  receivedOn: string;
  truth: Record<string, string | string[]>;
}

type Common = { key: string; receivedOn: string; target?: string | null };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const spelled = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
const slashed = (date: string) => {
  const [y, m, d] = date.split("-");
  return d ? `${m}/${d}/${y}` : `${m}/${y}`;
};
const dollars = (amount: number) => `$${amount.toLocaleString("en-US")}`;

function paper(common: Common, kind: DocumentKind, title: string, body: string, truth: Paper["truth"]): Paper {
  return { key: common.key, kind, title, target: common.target ?? null, receivedOn: common.receivedOn, body: body.trim(), truth };
}

export interface Job {
  from: string;
  to: string;
  place: string;
}

export function application(
  common: Common,
  a: {
    name: string;
    npi: string;
    signedOn: string;
    discipline: "Yes" | "No";
    disciplineNote?: string;
    boardCertified: "Yes" | "No";
    controlledDrugs: "Yes" | "No";
    jobs: Job[];
    comments?: string;
  },
): Paper {
  const body = `
APPLICATION FOR NETWORK PARTICIPATION
Practitioner copy. Made-up data for a prototype.

SECTION 1. ABOUT YOU
Full legal name: ${a.name}
National Provider Identifier: ${a.npi}

SECTION 2. WORK HISTORY (most recent first, at least five years)
${a.jobs.map((job) => `${slashed(job.from)} to ${job.to === "present" ? "present" : slashed(job.to)}   ${job.place}`).join("\n")}

SECTION 3. QUESTIONS
3.1 Are you certified by a specialty board?  ${a.boardCertified}
3.2 Do you prescribe controlled drugs?  ${a.controlledDrugs}
3.3 Has any licensing board, in any state, ever taken action against your license, including a reprimand, fine or probation?  ${a.discipline}
${a.disciplineNote ? `    Details: ${a.disciplineNote}\n` : ""}3.4 Is there anything that limits your ability to do this work safely?  No

SECTION 4. COMMENTS
${a.comments ?? "None."}

SECTION 5. STATEMENT
I state that everything in this application is correct and complete.
Signed: ${a.name}
Date signed: ${spelled(a.signedOn)}
`;
  return paper(common, "application", "Application", body, {
    full_name: a.name,
    npi: a.npi,
    attestation_date: a.signedOn,
    discipline_disclosed: a.discipline.toLowerCase(),
    board_certified: a.boardCertified.toLowerCase(),
    prescribes_controlled: a.controlledDrugs.toLowerCase(),
    job: a.jobs.map((job) => `${job.from} to ${job.to} at ${job.place}`),
  });
}

export function license(common: Common, a: { name: string; board: string; state: string; number: string; issued: string; expires: string; type: string }): Paper {
  const body = `
${a.board.toUpperCase()}
CERTIFICATE OF LICENSURE

This certifies that
    ${a.name}
is licensed to practice as a ${a.type} in the State of ${a.state === "TX" ? "Texas" : "Oklahoma"} (${a.state}).

License No.   ${a.number}
First issued  ${spelled(a.issued)}
Expires       ${spelled(a.expires)}
`;
  return paper(common, "license", `${a.state === "TX" ? "Texas" : "Oklahoma"} license`, body, {
    license_number: a.number,
    license_state: a.state,
    license_expires: a.expires,
  });
}

export function training(common: Common, a: { name: string; program: string; completed: string }): Paper {
  const body = `
${a.program}
Office of Graduate Medical Education

To whom it may concern:

${a.name} completed all requirements of this program on ${spelled(a.completed)} and left in good standing.

Program Coordinator
`;
  return paper(common, "training_letter", "Training completion letter", body, { program: a.program, completed_on: a.completed });
}

export function boardCertificate(common: Common, a: { name: string; board: string; specialty: string; expires: string }): Paper {
  const body = `
${a.board}

${a.name}
having met the requirements of this board is certified in
    ${a.specialty}

Certification valid through ${slashed(a.expires)}
`;
  return paper(common, "board_certificate", "Board certificate", body, { certified_specialty: a.specialty, certificate_expires: a.expires });
}

export function dea(common: Common, a: { name: string; number: string; expires: string }): Paper {
  const body = `
CONTROLLED SUBSTANCE REGISTRATION CERTIFICATE
UNITED STATES DEPARTMENT OF JUSTICE

DEA REGISTRATION NUMBER   ${a.number}
THIS REGISTRATION EXPIRES ${slashed(a.expires)}
FEE PAID                  $888
SCHEDULES                 2, 2N, 3, 3N, 4, 5
BUSINESS ACTIVITY         PRACTITIONER
${a.name.toUpperCase()}
`;
  return paper(common, "dea_certificate", "DEA certificate", body, { dea_number: a.number, dea_expires: a.expires });
}

export function stateDrugs(common: Common, a: { name: string; number: string; expires: string }): Paper {
  const body = `
OKLAHOMA STATE BUREAU OF NARCOTICS AND DANGEROUS DRUGS CONTROL

Registrant: ${a.name}
Registration: ${a.number}
Valid until: ${spelled(a.expires)}
Post this certificate at the registered location.
`;
  return paper(common, "state_drug_registration", "Oklahoma drug registration", body, { registration_number: a.number, registration_expires: a.expires });
}

export function insurance(
  common: Common,
  a: { name: string; carrier: string; policy: string; starts: string; ends: string; perClaim?: number; aggregate?: number },
): Paper {
  const perClaim = a.perClaim ?? 1_000_000;
  const aggregate = a.aggregate ?? 3_000_000;
  const body = `
CERTIFICATE OF PROFESSIONAL LIABILITY INSURANCE
${a.carrier}

Named insured:    ${a.name}
Policy number:    ${a.policy}
Policy period:    ${slashed(a.starts)} to ${slashed(a.ends)}
Each claim:       ${dollars(perClaim)}
Annual aggregate: ${dollars(aggregate)}

This certificate is issued for information only and does not change the policy.
`;
  return paper(common, "insurance", "Certificate of insurance", body, {
    insured_name: a.name,
    per_claim: dollars(perClaim),
    aggregate: dollars(aggregate),
    policy_expires: a.ends,
  });
}

export function tortLetter(common: Common, a: { name: string; employer: string; signedOn: string }): Paper {
  const body = `
${a.employer}
Human Resources

${spelled(a.signedOn)}

This letter confirms that ${a.name} is an employee of ${a.employer}. The clinic operates under a self-determination contract with the Indian Health Service. For care given within the scope of that contract, ${a.name} is covered under the Federal Tort Claims Act and does not carry a separate malpractice policy for this work.

Director of Human Resources
`;
  return paper(common, "federal_tort_letter", "Letter on federal tort cover", body, {
    covered_employer: a.employer,
    coverage_basis: "Federal Tort Claims Act",
  });
}

export function explanation(common: Common, a: { text: string }): Paper {
  return paper(common, "explanation", "Letter from the applicant", a.text, {});
}

export function ownership(common: Common, a: { name: string; signedOn: string; owners: { name: string; share: number }[]; officer: string }): Paper {
  const body = `
FACILITY APPLICATION AND OWNERSHIP DISCLOSURE
Made-up data for a prototype.

Legal name of organization: ${a.name}

List every person or company that owns 5 percent or more.
${a.owners.map((owner, i) => `  ${i + 1}. ${owner.name}, ${owner.share}%`).join("\n")}

I state that this application is correct and complete.
Authorized officer: ${a.officer}
Date signed: ${spelled(a.signedOn)}
`;
  return paper(common, "ownership", "Facility application and owners", body, {
    legal_name: a.name,
    attestation_date: a.signedOn,
    owner: a.owners.map((owner) => `${owner.name}, ${owner.share}%`),
  });
}

export function facilityLicense(common: Common, a: { name: string; number: string; expires: string; type: string }): Paper {
  const body = `
OKLAHOMA STATE DEPARTMENT OF HEALTH
LICENSE TO OPERATE: ${a.type.toUpperCase()}

Issued to: ${a.name}
License number: ${a.number}
This license ends on ${spelled(a.expires)} unless renewed.
`;
  return paper(common, "facility_license", "Facility license", body, { license_number: a.number, license_expires: a.expires });
}

export function medicareAgreement(common: Common, a: { name: string; ccn: string; from: string }): Paper {
  const body = `
CENTERS FOR MEDICARE AND MEDICAID SERVICES
NOTICE OF PROVIDER AGREEMENT

${a.name} has been accepted as a Medicare provider of services.
CMS Certification Number (CCN): ${a.ccn}
Effective: ${spelled(a.from)}
`;
  return paper(common, "medicare_agreement", "Medicare provider agreement", body, { ccn: a.ccn });
}

export function accreditation(common: Common, a: { name: string; body: string; ends: string }): Paper {
  const body = `
${a.body}
CERTIFICATE OF ACCREDITATION

${a.name}
Home Health

Accredited through ${spelled(a.ends)}
`;
  return paper(common, "accreditation", "Accreditation certificate", body, { accreditor: a.body, accreditation_expires: a.ends });
}

export function survey(common: Common, a: { name: string; on: string; result: string }): Paper {
  const body = `
STATEMENT OF DEFICIENCIES AND PLAN OF CORRECTION
Provider: ${a.name}
Date survey completed: ${slashed(a.on)}

Summary: A standard recertification survey was conducted by the state agency. ${a.result}.
`;
  return paper(common, "survey_report", "Government survey report", body, { survey_date: a.on, survey_result: a.result });
}
