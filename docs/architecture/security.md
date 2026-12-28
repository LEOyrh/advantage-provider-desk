# Security and privacy

This page lists what could go wrong, what the app does about it, and what isn't protected yet.

## What needs protection

1. **The decision.** An unqualified person could be approved, or a qualified person could be declined for a bad reason.
2. **The record.** Someone could change the history so that it no longer shows what the plan knew at the time.
3. **Personal data.** Social Security numbers, malpractice reports and health answers could reach someone who shouldn't see them.

## Decisions and evidence

| What could happen | What the app does |
|---|---|
| A coordinator approves their own work | The app refuses it, and so does the database |
| Someone changes evidence after a decision | The database blocks changes and deletions, and the file is closed. Each time someone opens the file, the app also checks that the evidence still matches the copy saved with the decision. [How this works](#what-the-hash-proves) |
| Two people act at once | The file is locked while a change is being saved. A second signature is refused |
| Someone at the plan deliberately misreads an answer | Staff can't replace an answer that a provider typed into the form. In the sample files, the application is a document, so staff can correct what the AI read. They have to copy the question together with its answer, and the app records their name. If they also copy the next question and its answer is different, the app refuses the copy, because it can't tell which answer is meant |
| Someone changes what you signed | The database refuses it. Each time you open the receipt, the app checks that the text you signed is unchanged |
| A member finds a doctor who may not see them | When a check finds that a doctor may not see members, the directory changes in the same step. The database refuses to end a provider's place in the network unless the update for the other systems is saved with it |
| The prototype shows something false about a real doctor | If an NPI number can belong to a real person, the app looks it up in the real NPI registry and never in a simulated source |

## AI

| What could happen | What the app does |
|---|---|
| The AI invents a value | The app [checks each value](../product/ai.md#how-a-reading-is-checked). The line that the AI copied has to be in the document and show the value. A reading can't set a status |
| Two AI models make the same mistake on a scan | Even if they agree, the value doesn't count as verified. A person reviews it, and then the board is checked. [This happened in our test](reading.md#test-results-for-the-two-ai-models) |
| A document contains instructions for the AI | The AI only returns values, and none of them can approve a provider. Some values decide which items apply, so a person reviews the application too. [More](../product/ai.md#instructions-hidden-in-a-document) |
| Someone uses a [note to the AI](learning.md) to mislead it | A second person has to approve each note. Notes stay in their workspace, which is a visitor's own copy of the app. Only the first of the two AIs gets them, and its answer goes through all the usual checks |
| Someone runs up the AI bill | There are limits for each workspace, for each internet address and for everyone together. A call is counted before it is made. Resetting the demo doesn't reset the count for an address or for everyone. Above the limit, the site shows saved answers |

## Applicants and their data

| What could happen | What the app does |
|---|---|
| An applicant opens someone else's file | The app compares the file with the person who is signed in, both when a page opens and when something is saved |
| A visitor gets into another visitor's workspace | Each workspace has a random 122-bit id, which is stored in a cookie that scripts can't read. Every key in the database includes it |
| Someone opens your application | A workspace that belongs to an account only opens for that account. The id in the cookie isn't enough |
| Someone signs for you on a computer you left open | You have to enter your password again to sign, and wrong guesses count toward the usual limits. If you sign out or change the password, a signature in progress stops |
| A recruiter finds out what a provider answered | They only see which part comes next and the day of the last progress. All yes-or-no questions count as one part, and the progress never moves back, so a pause or a changed answer doesn't reveal anything. The database refuses anything more exact |
| Someone takes an invitation link from the database or the request log | The database only has a [hash](#what-the-hash-proves) of the link, which can't be turned back into it. The secret code in the link never reaches the request log. If a used link is opened again, it shows no name |
| An invitation reaches the wrong person, and they start with it | A new link moves the invitation to the person who starts with that link. What the first person typed stays in their own account |
| A mail filter opens a link, and it looks as if a provider has started | Only pressing the button counts |
| Someone reads or forwards an email about your application | It only says that something is new or needed. It doesn't say what it is or for whom |
| Someone opens another person's notice by its number | The app checks whose notice it is before it shows it or marks it as read |
| The [public directory](feed.md#the-public-directory) shows too much | Only the values on a fixed list are copied into it, so nothing else from a file can appear there. It doesn't show why payments are on hold, dates of birth, or people who are still applying. If someone signed up, their workspace has no public directory |

## Accounts

| What could happen | What the app does |
|---|---|
| Someone guesses a password | Sign-in stops after ten wrong guesses in 15 minutes. After a hundred in a row, the password has to be reset. [Accounts](accounts.md#the-rules) |
| Someone signs up as you | They would need the link in your inbox as well as the password |
| Someone changes your password | You get an email about it right away, which explains how to take the account back |
| Someone tests which emails have accounts | The site shows the same message in both cases. Only the owner of the inbox learns more |

## The public site

| What could happen | What the app does |
|---|---|
| Someone changes a form before sending it | The app checks every field for type, length and allowed values |
| Someone puts harmful code into a document or a note | React shows it as plain text. The browser also blocks scripts from other sites |
| A stranger starts the hourly run | It only runs with a secret that the host has, and it doesn't run while no secret is set. If it is started twice, the second time has no effect |
| Someone overloads the real registry, or fills the database | Each workspace is limited to 60 registry requests, 2,000 changes, 3,000 entries about people on rosters, and five applications |
| Someone copies the national registry through this site | The 60 requests aren't renewed by a reset, and each one returns at most 20 people |
| Someone opens hundreds of demo workspaces | There are limits for each internet address, for each minute, and in total. Resetting the demo counts as one more workspace for that address. A workspace in use is never removed, so with 400 in use no new visitor can open one |
| Someone far away attacks or copies the site | Vercel's firewall only lets in visitors from Texas and Oklahoma. It goes by the location of the internet address, so a VPN can get around it |

## Sensitive data

**Social Security numbers.** The app has no field for one. When a name is on a federal list, staff compare the number outside the app, and only record the result and how they compared it. The app refuses any typed text that looks like a Social Security number, however the digits are spaced or grouped, and also in the digits of other writing systems. It wouldn't notice a number that is split up by words.

**Data Bank reports.** Under federal law, a report can only be used for the review it was requested for ([45 CFR 60.20](https://www.ecfr.gov/current/title-45/section-60.20)). The app handles these reports as follows:

- The page only shows that a report exists, or that the name on it differs. When someone opens the report, the app logs it.
- The medical directors and the committee chair can open it. A coordinator can request it and open it only if the file is assigned to them. The [Data Bank's guidebook](https://www.npdb.hrsa.gov/guidebook/AGeneralInformation.jsp) allows a plan to share a report with people who are part of the same review.
- The app never copies what the report says to the AI, the applicant, compliance staff, the log, or the evidence saved with a decision. The decision has a hash of the report instead, so a change can still be noticed.
- When someone applies again, or recredentialing starts, the report stays on the old file and the Data Bank is checked again. The database doesn't allow the old report to be copied to the new file.
- When a reviewer resolves such a finding, only the people who may open the report can see their reason. The log leaves it out, and the decision has a hash of it.
- A reason for declining goes to the applicant, so the committee is responsible for what it says.

**Accounts.** The app stores a name, an email and a hash of the password until the person deletes the account. An account for looking around has no email and is deleted after a day. See [what is kept](accounts.md#what-is-kept).

**Applications.** An application contains a name, a date of birth, a work history, and answers about discipline, felonies, drug use and limits on the work. Some of this is very private. So the first page says that this is a prototype, asks people not to enter private information, and offers to fill in the form for a fictional person. Saved answers are deleted when the form is signed, and the signed form is deleted with the account.

The app doesn't send the form to an AI. An AI does read the documents that go with it. They are [fictional](../product/applying.md#documents), but they contain some of the answers from the form, such as the name and the specialty. When someone applies again, the page shows their earlier applications, places and owners, but nothing that the plan wrote or asked about them.

**Pages for the AI.** On the **Read a scan** page, the AI can only read our [seven sample pages](reading.md#the-pages). The browser sends the name of a page and never an image. Two kinds of text from a visitor can reach an AI: the answers printed on a sample document, and a note for the first AI that a second person has approved. The app reaches the second AI through Vercel, which may only use a company that [has agreed not to keep the page](https://vercel.com/docs/ai-gateway/security-and-compliance/zdr). It needs no permanent key for that, because Vercel gives it credentials that expire after a few hours. For the first AI, Claude, it uses a permanent key with a spending limit.

**Visitors.** The app stores no IP address. To limit abuse, it keeps a hash of the address with each demo workspace, and deletes it with the workspace. The log of sign-ins and the count of AI calls have such a hash too, and those stay. The same address gives a different hash the next day, so around midnight UTC one address can use up two days' share of new workspaces.

## Where each rule is enforced

The app shows the user why something is refused. The database checks most rules as well, in case the app has a bug. An empty cell means that the database doesn't check that rule.

| Rule | App | Database |
|---|---|---|
| The AI can only return a value and the line it copied | Yes | No column for anything else |
| A scan with an open value isn't added to the file | Yes | |
| An AI's or a person's reading of a scan is never edited | No code does it | Trigger |
| A person can't approve their own note to the AI | Yes | Trigger |
| An unavailable source never counts as a pass | Yes | |
| A manual check is valid only after two people have done it | Yes, and their results have to match | Trigger, which checks that they are two different people |
| A provider isn't approved or declined while a colleague has an open question | Yes | Trigger |
| Only the person who was asked can answer | Yes | Trigger |
| Every result is reviewed by a named person | Yes | |
| No item is open when a file is approved | Yes, in the same transaction | Trigger, from the saved evidence |
| A license that isn't in effect rules out approval | Yes | Trigger, from the saved evidence |
| Someone confirmed on an exclusion list is never approved | Yes | Trigger |
| A name match is resolved only by an identity check | Yes | Constraint |
| Medical directors can't sign a file that needs the committee | Yes | Trigger, from the saved evidence |
| A person signs only what was on their page | Yes, by comparing the hash of the evidence | |
| A person can't approve or decline a provider if they worked on the file | Yes | Trigger |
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
| Every view of a file has a log entry | Yes, or the page doesn't open. In a demo workspace, [only the first 3,000 views](#the-log) are recorded | |
| Everyone who needs to know about a change is notified | Yes, or the change fails | |
| What someone was told is never edited | No code does it | Trigger |

A trigger and a constraint are two kinds of checks inside the database. Where the table says "from the saved evidence", the database looks at the copy of the evidence that the app saves with each decision, and refuses a decision that this copy doesn't support. It can't tell whether the copy is right, because the credentialing rules are in the app.

## What the hash proves

A hash is a short code calculated from a text. If one letter of the text changes, the code changes too.

The app saves a copy of the evidence with each decision, together with a hash of that copy. When someone opens the file, the page calculates the hash again. It then compares every document, reading, source result, review and resolution behind the decision with the copy. This shows a change to any one of them, even if someone made it outside the app.

It doesn't help against someone who can edit everything, because they could also save a new copy with a new hash. To notice that, the plan would need a second copy of the log in a place that person can't reach.

## The log

The log shows who changed what, when, on which file and why. Each entry is saved together with the change. Opening a Data Bank result is logged too.

**The app also logs who looked at something.** There is an entry when someone opens a file or a profile, is refused, acts as someone else, or downloads a spreadsheet. The app writes it before it shows the page, so nobody can open a file without an entry. If someone opens the same page twice within ten minutes, there is only one entry, because many repeated entries would hide the others. The same goes for a repeated refusal. A view of a profile is recorded under that provider's newest file.

The log doesn't show when someone opens a list, such as the work queue, monthly monitoring or the history of a file in the log. It also doesn't connect two workspaces of the same visitor, such as the demo and the one for their own application. When a visitor switches between them, the log doesn't show which staff member they were acting as in the other one.

Only compliance can read the entries about who looked at what, because they contain information about colleagues. Compliance can download the log for an auditor, and that is logged too. So is every download of [the provider file for PRC](prc.md#the-provider-file).

Health plans that hold health data have to review such records regularly ([45 CFR 164.308(a)(1)(ii)(D)](https://www.law.cornell.edu/cfr/text/45/164.308)). Whether credentialing data counts is [a question for the plan](../version-2/design.md#questions-for-the-plan). A person has to do this review, because the app doesn't raise alarms yet.

Sign-ins have [their own log](accounts.md#what-is-kept). Log entries can't be edited. A demo workspace stops recording views after 3,000, and the log then says so.

NCQA treats it as a violation when a record has a false date, or names someone who didn't do the work. So every entry has the name of the person who acted, or "System" if the app did it by itself. It also has two dates, because the demo has its own date, which can differ from the real one. The spreadsheet you can download has both.

## Browser security settings

This section is for engineers. Pages send a content security policy, `nosniff`, a same-origin referrer policy, no framing, and no camera, microphone or location. Search engines are told not to index the site. Next.js needs small inline scripts, so the policy allows those. A real version would use a one-time code for each page load.

## Not protected yet

The prototype must not be used with real provider data. A plan would have to close all of these gaps first.

| Gap | Why it is open | How to close it |
|---|---|---|
| Staff have no accounts of their own | In the demo, you can switch between people so that you see every role | [Invite each person](../version-2/design.md#accounts) and ask for a second step when they sign in |
| Applicants sign in with only a password | A second step isn't built yet | Add a passkey or a code from an app |
| Nobody is told when something goes wrong, such as an error or an attack. The Alerts page is only a mock-up | Nobody is on call for a demo | Build [the system log and its alerts](../version-2/design.md#logging-and-alerts) |
| Someone who gets the app's database login could switch off the protections in the database, such as the one that blocks changes to past records | The app uses one login for everything | Give the app its own login, which can't switch off those protections |
| Someone who deletes the database also deletes the history of who did what | There is only one copy of the history | Keep a second copy in separate storage that only accepts new entries |
| Social Security numbers aren't blacked out for the AI | None of the sample pages has one | Find the number with text recognition and cover it before the page is sent |
| No virus scan | There is no upload | Scan each uploaded file before anyone can open it |
| No contracts for health data | All data is fictional | Sign agreements with the hosting, database and AI companies, if the plan's privacy officer says they apply |
