# Credentialing rules

We read each federal and state rule below at its source in December 2026. The NCQA rules come from its public guides and, where marked, from other authors who describe them. This page isn't legal advice. A real plan would have Compliance and counsel confirm every row before go-live.

**Strength of each rule**

| Label | Meaning |
|---|---|
| Federal | Binding on a Medicare Advantage plan |
| Federal (CMS manual) | CMS's instructions on how to follow the federal rules. In its contract with Medicare, a plan agrees to follow CMS's general instructions (42 CFR 422.504(a)) |
| OIG guidance | Instructions from the Office of Inspector General for searching its exclusion list |
| Indian health law | A federal law about Indian health programs. It isn't written for Medicare Advantage plans, so how it applies to one is a question for counsel (see below) |
| State | Oklahoma law. Whether it applies to a Medicare Advantage plan is a question for counsel (see below) |
| NCQA | Accreditation standard. Binding only if the plan is accredited or a contract requires it. The full standards are sold and not public, so these come from NCQA's public updates and guides |
| Practice | What published health plan policies do. This is useful evidence of how the work is done, but it isn't a rule |

## Individual practitioners

| Rule | Strength | Source |
|---|---|---|
| Written application, signed and dated, with an attestation that it is correct and complete | Federal | 42 CFR 422.204(b)(2)(i) |
| Verify licensure or certification from primary sources, disciplinary status, and eligibility for payment under Medicare | Federal | 42 CFR 422.204(b)(2)(i) |
| Verified information no more than six months old on the decision date | Federal (CMS manual) | Medicare Managed Care Manual, ch. 6, §60.3 |
| Tighter limit: 120 days for board certification, malpractice history, sanctions and exclusions; 180 days for work history and attestation | NCQA | Credentialing guide, Sept 2025, p. 7 |
| Recredential at least every 3 years, using quality and complaint data as well as new checks | Federal | 42 CFR 422.204(b)(2)(ii) |
| A clean file may be approved by a medical director or designated physician. Everything else goes to the committee | NCQA | CR 2, Element A |
| Software may collect data from an approved source only if staff document that they reviewed and verified it | NCQA | FAQ, Feb 15 2023 and July 17 2023 |

### What CMS wants checked, and where

Medicare Managed Care Manual, chapter 6, section 60.3. A primary source is the body legally responsible for the document, such as the board that issued the license.

| Item | Must come from the primary source? |
|---|---|
| Current license, in effect on the decision date | Yes, no substitute |
| Highest level of education or training | Yes. Verified board certification can be used instead |
| Board certification, if claimed | Yes |
| Hospital privileges, if the practitioner has them | No. A list or attestation is enough. A practitioner without privileges can still be approved |
| Malpractice coverage that meets the plan's own requirement | No. Carrier, face sheet or attestation |
| DEA or state controlled drug certificate, unless they do not prescribe | No. A copy of the certificate is enough |
| Malpractice settlements and judgments | Carrier or the National Practitioner Data Bank |
| Sanctions or limits on the license | State board or the Federation of State Medical Boards |
| Eligible for Medicare payment | Exclusion and opt-out lists |
| Five years of work history, and the applicant's statements on health, convictions and lost privileges | Applicant |

Oklahoma also requires a state registration to prescribe controlled drugs, in addition to the federal DEA number. The state Bureau of Narcotics issues it (63 O.S. 2-302).

**The age limit for licenses is unclear.** NCQA's 2025 guide gives 180 days. But [HealthStream](https://www.healthstream.com/resources/ncqas-2025-credentialing-updates) and [symplr](https://www.symplr.com/wp-content/uploads/2026/04/2026-NCQA-Standards-032426.pdf), two companies that sell credentialing software, say that NCQA reduced it to 120, and at least one plan policy uses 120. The prototype uses 120, because a check that meets the shorter limit also meets the longer one. Both companies also give 120 days for work history, but the prototype keeps 180 days for it, because NCQA's guide and NCQA's [July 2025 update](https://wpcdn.ncqa.org/www-prod/2025-HPA-Policy-Updates_7-28-25.pdf) both say 180 (CR 3, Element A, factor 5).

**The limit for the signed application is stricter than NCQA's.** The guide allows an accredited plan 180 days, and a certified verification company 120. The prototype uses 120 for the application of a doctor or nurse practitioner, and 180 for the application of an organization.

## Facilities

| Rule | Strength | Source |
|---|---|---|
| Licensed to operate in the state and in compliance with state and federal requirements | Federal | 42 CFR 422.204(b)(1)(i) |
| Approved by an accrediting body, or meets standards the plan sets itself | Federal | 42 CFR 422.204(b)(1)(ii) |
| Hospitals, skilled nursing facilities, home health agencies and similar "providers of services" must have a provider agreement with CMS | Federal | 42 CFR 422.204(b)(3) |
| Current documentation at least every 3 years | Federal (CMS manual) | Medicare Managed Care Manual, ch. 6, §70 |
| On-site assessment when the facility is not accredited. Plans commonly accept a recent CMS or state survey instead | NCQA, Practice | CR 7, Element A; Network Health policy n00265 |

The manual's list in section 70 also includes rural health clinics ([42 CFR 491.2](https://www.ecfr.gov/current/title-42/section-491.2)) and federally qualified health centers ([42 CFR 405.2401](https://www.ecfr.gov/current/title-42/section-405.2401)). These clinics have their own agreement with Medicare, so a plan reviews them as organizations. The prototype doesn't have a separate type for them yet.

## People who work for an organization

| Rule | Strength | Source |
|---|---|---|
| Every physician who provides services to members is reviewed individually, "including members of physician groups" | Federal (CMS manual) | Medicare Managed Care Manual, ch. 6, §60.3 |
| Every other health professional who may practice independently under state law and is listed to members is also reviewed individually | Federal (CMS manual) | Same section |
| No individual review is needed for people who work only under someone's direct supervision, for hospital staff unless they are offered to members by name, or for students, residents and fellows | Federal (CMS manual) | Same section |
| CMS can penalize a plan that contracts with an entity that employs or contracts with an excluded person | Federal | 42 CFR 422.752(a)(8) |
| A contracted group notifies the plan about new and departed practitioners, and practitioners do not see members before their own approval | Practice | [Kaiser Permanente letter to groups, 2024](https://healthy.kaiserpermanente.org/content/dam/kporg/final/documents/community-providers/ncal/2024/practitioner-roster-maintenance-by-professional-group-contractors-en.pdf) |

The manual defines who needs a review but doesn't explain how to maintain the list, so we designed the steps in [Hospitals and medical groups](../product/organizations.md) ourselves. Some plans also choose to review large group practices as organizations. This prototype doesn't.

## Electronic signatures

| Rule | Strength | Source |
|---|---|---|
| An electronic signature is valid where a law requires a signature | State | 12A O.S. 15-107 |
| It is valid only when both sides agreed to do it electronically | State | 12A O.S. 15-105(b) |
| It is attributed to the person who made it, and the strength of the sign-in is one way to show that | State | 12A O.S. 15-109 |
| A record that the signer cannot store or print cannot be enforced against them | State | 12A O.S. 15-108(c) |

These four are from Oklahoma's Uniform Electronic Transactions Act, read in the [legislature's text of Title 12A](https://oklegislature.gov/OK_Statutes/CompleteTitles/os12A.pdf) in December 2026. Counsel should decide whether this act or the federal law on electronic signatures governs here.

## Exclusions, preclusion and opt-out

| Rule | Strength | Source |
|---|---|---|
| No contract with, and no payment to, anyone excluded by the Office of Inspector General (OIG) | Federal | 42 CFR 422.204(b)(4), 422.224(a) |
| No payment to anyone on the CMS Preclusion List | Federal | 42 CFR 422.222(a)(1)(i), 422.224(a) |
| If a provider with a contract is added to the Preclusion List and isn't excluded by OIG, the plan has 30 days to notify the members who got care or prescriptions from them. It can't refuse payment because of the list until 60 days after that notice | Federal | 42 CFR 422.222(a)(1)(ii) |
| Practitioners who opted out of Medicare cannot be paid, apart from emergency and urgent care and supplemental benefits | Federal | 42 CFR 422.220 |
| A name match on the exclusion list is not enough. Confirm it with a Social Security number or EIN in OIG's online search, and keep the record | OIG guidance | oig.hhs.gov/exclusions/tips.asp |
| Review sanctions, exclusions, license limits and expirations at least once a month between cycles. Every 30 days is accepted too | NCQA | CR 5, Element A, NCQA's answer of September 15 2025 |
| Check OIG's exclusion list each time a new version is issued | Federal (CMS manual) | Medicare Managed Care Manual, ch. 6, §60.2 |

A facility's owners also need to be checked. In September 2026 OIG reported that plans paid $72 million over three years to providers missing from the Preclusion List, partly because "CMS did not include some organizations on the Preclusion List when their owners were excluded or had felony convictions" (data brief A-02-24-01013). From January 4, 2027, [CMS can put an organization on the list](https://www.cms.gov/medicare/enrollment-renewal/providers-suppliers/chain-ownership-system-pecos/preclusion-list) because of an owner's felony conviction.

## Decisions and notices

| Rule | Strength | Source |
|---|---|---|
| A plan that declines a provider must give written notice of the reason | Federal | 42 CFR 422.205(a) |
| No discrimination solely on the basis of license or certification type | Federal | 42 CFR 422.205(a) |
| Physicians get written notice of an adverse decision and a way to appeal it | Federal | 42 CFR 422.202(a)(3) and (4) |
| Suspending or terminating a physician adds a hearing, and most panel members must be the physician's peers | Federal | 42 CFR 422.202(d) |

## Oklahoma deadlines

Title 36, Section 4405.1, last amended effective November 1, 2024.

| Step | Limit |
|---|---|
| Notify the applicant in writing of what is missing | 10 calendar days from receipt |
| Start primary source verification once the application is complete | 7 calendar days |
| Malpractice carrier responds to the plan | 21 calendar days |
| Decide a clean application | 45 calendar days |
| Extension when the file is not clean | 60 calendar days, then certified-mail notice |
| Whole process, no exceptions | 180 calendar days |
| Written reason after a denial, with what the applicant could correct | 10 calendar days |
| Treat the provider as in-network for payment | 31 days after credentialing |

Under the same section, a denial may not be based solely on a lack of board certification. The section also requires the state's uniform credentialing application.

**Whether it applies to a Medicare Advantage plan.** The section covers "health maintenance organizations" and leaves out Medicare supplement policies, and it doesn't mention Medicare Advantage. Under federal rule 42 CFR 422.402, Medicare Advantage standards replace state law except for licensing and solvency. The CMS manual (chapter 6, section 10) adds that federal law replaces state laws about which providers a plan includes and how it treats them. Counsel should decide. The prototype tracks the Oklahoma deadlines as the plan's own service target, which is safe in either case.

## Tribal health programs

| Rule | Strength | Source |
|---|---|---|
| A professional employed by a tribal health program and licensed in any state is exempt from the licensing rules of the state where the program works, for services under its self-determination contract or compact | Indian health law | 25 U.S.C. 1621t |
| A facility operated by the Indian Health Service, a tribe, a tribal organization or an urban Indian organization meets a federal health care program's license requirement without a state license, if it meets all the standards for one | Indian health law | 25 U.S.C. 1647a(a)(2) |
| This does not apply to a facility that is excluded from a federal health care program, or whose license is suspended or was revoked by the state | Indian health law | 25 U.S.C. 1647a(b)(1) |
| A tribe or tribal organization that carries out a self-determination contract is treated as part of the Public Health Service for malpractice claims under that contract. The Federal Tort Claims Act covers its employees for that work | Indian health law | 25 U.S.C. 5321(d) |
| Since January 5, 2021, an urban Indian organization and its employees have the same coverage as a tribe and its employees | Indian health law | 25 U.S.C. 1660i |
| The Indian Health Service is covered by the Federal Tort Claims Act and does not have to buy insurance. CMS says this in its model contract terms for marketplace plans, which do not cover Medicare Advantage | Indian health law | CMS Model QHP Addendum, section 7(a) |

The exemption applies to the job, so the same doctor needs an Oklahoma license for a second, non-tribal practice. For this reason the prototype checks a license against each location. The CMS manual leaves open whether federal tort coverage can replace a malpractice policy. That is a plan decision, so the prototype sends it to a person.

**Facilities.** The application asks every organization who operates it. The answer decides whether the plan can accept a letter instead of a document:

| Operated by | Instead of the state license | Instead of the liability policy |
|---|---|---|
| The Indian Health Service | A letter that says who operates it and that it meets the state's standards | A federal tort letter |
| A tribe or tribal organization | The same letter | A federal tort letter |
| An urban Indian organization | The same letter | Nothing yet. It sends its policy |
| None of these | Nothing. It sends its license | Nothing. It sends its policy |

Federal law covers an urban Indian organization in the same way as a tribe ([25 U.S.C. 1660i](https://www.law.cornell.edu/uscode/text/25/1660i)), but the prototype doesn't accept its tort letter yet. It asks for the liability policy, which is stricter than the law requires.

A coordinator accepts each letter or refers it to the committee, and the committee decides about every facility. The app still checks the license with the state. If the state has no record, that is fine for a facility with a letter. If the license is suspended or was revoked, the facility can't be approved until the state shows the license as active again. A later check that finds an expired license or no record doesn't change that. Once the license is active again, the committee sees what happened and decides. A license that only expired goes to the committee too, because section 1647a doesn't mention that case.

**Open questions.** Counsel would have to answer these three:

- Section 1647a is about taking part in a federal health care program. How does it apply to a plan's own credentialing?
- Two parts of the section are about care for Indians: the part that says a program has to accept these facilities, and the part that excludes some of them. The paragraph about the license doesn't mention it. The prototype adds a facility to the network for all members. Is that allowed on the basis of a letter?
- The law excludes a facility whose license "has been revoked". Can a plan approve it after the state has made the license active again?

We didn't find a rule about how a Medicare Advantage plan has to handle these facilities. CMS publishes a contract addendum for Indian health care providers in Part D and none for Part C, and its Tribal Technical Advisory Group asked for one on May 28, 2026.

**Purchased/Referred Care (PRC).** The Indian Health Service and tribal health programs use PRC to pay for care at outside clinics and hospitals. [PRC claims](../architecture/prc.md) explains how the app uses these rules:

| Rule | Strength | Source |
|---|---|---|
| PRC pays last, after Medicare, Medicaid and private insurance | Indian health law | 25 U.S.C. 1623(b), 42 CFR 136.61 |
| PRC pays at most the part that no one else has covered | Indian health law | 42 CFR 136.203(b), 136.30 |
| An exclusion stops payment by every federal health care program. That means any program that provides health benefits and is paid for, in whole or in part, by the federal government, apart from the insurance for federal employees. PRC isn't named, and we read it as one of them | Federal | 42 CFR 1001.1901(b), 42 U.S.C. 1320a-7b(f) |
| A person whose state license is suspended can't be paid by a federal health care program for the care of an Indian patient | Indian health law | 25 U.S.C. 1647a(b)(2) |

## Records, privacy and vendors

| Rule | Strength | Source |
|---|---|---|
| Data Bank results may be used only for the review they were requested for, and the report may not be passed on. Civil penalties apply per violation | Federal | 45 CFR 60.20 |
| Every update to credentialing information records when, what, why and who. The standard lists false dates, and crediting a check to someone who did not do it, as violations | NCQA | CR 8 (public-comment draft for 2025; later updates confirm it took effect) |
| Practitioners may review what was submitted, correct errors and ask for status. They may not see references or peer-review material | NCQA, Practice | CR 1; Network Health policy n00198 |
| Keep records 10 years. Federal audit rights run 10 years from the end of the final contract period, or from the end of an audit if later | Federal | 42 CFR 422.504(d) and (e) |
| A plan that uses vendors keeps ultimate responsibility. For delegated credentialing it reviews the credentials itself, or approves the process and audits it continually | Federal | 42 CFR 422.504(i) |
| Update the provider directory within 30 days of a change | Federal | 42 CFR 422.111(m), 422.2267(e)(11) |
| Publish the directory in a form that programs can read without a sign-in, and give it to CMS for Medicare's own site from plan year 2026. Confirm once a year that it is correct | Federal | 42 CFR 422.120, 422.111(m) |
| Notify members in writing when a provider they see leaves the network | Federal | 42 CFR 422.111(e) |
| Pay contracted providers according to the contract, which has to state a time limit. For other providers, pay 95% of clean claims within 30 days | Federal | 42 CFR 422.520 |
| An exclusion ends payment from its effective date, with a few exceptions such as emergencies | Federal | 42 CFR 1001.1901(b) and (c) |
| From plan year 2028, verify each provider's directory entry at least every 90 days (hospitals at least every 12 months), and remove departed providers within 5 business days | Federal | 42 U.S.C. 1395w-22(c)(3) |
| Peer review records are private and privileged, with exceptions. Health plans are not named in the statute | State | 63 O.S. 1-1709.1, a question for counsel |

License and training records are generally not patient health information. An applicant's own health answers can contain it, and so can malpractice documents that name patients. Social Security numbers also make Oklahoma's breach law relevant.

## AI

We found no rule that directly covers AI in credentialing.

- NCQA states that its standards "do not specifically address AI", but that it may look at AI in "activities that require human decision making". It expects an organization that uses AI to have a framework and policies that are fair to members, and points to the NIST AI Risk Management Framework (July 28 2025 update).
- As an example, NCQA says that licensed professionals, not AI, have to make the decision when care is denied as not medically necessary (same update).
- NCQA's new standards for AI apply to accreditation reviews that start in July 2027 or later. The [public draft](https://wpcdn.ncqa.org/www-prod/AI-Standards-in-2027-HPA_Overview-Memo.pdf) covers approving care, coordinating care for members who need a lot of it, and finding members whose health is at risk. It doesn't list credentialing.
- CMS has stated that an algorithm alone can't be the basis for a denial (FAQ, Feb 6 2024). That statement is about coverage decisions, not credentialing.

In the prototype, AI doesn't make decisions or resolve issues. That is our own choice.

## Not confirmed

- The final wording of NCQA's 2026 standards. They are sold and not published. Rows marked NCQA are based on public guides, update sheets and comment drafts (CR 2 and CR 7 on the 2027 draft).
- How 25 U.S.C. 1647a applies to a Medicare Advantage plan's own credentialing. See [tribal health programs](#tribal-health-programs).
- Whether the plan is, or wants to be, NCQA accredited.

## New and proposed rules

The prototype doesn't include these yet:

- **Directory:** a law from February 2026 sets stricter rules from 2028. A plan will have to confirm a doctor's listing at least every 90 days and a hospital's at least every 12 months. When it finds that a provider has left the network, it has 5 business days to remove them. CMS [proposed the details](https://www.federalregister.gov/documents/2026/10/20/2026-21420/medicare-program-implementation-of-sections-6219-6220-and-6224-of-the-consolidated-appropriations) in October 2026.
- **Enrollment in Medicare:** in November 2026, CMS proposed that every eligible provider who bills a Medicare Advantage plan has to be enrolled in Original Medicare ([CMS-6098-P](https://www.federalregister.gov/documents/2026/11/19/2026-23461/medicare-medicaid-and-marketplace-programs-comprehensive-regulations-to-uncover-suspicious)). If the rule becomes final, it applies from January 1, 2030.

## Sources

- Federal rules, as of December 1 2026: [42 CFR 422.202](https://www.ecfr.gov/current/title-42/section-422.202), [422.204](https://www.ecfr.gov/current/title-42/section-422.204), [422.205](https://www.ecfr.gov/current/title-42/section-422.205), [422.220](https://www.ecfr.gov/current/title-42/section-422.220), [422.222](https://www.ecfr.gov/current/title-42/section-422.222), [422.752](https://www.ecfr.gov/current/title-42/section-422.752), [422.224](https://www.ecfr.gov/current/title-42/section-422.224), [422.402](https://www.ecfr.gov/current/title-42/section-422.402), [422.504](https://www.ecfr.gov/current/title-42/section-422.504), [422.111](https://www.ecfr.gov/current/title-42/section-422.111), [422.120](https://www.ecfr.gov/current/title-42/section-422.120), [422.520](https://www.ecfr.gov/current/title-42/section-422.520), [1001.1901](https://www.ecfr.gov/current/title-42/section-1001.1901), [45 CFR 60.20](https://www.ecfr.gov/current/title-45/section-60.20)
- CMS on the provider directory: [guide, September 2026](https://www.cms.gov/files/zip/mpf-ma-provider-directory-technical-guide-09042026-final-zip.zip), [test codes, May 2026](https://www.cms.gov/files/document/ma-provider-directory-testing-memo-05082026-final-pdf.pdf), [questions and answers, September 2026](https://www.cms.gov/files/document/mpf-provider-directory-implementation-office-hours-qa-09162026-final-pdf.pdf)
- [Medicare Managed Care Manual, chapter 6](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/mc86c06.pdf)
- [42 U.S.C. 1395w-22](https://www.law.cornell.edu/uscode/text/42/1395w-22), [25 U.S.C. 1621t](https://www.law.cornell.edu/uscode/text/25/1621t), [25 U.S.C. 1647a](https://www.law.cornell.edu/uscode/text/25/1647a), [25 U.S.C. 5321](https://www.law.cornell.edu/uscode/text/25/5321)
- Oklahoma Statutes, compiled November 2026: [Title 36](https://www.oklegislature.gov/OK_Statutes/CompleteTitles/os36.pdf), [Title 63](https://www.oklegislature.gov/OK_Statutes/CompleteTitles/os63.pdf)
- NCQA: [credentialing guide](https://wpcdn.ncqa.org/www-prod/NCQA-Credentialing-eBook-2025.pdf), [July 2025 update](https://wpcdn.ncqa.org/www-prod/2025-HPA-Policy-Updates_7-28-25.pdf), [answer on monthly checks, September 2025](https://www.ncqa.org/programs/health-plans/behavioral-health-accreditation/faq/all/), [questions on software and data collection](https://www.ncqa.org/programs/health-plans/credentials-verification-organization-cvo/faqs/all/), [draft standards for AI](https://wpcdn.ncqa.org/www-prod/AI-Standards-in-2027-HPA_Overview-Memo.pdf)
- OIG: [how to search the exclusion list](https://oig.hhs.gov/exclusions/tips.asp), [September 2026 data brief](https://oig.hhs.gov/documents/audit/11935/A-02-24-01013-highlights.pdf)
- [NPDB Query](https://www.npdb.hrsa.gov/hcorg/queryMerge.jsp)
- [CMS-6098-P fact sheet](https://www.cms.gov/newsroom/fact-sheets/comprehensive-regulations-uncover-suspicious-healthcare-crush-proposed-rule-cms-6098-p)
- Example plan policies: [Network Health practitioners](https://www.networkhealth.com/__assets/pdf/provider-resources/credentialing/credentialing-process.pdf), [Network Health facilities](https://www.networkhealth.com/__assets/pdf/provider-resources/credentialing/initial-ongoing-assessment-organizational-providers.pdf), [Fallon Health](https://fallonhealth.org/-/media/Files/ProviderPDFs/PMcredentialing.ashx)
