# Proof for each rule

For each rule: where it comes from, what the app does about it, and how we know that still works.

The last column names what was broken on purpose. `npm run break` removes each of those safeguards in a copy, one at a time, and at least one test has to fail. Run it and you get the same answer. [How it works](../engineering/testing.md#breaking-things-on-purpose).

> Software cannot make a plan compliant. Policies, contracts and trained people do that. This page covers the part software can hold, and lists [what it does not do yet](#not-done-yet) and [what stays with the plan](#what-stays-with-the-plan). Nothing here is legal advice.

## Who may join the network

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| The license is confirmed by the board that issued it | 42 CFR 422.204(b)(2) | The applicant's copy never counts as the check. "No record" is a problem, not a pass | `pass a license when the source has no record`, `ignore a different number at the source` |
| The license is in effect on the day of the decision | CMS manual, ch. 6, §60.3 | The file cannot be approved, whatever anyone writes | `let Inactive pass as active`, `pass a license that ran out`, `approve a license that is not in effect` |
| Nobody on the federal exclusion list is approved | 42 CFR 422.204(b)(4) | A confirmed match rules the file out, in the app and in the database | `approve someone confirmed to be on an exclusion list`, `approve someone confirmed on an exclusion list, in the database` |
| A name match is not enough, either way | OIG guidance | Only a recorded identity check settles it | `settle a name match without an identity check`, `wave a name match through as explained` |
| A facility is licensed | 42 CFR 422.204(b)(1) | A facility without a license stays open | `let a facility in without a license` |
| A facility is accredited or was inspected | 42 CFR 422.204(b)(1) | An inspection counts for 36 months | `accept a survey of any age` |
| A facility's owners are checked too | OIG data brief A-02-24-01013 | Every owner on the form, even one missing from the profile | `check only the first owner`, `ignore owners who differ from the profile` |
| Checks are recent when the decision is made | CMS manual §60.3, NCQA | Each check has a last day. After that it is done again | `accept checks of any age` |
| A tribal program's license exemption belongs to the job | 25 U.S.C. 1621t | It applies only where the program employs the person, and the committee decides | `stretch the tribal exemption to people it does not employ`, `keep the tribal exemption from the committee` |

## When something goes wrong

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A check that failed is not a check that passed | 42 CFR 1003.200(b)(4) | A source that is down leaves the line open | `let a source that is down pass` |
| Discipline is found even when the applicant leaves it out | 42 CFR 422.204(b)(2) | The board's answer and the application are compared, both ways | `overlook discipline the application left out`, `overlook discipline only the applicant reports` |
| Every problem is dealt with | Practice | Each one is settled on its own, by name, with a reason | `raise only the first problem on a line`, `finish a line when one of its problems is settled` |
| Providers are watched between reviews | NCQA CR 5 | A monthly check opens a file when something changed | `flag nothing in the monthly check`, `keep a monthly finding from the committee` |
| A full review happens at least every three years | 42 CFR 422.204(b)(2)(ii) | A monthly finding never moves that date later | `let a monthly finding push the full review back` |

## Who decides

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A person reviews every answer a source gives | NCQA FAQ, 2023 | An answer nobody reviewed keeps the file open | `skip the human review`, `review evidence nobody looked at` |
| Only a clean file may skip the committee | NCQA CR 2 | The medical director signs clean files. The database refuses the rest | `let the medical director sign a committee file`, `let the medical director sign a file that is not clean, in the database` |
| Nobody decides a file they worked on | Practice | Refused in the app and in the database | `let people decide files they worked on`, `take a signature from someone who worked on the file` |
| The committee is a real one | NCQA CR 2 | At least three votes, and the vote has to match the decision | `accept a committee of one`, `accept a vote that went the other way` |
| A decline has a written reason | 42 CFR 422.205(a) | No reason, no decline. The notice is due in 10 days | `decline without a written reason` |
| A decline does not rest on board certification alone | 36 O.S. 4405.1 | Refused | `decline on board certification alone` |
| A second person checks each decline for discrimination | Practice | It has to be a medical director or chair who did not work on the file | `take a second reviewer from any role`, `accept the signer as their own second reviewer` |

## The record an auditor sees

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| Who, what, when and why, for every change | NCQA CR 8 | One log line in the same transaction, or the change fails | `take a check by hand without a name`, `forget who checked by hand` |
| No false dates and no borrowed names | NCQA CR 8 | The server sets the time. The log cannot be edited | `accept a signature from the future`, `rewrite the log of sign-ins` |
| Evidence stays as it was | NCQA CR 8 | The database refuses edits and deletes | `allow evidence to be edited`, `add evidence to a decided file` |
| You can see what was known when the decision was made | 42 CFR 422.504(d) | The evidence is saved with the decision and compared each time the file opens | `take a decision with no evidence in it`, `overlook a review changed after the signature` |

## Personal data

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| A Data Bank report is used only for the review it was requested for | 45 CFR 60.20 | Compliance and the applicant never see it. Opening it is logged | `open a Data Bank result to compliance`, `ask the applicant about a Data Bank result` |
| It does not spread | 45 CFR 60.20 | It is not copied into findings or decisions | `put Data Bank content in a finding`, `copy Data Bank answers into the decision` |
| Social Security numbers are protected | 24 O.S. 162-166 | There is no place for one, and typing one is refused | `store a Social Security number`, `store a Social Security number typed one digit at a time` |
| An applicant sees only their own file | Practice | Checked by the page and by every command | `let an applicant into someone else's file` |
| People can do only what their role allows | NCQA CR 8 | Each command has a list of roles | `let any role run any command` |

## AI

| Rule | Source | What the app does | Broken to prove it |
|---|---|---|---|
| AI never decides | NCQA update, July 2025. NIST AI framework | It can only return a value with a quote. There is no field for anything else | `use a reading whose words are not on the page`, `take a decision with no evidence in it` |
| AI does not make things up unnoticed | The same | The quote has to be in the document and has to show the value | `accept a quote that is not in the document`, `accept a date the quote does not show` |
| A person can take over | The same | They type the value with its quote, and the same checks run | `take a person's reading without a quote` |

## Accounts

Built to [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), which binds federal agencies and is good practice for everyone else.

| Rule | What the app does | Broken to prove it |
|---|---|---|
| Guessing is limited | Ten wrong tries in 15 minutes, a hundred in a row | `let someone guess one password forever`, `let slow guessing go on for good` |
| Leaked passwords are refused | Checked against a public list, without sending the password | `take a leaked password` |
| An empty chair is signed out | After 30 minutes, and after 24 hours at most | `stay signed in when nobody is there` |
| A stranger learns nothing | The same answer whether or not an account exists | `say that an email was free` |

## Not done yet

| Rule | Source | What is missing |
|---|---|---|
| Staff sign in, with a second step | NIST, and any security review | Applicants have accounts. Staff are still a menu in the demo |
| Only the applicant signs, and signs again when an answer changes | NCQA, 12A O.S. 15-107 | [Designed](../version-2/design.md#signing), being built now |
| Applicants can see what was sent in and correct it | NCQA CR 1 | They see their status and what is missing. There is no way to dispute a source's answer yet |
| Records are kept 10 years, counted from the end of the contract | 42 CFR 422.504(d) and (e) | Nothing is deleted from a file, but there is no schedule, legal hold or export |
| A yearly audit of changes, from a random sample | NCQA CR 8 | The log has what it needs. Nothing draws the sample |
| The provider directory is updated within 30 days | 42 CFR 422.111(m) | An approval does not leave this system |
| Someone is told when something looks wrong | Good practice | [Designed](../version-2/design.md#logging-and-alerts) |
| Real answers from boards and federal lists | 42 CFR 422.204 | [Simulated](../../src/sources/index.ts), behind one function |

## What stays with the plan

- **Policies and training.** NCQA asks for a written policy, named roles and yearly training. Software can only enforce what the policy says.
- **Contracts.** One with every company that holds the data, and one with any verification vendor. The plan [keeps the responsibility](https://www.ecfr.gov/current/title-42/section-422.504) either way.
- **Questions for counsel.** Whether Oklahoma's clock and insurance laws reach the plan, whether committee records are privileged, and what a data breach would require. [The list](../version-2/design.md#questions-for-the-plan).
- **The decision.** That one is on purpose.
