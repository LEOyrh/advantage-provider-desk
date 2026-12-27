# Security and privacy

This page lists the main threats, the controls against them, and what is not protected yet.

## What needs protection

1. **The decision.** An unqualified person could be approved, or a qualified person could be declined for a bad reason.
2. **The record.** Someone could change the history so that it no longer shows what was known at the time.
3. **Personal data.** Social Security numbers, malpractice reports and health answers could reach someone who should not see them.

## Threats and controls

| Threat | Control |
|---|---|
| The AI invents a value | [The quote check](../product/ai.md#how-a-reading-is-checked) confirms that the words the AI quotes are in the document and show the value. A reading cannot set a status |
| Two AI models make the same mistake on a scan | Their agreement does not count as verification. A person reviews the value, and then the board is checked. [This happened in our test](reading.md#test-results-for-the-two-ai-models) |
| Someone runs up the AI bill | Limits for each workspace (a visitor's own copy of the app), for each internet address and for everyone together. A call is counted before it is made. Resetting the demo does not reset the count for an address or for everyone. Above the limit, the site shows recorded answers |
| A document contains instructions for the AI | The model only returns values, and none of them can approve a provider. Some values decide which items apply, so a person reviews the application too. [More](../product/ai.md#instructions-hidden-in-a-document) |
| Someone uses a [note to the AI](learning.md) to mislead it | A second person approves each note. Notes stay in their workspace. Only the first of the two AIs receives them, and its answer goes through all the usual checks |
| A coordinator approves their own work | Refused by the command and by a database trigger |
| Someone changes evidence after a decision | Updates and deletes are blocked, the file is closed, and the hash is computed again each time the file is opened. [What the hash proves](#what-the-hash-proves) |
| Two people act at once | The file is locked for the length of the change. A second signature is refused |
| An applicant opens someone else's file | The command and the page both compare the file with the signed-in person |
| A visitor reaches another visitor's workspace | A random 122-bit id in a cookie that scripts cannot read, and every key includes it |
| Someone opens your application | A workspace that belongs to an account opens only for that account. The id in the cookie is not enough |
| Someone signs for you on a computer you left open | Signing asks for the password again, and wrong guesses count toward the usual limits. A sign-out or a new password stops a signature that is in progress |
| Someone at the plan deliberately misreads an answer | Staff cannot replace an answer that a provider typed into the form. In the sample files the application is a document, so staff can correct what the AI read. To do that, they have to copy the question together with its answer. The app refuses a copy that continues to the next question if that question has a different answer. Their name is recorded with it |
| Someone changes what you signed | The database refuses. The receipt computes the hash again each time it opens |
| The prototype shows something false about a real doctor | A number that can belong to a real person is sent to the real NPI registry, and to no simulated source |
| A recruiter learns what a provider answered | They only see which part comes next and the day of the last progress. All yes-or-no questions count as one part, and the progress never moves back, so a pause or a changed answer does not reveal anything. The database refuses anything more exact |
| Someone takes an invitation link from the database or the request log | The database has only a hash of the link, and the secret code in the link never reaches the request log. If a used link is opened again, it shows no name |
| An invitation reaches the wrong person, and they start with it | A new link transfers the invitation to the person who starts with that link. What the first person typed stays in their own account |
| A mail filter opens a link, and it looks as if a provider has started | Only pressing the button counts |
| Someone guesses a password | Sign-in stops after ten wrong guesses in 15 minutes. After a hundred in a row, the password has to be reset. [Accounts](accounts.md#the-rules) |
| Someone signs up as you | The link in your inbox and the password are both needed |
| Someone changes your password | You get an email about it at once, which explains how to take the account back |
| Someone reads or forwards an email about your application | It states only that something is new or needed. It does not state what it is or for whom |
| Someone opens another person's notice by its number | Reading a notice and marking it as read both check whose it is |
| A stranger starts the hourly run | It runs only with a secret that the host has, and does not run while no secret is set. Starting it twice has no effect the second time |
| Someone tests which emails have accounts | The site shows the same message in both cases. Only the inbox's owner learns more |
| A form is tampered with | Every field is checked for type, length and allowed values |
| Harmful text in a document or a note | React escapes all of it. The content policy blocks scripts from other sites |
| Someone overloads the real registry, or fills the database | Each workspace is limited to 60 registry requests, 2,000 changes, 3,000 entries about people on rosters, and five applications |
| The [public directory](feed.md#the-public-directory) reveals too much | Only the values on a fixed list are copied into it, so nothing else from a file can appear there. It does not show why payments are on hold, dates of birth, or people who are still applying. The workspace of someone who signed up has no public directory |
| A member reaches a doctor who may not see them | When a check finds that a doctor may not see members, the directory changes in the same step. The database refuses to end a provider's place in the network unless the update for the other systems is saved with it |
| Someone opens hundreds of demo workspaces | Limits for each internet address, for each minute, and in total. Resetting the demo counts as one more workspace for that address. A workspace in use is never removed, so with 400 in use no new visitor can open one |
| Someone far away attacks or copies the site | Vercel's firewall only lets in visitors from Texas and Oklahoma. It goes by the location of the internet address, so a VPN can get around it |
| Someone copies the national registry through this site | Each workspace can send 60 registry requests, and a reset does not add more. Each request returns at most 20 people |

## Sensitive data

**Social Security numbers.** The system has no field for one. When a name is on a federal list, staff compare the number outside the app, and only record the result and how they compared it. Any typed text that looks like one is refused, however the digits are spaced or grouped, and also in the digits of other writing systems. A number split up by words would not be detected.

**Data Bank reports.** Federal law limits each report to the review it was requested for ([45 CFR 60.20](https://www.ecfr.gov/current/title-45/section-60.20)). These rules apply:

- The page shows only that a report exists, or that the name on it differs. Opening it is logged.
- The system never copies its content to the model, the applicant, compliance staff, the log, or the evidence saved with a decision. That record holds a hash of the report instead, so a change can still be detected.
- When someone applies again, or recredentialing starts, the report stays on the old file and the Data Bank is checked again. The database does not allow the old report to be copied to the new file.
- The reason a reviewer gave for resolving such a finding is shown to the people who may open the report. The log leaves it out, and the decision holds a hash of it.
- A reason for declining goes to the applicant, so the committee is responsible for what it contains.

**Accounts.** The app stores a name, an email and a hash of the password until the person deletes them. An account for looking around has no email and is deleted after a day. See [what is kept](accounts.md#what-is-kept).

**Applications.** An application contains a name, a date of birth, a work history, and answers about discipline, felonies, drug use and limits on the work. Some of this is highly private. The first page therefore says that this is a prototype, asks people not to enter private information, and offers to fill in the form for a fictional person. Saved answers are deleted when the form is signed, and the signed form is deleted with the account.

The form is not sent to an AI. An AI does read the documents that go with it, which are [fictional](../product/applying.md#documents) but contain some of the answers from the form, such as the name and the specialty. When someone applies again, the page shows their earlier applications, places and owners, but nothing that the plan wrote or asked about them.

**Pages for the AI.** On the **Read a scan** page, the AI can only read our [seven sample pages](reading.md#the-pages). The browser sends the name of a page and never an image. Two kinds of text from a visitor can reach an AI: the answers printed on a sample document, such as a name and a specialty, and a note for the first AI that a second person has approved. The second AI is reached through Vercel, which may only use a company that [has agreed not to keep the page](https://vercel.com/docs/ai-gateway/security-and-compliance/zdr). The second AI needs no permanent key, because Vercel gives the app credentials that expire after a few hours. The first AI, Claude, is called with a permanent key, which has a spending limit.

**Visitors.** The app stores no IP address. To limit abuse, it keeps a hash of the address with each demo workspace, which is deleted with the workspace. The log of sign-ins and the count of AI calls keep such a hash too, and those stay. The same address gives a different hash the next day, so around midnight UTC one address can use up two days' share of new workspaces.

## Where each rule is enforced

An empty cell means that the database does not check the rule.

| Rule | App | Database |
|---|---|---|
| AI output is only a reading with a quote | Yes | No column for anything else |
| A scan with an open value is not added to the file | Yes | |
| An AI's or a person's reading of a scan is never edited | No code does it | Trigger |
| A person cannot approve their own note to the AI | Yes | Trigger |
| An unavailable source never counts as a pass | Yes | |
| A manual check is valid only after two people have done it | Yes, and their results have to match | Trigger, which checks that they are two different people |
| A provider is not approved or declined while a colleague has an open question | Yes | Trigger |
| Only the person who was asked can answer | Yes | Trigger |
| Every result is reviewed by a named person | Yes | |
| No item is open when a file is approved | Yes, in the same transaction | Trigger, from the saved evidence |
| A license that is not in effect rules out approval | Yes | Trigger, from the saved evidence |
| Someone confirmed on an exclusion list is never approved | Yes | Trigger |
| A name match is resolved only by an identity check | Yes | Constraint |
| Medical directors cannot sign a file that needs the committee | Yes | Trigger, from the saved evidence |
| A person signs only what was on their page | Yes, by comparing the hash of the evidence | |
| A person cannot approve or decline a provider if they worked on the file | Yes | Trigger |
| A decline needs grounds, a vote and a second reviewer | Yes | Constraint and trigger |
| A decline is final only when the second reviewer has confirmed it, for the same evidence | Yes | Trigger |
| Nobody can approve a file while a decline waits for its second review | Yes | Trigger |
| Claims and the directory are updated about every change | Yes, or the change fails | Trigger, when someone's place in the network ends |
| Updates sent to claims are never edited | No code does it | Trigger |
| Evidence is never edited or deleted | No code does it, except to delete a whole demo workspace | Trigger |
| A decided file is closed | Yes | Trigger |
| What someone signed is never edited | No code does it | Trigger |
| A workspace opens only for the account it belongs to | Yes | |
| No data is invented about a real person | Yes | |
| Every change to a file has a log entry | Yes, or the change fails | |
| Every view of a file has a log entry | Yes, or the page does not open. In a demo workspace, [only the first 3,000 views](#the-log) are recorded | |
| Everyone who needs to know about a change is notified | Yes, or the change fails | |
| What someone was told is never edited | No code does it | Trigger |

The app shows the user why something is refused. The database still enforces its rules if the app has a bug.

Where the table says "from the saved evidence", the trigger depends on the app. The app writes a copy of the evidence into each decision, and the trigger refuses a decision that this copy does not support. It cannot tell whether the copy is right, because the rules engine is in the app.

## What the hash proves

Each decision holds a copy of its evidence and a hash of that copy. When someone opens the file, the page computes the hash again. It then compares every document, reading, source result, review and resolution the decision is based on with the copy.

This detects a change to any one of them, including a change made outside the app. It does not detect a change by someone who can edit everything and creates a new copy with a new hash. Detecting that requires a second copy of the log, stored where they cannot reach it.

## The log

Every change writes one entry in the same transaction, with who, what, when, on which file and why. Opening a Data Bank result is logged too.

**Access is logged as well.** The log records when someone opens a file or a profile, is refused, acts as someone else, or downloads the log. The entry is written before the page is created, so the page of a file cannot be opened without one. Opening the same page twice within ten minutes creates one entry, because repeated reloads would otherwise hide the other entries. The same applies to a repeated refusal. A view of a profile is recorded under that provider's newest file.

The log does not record when someone opens a list, such as the work queue, monthly monitoring or the history of a file in the log. It also does not connect two workspaces of the same visitor, such as the demo and the one for their own application. When a visitor switches between them, the log does not show which staff member they were acting as in the other one.

Only compliance can read the access entries, because they contain information about colleagues. Compliance can download the log for an auditor, and the download is logged too.

Health plans that hold health data have to review such records regularly ([45 CFR 164.308(a)(1)(ii)(D)](https://www.law.cornell.edu/cfr/text/45/164.308)). Whether credentialing data counts is [a question for the plan](../version-2/design.md#questions-for-the-plan). People have to do this review, because the app does not raise alarms yet.

Sign-ins have [their own log](accounts.md#what-is-kept). Log entries cannot be edited. A demo workspace stops recording views after 3,000, and the log then states this.

NCQA treats it as a violation when a record has a false date, or names someone who did not do the work. Every entry therefore has the name of the person who acted, or "System" if the app did it without a person. It also has two dates, because the demo has its own date, which can differ from the real one. The spreadsheet you can download has both.

## Browser security settings

Pages send a content security policy, `nosniff`, a same-origin referrer policy, no framing, and no camera, microphone or location. Search engines are told not to index the site. Next.js needs small inline scripts, so the policy allows those. A real version would use a one-time code for each page load.

## Not protected yet

Because of these gaps, the prototype must not be used with real provider data. A plan would have to close all of them first.

| Gap | Why it is open | How to close it |
|---|---|---|
| Staff have no accounts of their own | In the demo, you can switch between people so that you see every role | [Invite each person](../version-2/design.md#accounts) and ask for a second step when they sign in |
| Applicants sign in with only a password | A second step is not built yet | Add a passkey or a code from an app |
| Nobody is told when something goes wrong, such as an error or an attack. The Alerts page is only a mock-up | Nobody is on call for a demo | Build [the system log and its alerts](../version-2/design.md#logging-and-alerts) |
| Someone who gets the app's database login could switch off the protections in the database, such as the one that blocks changes to past records | The app uses one login for everything | Give the app its own login, which cannot switch off those protections |
| Someone who deletes the database also deletes the history of who did what | There is only one copy of the history | Keep a second copy in separate storage that only accepts new entries |
| Social Security numbers are not blacked out for the AI | None of the sample pages has one | Find the number with text recognition and cover it before the page is sent |
| No virus scan | There is no upload | Scan each uploaded file before anyone can open it |
| No contracts for health data | All data is fictional | Sign agreements with the hosting, database and AI companies, if the plan's privacy officer says they apply |
