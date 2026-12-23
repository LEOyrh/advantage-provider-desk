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
| Two AIs make the same mistake on a scan | Their agreement is not taken for proof. A person looks, and then the board is asked. [It has happened](reading.md#what-two-readers-are-worth) |
| Someone runs up the AI bill | Limits for each desk, each address and everyone together. A call is counted before it is made. Starting over does not reset the count for an address or for everyone. Above the limit, the site shows recorded answers |
| A document contains instructions for the AI | The model only returns values, and none of them can approve. Some decide which lines apply, so a person reviews the application too. [More](../product/ai.md#instructions-hidden-in-a-document) |
| Someone uses a [note to the AI](learning.md) to lead it astray | A second person approves each note. Notes stay on their desk, and only the first AI gets them. Every check comes after it as before |
| A coordinator approves their own work | Refused by the command and by a database trigger |
| Someone changes evidence after a decision | No updates or deletes, a closed file, and a hash made again each time the file is opened. [What the hash proves](#what-the-hash-proves) |
| Two people act at once | The file is locked for the length of the change. A second signature is refused |
| An applicant opens someone else's file | The command and the page both compare the file with the signed-in person |
| A visitor reaches another visitor's copy | A random 122-bit id in a cookie that scripts cannot read, and every key carries it |
| Someone opens your application | A desk that belongs to an account opens only for that account. The id in the cookie is not enough |
| Someone signs for you on a computer you left open | Signing asks for the password again, and guesses count like any others. A sign-out or a new password stops a signature that is under way |
| Someone at the plan misreads an answer on purpose | What you typed cannot be read again. On paper, the quote has to hold the question and its own answer, and no other. Their name is on it |
| Someone changes what you signed | The database refuses. The receipt makes the hash again each time it opens |
| The prototype says something false about a real doctor | A number that can belong to a real person goes to the real NPI registry, and to no simulated source |
| Someone who recruits learns what a provider answered | They see which part comes next, and all yes-or-no questions count as one part. It never steps back, and it gives days, not times. The database refuses anything more exact |
| Someone takes a link to an invitation from the database or the request log | Only its hash is in the database, and the log never has the code. Whoever opens a link that was used sees no name |
| An invitation reaches the wrong person, and they start with it | A new link gives it to whoever starts with that one. What the first person typed stays in their own account |
| A mail filter opens a link, and it looks like a provider who has started | Only the button counts |
| Someone guesses a password | Ten wrong guesses in 15 minutes. A hundred in a row, then only a new password helps. [Accounts](accounts.md#the-rules) |
| Someone signs up as you | The link in your inbox and the password are both needed |
| Someone changes your password | You get an email about it at once, with the way to take the account back |
| Someone reads or forwards an email about your application | It says that something is new or needed. Not what, and not for whom |
| Someone else's notice is opened by its number | Reading one and marking one both ask whose it is |
| A stranger starts the hourly run | It answers only to a secret that the host has, and to nobody while there is none. Starting it twice does nothing the second time |
| Someone asks which emails have accounts | The same answer either way. Only the inbox's owner learns more |
| A form is tampered with | Every field is checked for type, length and allowed values |
| Harmful text in a document or a note | React escapes all of it. The content policy blocks scripts from other sites |
| Someone keeps the real registry busy, or fills the database | 60 questions, 2,000 changes and 3,000 lines about people on rosters for each desk. Nobody can apply more than five times on one |
| The [public directory](feed.md#the-public-directory) gives away too much | It is made from its own list of values: no reason for a hold, no date of birth, no one who applied. The desk of someone who signed up has none |
| A member reaches a doctor who may not see them | The directory changes in the same transaction as the finding, and the database refuses to end a place in the network in silence |
| Someone opens hundreds of demo copies | Limits for each address, each minute, and in total. Starting over is one more copy for that address. One in use is never taken away, so with 400 in use nobody new gets in |
| Someone copies the national registry through this site | 60 questions for each demo copy, starting over included, and 20 people for each |

## Sensitive data

**Social Security numbers.** The system has no place for one. People record that they compared it, and how. Anything they type that looks like one is refused, whatever the spacing, the grouping or the script. One split up by words would get through.

**Data Bank reports.** Federal law limits each to the review it was requested for ([45 CFR 60.20](https://www.ecfr.gov/current/title-45/section-60.20)). The page says only that a report exists, or that the name on it differs. Opening it is logged. The system never copies its content to the model, the applicant, compliance staff, the log, or the evidence saved with a decision. That record holds a hash of the report instead, so a change would still show. When somebody applies again, or a full review opens, the report stays on the old file and the Data Bank is asked again. The database refuses a copy. Why a reviewer settled such a finding is shown to the people who may open the report. The log leaves it out, and the decision holds a hash of it. A reason for declining goes to the applicant, so what stands in it is up to the committee.

**Accounts.** A name, an email and a hash of the password, until the person deletes them. An account for looking around has no email and goes after a day. [What is kept](accounts.md#what-is-kept). 

**Applications.** A name, a date of birth, a work history, and answers about discipline, felonies, drug use and limits on the work. Some of that is as private as it gets, and this is a prototype. The first page says so and offers to fill it in for someone who does not exist. The answers so far go when the form is signed. The signed form goes when the account does. No AI sees either. Whoever applies again gets a page with their own forms, places and owners. Nothing the plan wrote or asked goes to the browser with it. The papers that go with it are [made up](../product/applying.md#papers), and an AI reads those. They carry the name and the places from the form.

**Pages for the AI.** Only [seven sample pages](reading.md#the-pages) can be read. The browser sends the name of a page and never a picture. So the only words of a visitor that can go to an AI are the name and the places on a made-up paper. The second AI is reached through Vercel, which is told to use only a host that [does not keep the page](https://vercel.com/docs/ai-gateway/security-and-compliance/zdr). There is no key for it to leak: Vercel gives each request a sign-in that runs out after a few hours.

**Visitors.** The app stores no IP address. To limit abuse it keeps a hash with each demo copy, which goes away with the copy. The log of sign-ins and the count of AI calls keep such a hash too, and those stay. The same address gives a different hash the next day, so around midnight UTC one address can use up two days' share of fresh copies.

## Where each rule is enforced

| Rule | App | Database |
|---|---|---|
| AI output is only a reading with a quote | Yes | No column for anything else |
| A scan with something open stays out of the file | Yes | |
| What a reader said about a scan is never edited | No code does it | Trigger |
| Nobody approves their own note to the AI | Yes | Trigger |
| A source that is down is never a pass | Yes | |
| A check by hand counts once two people did it | Yes, and they have to say the same | Trigger, for the two people |
| Nothing is decided while a colleague has an open question | Yes | Trigger |
| Only the person who was asked can answer | Yes | Trigger |
| Every answer is reviewed by a named person | Yes | |
| Nothing open when a file is approved | Yes, in the same transaction | Trigger, from the saved evidence |
| A license that is not in effect rules out approval | Yes | Trigger, from the saved evidence |
| Someone confirmed on an exclusion list is never approved | Yes | Trigger |
| A name match is settled only by an identity check | Yes | Constraint |
| Medical directors sign clean files only | Yes | Trigger, from the saved evidence |
| A person signs only what was on their page | Yes, by fingerprint | |
| Nobody decides a file they worked on | Yes | Trigger |
| A decline needs grounds, a vote and a second reviewer | Yes | Constraint and trigger |
| Claims and the directory hear of every change | Yes, or the change fails | Trigger, when someone's place in the network ends |
| What claims was told is never edited | No code does it | Trigger |
| Evidence is never edited or deleted | No code does it, except to throw away a whole demo copy | Trigger |
| A decided file is closed | Yes | Trigger |
| What someone signed is never edited | No code does it | Trigger |
| A desk opens only for the account it belongs to | Yes | |
| Nothing is made up about a real person | Yes | |
| Every change to a file has a log line | Yes, or the change fails | |
| Every look at a file has a log line | Yes, or the page does not open. A demo desk stops at 3,000 | |
| Whoever has to know about a change is told | Yes, or the change fails | |
| What someone was told is never edited | No code does it | Trigger |

The first column explains. The second holds when the first has a bug.

"From the saved evidence" has a limit. The app writes a copy of the evidence into each decision, and the trigger refuses a decision its own copy does not support. It cannot tell whether the copy is right, because the rules engine lives in the app. An empty cell means the database does not check at all.

## What the hash proves

Each decision holds a copy of its evidence and a hash of that copy. When someone opens the file, the page makes the hash again. Then it compares every document, reading, answer, review and settlement the decision rests on with the copy.

It catches a change to any one of them, even by someone who went around the app. It does not catch someone who can edit everything and makes a new copy with a new hash. That takes a second copy of the log, kept where they cannot reach it.

## The log

Every change writes one line in the same transaction: who, what, when, on which file and why. Opening a Data Bank result is logged too.

**Who looked** is in the log as well: opening a file or a profile, being refused, acting as someone else, and downloading the log. The line is written before the page is made, so nobody opens the page of a file without one. Opening the same page twice within ten minutes is one line, or reloading it would bury the rest, and so is the same refusal. A look at a profile is filed under that provider's newest file. Two things are not logged: a list, such as the work queue, the monthly check or the history of a file in the log, and who someone was on another desk before they came to this one. Only compliance reads these lines, because they say something about colleagues. Compliance can download the log for an auditor, and that is a line too.

Health plans that hold health data have to review such records regularly ([45 CFR 164.308(a)(1)(ii)(D)](https://www.law.cornell.edu/cfr/text/45/164.308)). Whether credentialing data counts is [a question for the plan](../version-2/design.md#questions-for-the-plan). Reviewing it is up to people: nothing here raises an alarm yet. Sign-ins have [their own log](accounts.md#what-is-kept). Lines cannot be edited. A demo desk stops writing down looks after 3,000, and the log then says so. NCQA names false dates, and crediting a check to someone who did not do it, as violations, so the log keeps both the working date and the moment the row was written. The spreadsheet has both.

## In the browser

Pages send a content security policy, `nosniff`, a same-origin referrer policy, no framing, and no camera, microphone or location. Search engines are told to stay out. Next.js needs small inline scripts, so the policy allows those. A real version would use a one-time code for each page load.

## Not protected yet

| Gap | Why it is open | Before real data |
|---|---|---|
| Staff cannot sign in | Applicants can. The demo lets you act as anyone | [Invitations](../version-2/design.md#accounts), always with a second step |
| A password is the only step | It is the first version | A passkey or a code from an app |
| No alerts, only a mock-up of them | Nobody is on call for a demo | [Admin log and alerts](../version-2/design.md#logging-and-alerts) |
| The database owner can switch off triggers | One database login does everything | A second login for the app that cannot change tables |
| The log can be deleted with the database | One copy | Copy it to separate storage that only accepts new lines |
| Social Security numbers are not blacked out for the AI | None of the sample pages has one | Text recognition first, and a black bar before the page leaves |
| No virus scan | There is no upload | Files stay locked until scanned |
| No contracts for health data | Everything is made up | Signed agreements with hosting, database and any AI vendor, if the plan's privacy officer says they apply |
