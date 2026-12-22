# Security and privacy

What could go wrong, what stops it, and what is not protected yet.

## What is worth protecting

1. **The decision.** Someone unqualified gets approved, or someone qualified gets declined for a bad reason.
2. **The record.** Someone changes history so that nobody can tell what was known at the time.
3. **The person.** Social Security numbers, malpractice reports and health answers reach someone who should not see them.

## Threats and controls

| Threat | What stops it |
|---|---|
| The AI makes something up | The quote check. A reading cannot set a status |
| A document contains instructions for the AI | The model only returns values. Nothing it says can approve, or choose which sources are asked |
| A coordinator approves their own work | Refused by the command and by a database trigger |
| Someone changes evidence after a decision | No updates or deletes, a closed file, and a hash made again each time the file is opened |
| Two people act at once | The file is locked for the length of the change. A second signature is refused |
| An applicant opens someone else's file | The command and the page both compare the file with the signed-in person |
| A visitor reaches another visitor's copy | A random 122-bit id in a cookie that scripts cannot read, and every key carries it |
| A form is tampered with | Every field is checked for type, length and allowed values |
| Harmful text in a document or a note | React escapes all of it. The content policy blocks scripts from other sites |
| Someone opens hundreds of demo copies | Limits for each address, each minute, and in total. One in use is never taken away |

## Sensitive data

**Social Security numbers.** The system never holds one. People record that they compared it, and how. Anything they type that looks like one is refused, including with odd spacing or full-width digits.

**Data Bank reports.** Federal law limits each to the review it was requested for ([45 CFR 60.20](https://www.ecfr.gov/current/title-45/section-60.20)). The page says only that a report exists, or that the name on it differs. Opening it is logged. Its content never goes to the model, the applicant, compliance staff, the log, or the evidence saved with a decision. That record holds a hash of the report instead, so a change would still show.

**Visitors.** The app stores no IP address. To limit abuse it keeps a hash that tells one address from another for a day.

## Where each rule is enforced

| Rule | App | Database |
|---|---|---|
| AI output is only a reading with a quote | Yes | No column for anything else |
| A source that is down is never a pass | Yes | |
| Every answer is reviewed by a named person | Yes | |
| Nothing open when a file is approved | Yes, in the same transaction | |
| A name match is settled only by an identity check | Yes | Constraint |
| Medical directors sign clean files only | Yes | Trigger |
| Nobody decides a file they worked on | Yes | Trigger |
| A decline needs grounds, a vote and a second reviewer | Yes | Constraint and trigger |
| Evidence is never edited or deleted | No code does it | Trigger |
| A decided file is closed | Yes | Trigger |
| Every change has a log line | Yes, or the change fails | |

The first column explains. The second holds when the first has a bug. The empty cells are honest gaps: a person with direct access to the database could add a decision to an unfinished file, because the rules engine lives in the app.

## The log

Every change writes one line in the same transaction: who, what, when, on which file and why. Opening a Data Bank result is logged too. Lines cannot be edited. NCQA names false dates, and crediting a check to someone who did not do it, as violations, so the log keeps both the working date and the moment the row was written.

## In the browser

Pages send a content security policy, `nosniff`, a same-origin referrer policy, no framing, and no camera, microphone or location. Search engines are told to stay out. Next.js needs small inline scripts, so the policy allows those. A real version would use a one-time code for each page load.

## Not protected yet

| Gap | Why it is open | Before real data |
|---|---|---|
| No sign-in | The demo lets you act as anyone | [Accounts](../version-2/design.md#accounts) |
| No alerts | Nobody is on call for a demo | [Admin log and alerts](../version-2/design.md#logging-and-alerts) |
| The database owner can switch off triggers | One database login does everything | A second login for the app that cannot change tables |
| The log can be deleted with the database | One copy | Copy it to separate storage that only accepts new lines |
| No virus scan | There is no upload | Files stay locked until scanned |
| No contracts for health data | Everything is made up | Signed agreements with hosting, database and any AI vendor, if the plan's privacy officer says they apply |
