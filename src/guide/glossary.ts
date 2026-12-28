// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * The terms explained by the app. An explanation appears when the pointer rests on a term on any page.
 * docs/reference/glossary.md has the same list, and a test keeps the two equal.
 */
export interface Term {
  name: string;
  /** The forms to find on a page. A lowercase word also matches with a capital first letter and as a plural. */
  words: string[];
  says: string;
}

export const TERMS: Term[] = [
  { name: "Accreditation", words: ["accreditation"], says: "Approval from an independent body that inspects hospitals and other facilities." },
  { name: "APRN", words: ["APRN"], says: "Advanced practice registered nurse, a nurse with graduate training. Oklahoma licenses four kinds, and a nurse practitioner is one of them." },
  { name: "Attestation", words: ["attestation"], says: "The provider’s signed statement that the application is correct and complete." },
  { name: "Board certification", words: ["board certification", "board certificate", "board certified", "board-certified"], says: "A qualification in a specialty, in addition to the state license. It is optional, and a plan cannot decline a provider only for not having one." },
  { name: "Bureau of Narcotics", words: ["Bureau of Narcotics and Dangerous Drugs", "Bureau of Narcotics"], says: "The Oklahoma agency that issues the state registration for controlled drugs." },
  { name: "CCN", words: ["CCN"], says: "CMS Certification Number. It identifies a facility that Medicare has certified." },
  { name: "CFR", words: ["CFR"], says: "Code of Federal Regulations. It holds the rules that federal agencies have issued, including the Medicare rules for health plans." },
  { name: "Claims system", words: ["claims system"], says: "The health plan’s system for paying bills from providers. In this prototype it is simulated." },
  { name: "CMS", words: ["CMS"], says: "Centers for Medicare & Medicaid Services, the federal agency that runs Medicare." },
  { name: "CMS-855A", words: ["CMS-855A"], says: "The form that hospitals and other facilities use to enroll in Medicare. It asks for everyone who owns 5% or more." },
  { name: "Controlled drugs", words: ["controlled drug"], says: "Medicines with a risk of misuse, such as opioids. In Oklahoma, a prescriber needs a federal DEA registration and a state registration." },
  { name: "Credentialing", words: ["credentialing"], says: "Verifying a provider’s license, training, insurance and history before they join a health plan’s network." },
  { name: "Credentialing committee", words: ["credentialing committee"], says: "A group of clinicians that decides on every facility and on files the medical director cannot approve alone. Only the committee can decline a provider." },
  { name: "Data Bank", words: ["National Practitioner Data Bank", "Data Bank", "NPDB"], says: "The National Practitioner Data Bank, a federal database of malpractice payments and actions against providers. Its results are confidential. The medical directors and the committee chair can open them. A coordinator can open them only if the file is assigned to them." },
  { name: "DEA", words: ["DEA"], says: "Drug Enforcement Administration, the federal agency that registers everyone who prescribes controlled drugs." },
  { name: "DO", words: ["DO"], says: "Doctor of Osteopathic Medicine. A DO is a fully licensed physician, like an MD." },
  { name: "EOB", words: ["explanation of benefits", "EOB"], says: "Explanation of benefits. It shows how much a health plan paid for a visit, and what is left to pay." },
  { name: "Exclusion list", words: ["exclusion list"], says: "The Office of Inspector General’s list of people and organizations that are barred from federal health programs. A plan cannot contract with them or pay them." },
  { name: "Fingerprint", words: ["fingerprint"], says: "A short code calculated from a document or from the evidence for a decision. If anything in it changes, the code changes too." },
  { name: "Hospital privileges", words: ["hospital privilege", "privilege"], says: "Permission from a hospital to treat patients there." },
  { name: "MD", words: ["MD"], says: "Doctor of Medicine." },
  { name: "Medicare Advantage", words: ["Medicare Advantage"], says: "Medicare coverage through a private health plan. The plan has to verify its providers before members can see them." },
  { name: "Medicare agreement", words: ["Medicare provider agreement", "Medicare agreement", "provider agreement"], says: "The agreement with CMS that hospitals, nursing facilities and home health agencies need before they can treat Medicare patients." },
  { name: "Medicare opt-out", words: ["Medicare opt-out", "opt-out", "opted out"], says: "A provider can choose to leave Medicare. A Medicare Advantage plan then cannot pay them, apart from emergency and urgent care and supplemental benefits." },
  { name: "Monthly monitoring", words: ["monthly monitoring"], says: "Everyone in the network is checked against the federal lists and licensing boards again every 30 days." },
  { name: "NCQA", words: ["NCQA"], says: "National Committee for Quality Assurance. It accredits health plans. Its standards are binding only if the plan is accredited or a contract requires them." },
  { name: "NP", words: ["nurse practitioner", "CNP", "NP"], says: "Nurse practitioner, a registered nurse with graduate training who can examine and treat patients." },
  { name: "NPI", words: ["National Provider Identifier", "NPI number", "NPI"], says: "National Provider Identifier, a 10-digit number that identifies a provider. It does not show that they are licensed." },
  { name: "NPI registry", words: ["NPI registry", "NPPES", "national registry"], says: "A public database where anyone can look up a provider by name or NPI number. The data comes from the National Plan and Provider Enumeration System (NPPES), the CMS system that assigns NPI numbers." },
  { name: "OIG", words: ["Office of Inspector General", "OIG"], says: "Office of Inspector General at the US Department of Health and Human Services. It publishes the federal exclusion list." },
  { name: "O.S.", words: ["O.S."], says: "Oklahoma Statutes, the laws of the state. The number in front is the subject, such as 36 for insurance." },
  { name: "PA", words: ["physician assistant", "PA-C", "PA"], says: "Physician assistant, who treats patients as part of a team with a physician." },
  { name: "PRC", words: ["Purchased/Referred Care", "PRC"], says: "Purchased/Referred Care. The Indian Health Service and tribal health programs use it to pay for care at outside clinics and hospitals. It pays last, after Medicare and other insurance." },
  { name: "Preclusion List", words: ["Preclusion List"], says: "A CMS list of providers whom Medicare Advantage plans cannot pay." },
  { name: "Primary source", words: ["primary source"], says: "The organization that issued the credential, such as the licensing board or the medical school." },
  { name: "Recredentialing", words: ["recredentialing"], says: "The full review that every provider in the network has to pass at least every three years." },
  { name: "Reprimand", words: ["reprimand"], says: "A formal warning from a licensing board. It stays on the provider’s record." },
  { name: "Residency", words: ["residency"], says: "Supervised hospital training in a specialty after medical school." },
  { name: "RN", words: ["registered nurse", "RN"], says: "Registered nurse." },
  { name: "Roster", words: ["roster"], says: "The list of everyone who works at an organization, with their role and location." },
  { name: "SAM.gov", words: ["SAM.gov"], says: "System for Award Management, the federal website that lists people and companies barred from government contracts." },
];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isPhrase = (word: string) => /^[a-z]/.test(word);
const pattern = (word: string) => (isPhrase(word) ? `[${word[0]}${word[0].toUpperCase()}]${escaped(word.slice(1))}s?` : escaped(word));

const BY_WORD = new Map(TERMS.flatMap((term) => term.words.map((word) => [word.toLowerCase(), term] as const)));
const ANY = new RegExp(`(?<![\\w-])(?:${TERMS.flatMap((t) => t.words).sort((a, b) => b.length - a.length).map(pattern).join("|")})(?![\\w-])`, "g");

export interface Spot {
  start: number;
  end: number;
  term: Term;
}

/** Finds every term in a text. If two overlap, the longer one is used. */
export function termsIn(text: string): Spot[] {
  return [...text.matchAll(ANY)].map((found) => {
    const word = found[0].toLowerCase();
    return { start: found.index, end: found.index + found[0].length, term: (BY_WORD.get(word) ?? BY_WORD.get(word.replace(/s$/, "")))! };
  });
}

export const termAt = (text: string, offset: number): Spot | null => termsIn(text).find((spot) => spot.start <= offset && offset <= spot.end) ?? null;
