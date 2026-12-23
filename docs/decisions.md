# Decisions

What was chosen, what was assumed, and what was left out.

## Choices

Each one had a real alternative. This is what was chosen, why, and what it costs.

### 1. Status is worked out, never stored

There is no "verified" column anywhere. Each time a page loads, `evaluate` reads the evidence and says what is true today. A check that turns 121 days old stops counting on its own, with no nightly job to forget.

**Cost:** every page load does the work again, and a queue of thousands of files would need a cache. For a small plan the files number in the hundreds.

### 2. AI reads documents and does nothing else

The model copies values and must quote the words they came from. It cannot set a status, settle a problem or suggest a decision, because the table it writes to has nowhere to put one. It never sees what a source answered, so it cannot bend a reading to agree.

**Cost:** people do more reviewing than they would with an "AI recommends approval" button. An auditor will ask who approved a provider and on what evidence, and "the model suggested it" is a poor answer.

### 3. Plain code checks the AI, and two AIs that agree are not proof

A reading counts only if its quote is in the document and the quote shows the value. It also has to be in a form the rules can use: "June 30, 2027" compared as text would never expire. Both are short pieces of ordinary code with tests ([ground.ts](../src/domain/ground.ts), [fields.ts](../src/domain/fields.ts)).

On a scan, a plain text reader stands in for the document's text. What it cannot make out goes to a second AI from another company, and then to a person, even if the two agree. We tried it: on a blurred license [both read the same wrong number](architecture/reading.md#what-two-readers-are-worth).

**Cost:** it is strict. In the recorded run it refused one correct value out of 202, and a person had to read that one. On readable scans a person looked at 13 of 21 values, and the first AI already had 12 of them right. It also cannot tell whether a name or number was taken from the wrong place on the page. The person who reviews the line is there for that.

### 4. No "review all" button

Lines are reviewed one at a time, with the evidence open. A button that signs fourteen lines at once would make the third mark meaningless.

**Cost:** a clean file takes about fourteen clicks. If that turns out to be too slow, the answer is to group lines that share a source, not to sign without looking.

### 5. The rules are data with citations

Every requirement is one entry in [policy.ts](../src/domain/policy.ts): what is needed, who confirms it, how old it may be, and which rule says so. The Rules page prints that same list.

**Cost:** changing a rule still takes a code change and a review. That is on purpose for now. An editing screen would need its own approvals and history.

### 6. The database refuses bad decisions too

The app checks every rule first and explains it in plain words. The database checks the ones that matter most again: evidence cannot be edited, nobody signs a file they worked on, and a decline needs grounds and a second reviewer.

**Cost:** some rules live in two places. Tests go around the app and talk to the database directly, so the two cannot drift apart unnoticed.

### 7. Problems can only be settled in ways the policy allows

A name match can be "same person" or "not the same person", and nothing else. A license that is not in effect cannot be explained away. A new check can clear it, or a coordinator can pass it to the committee, which can then only decline. The list is in `SETTLED_BY`.

**Cost:** someone will meet a case the list did not foresee. "Leave it for the committee" covers judgment calls. Anything beyond that needs a policy change.

### 8. A failed check is its own state

"The board did not answer" is not a pass and not a fail. The file waits, and the person can try again or phone the board and record who they spoke to. That check carries their name, and they can no longer decide the file.

### 9. Data Bank results are kept apart

Federal law limits these reports to the review they were requested for. The page shows only that a report exists, or that the name on it differs. Opening it is logged. Applicants and compliance staff cannot open it, and it never goes to the model or into the log.

**Cost:** reviewers click once more. Whether compliance should have access is a question for counsel, and the prototype takes the strict side.

### 10. One Next.js app and one Postgres

No message broker, no workflow engine, no microservices. Emails wait in [a table](architecture/notifications.md#from-a-change-to-an-inbox). Actions, rules and pages sit in one codebase that one person can read in an afternoon. Tests run the same SQL on a real Postgres inside the test process.

**Cost:** source checks run while the user waits. Real sources are slow, so a real version needs background jobs. They are part of [version 2](version-2/design.md#order-of-work).

### 11. Accounts in our own database

A [library](https://better-auth.com) inside the app hashes passwords and makes sessions. The users stay in the same Postgres as everything else, so no other company holds the list and there is no second bill.

**Cost:** the limits on guesses, the idle sign-out and the log are ours to write and to keep right. A hosted service brings its own. A plan with its own sign-in would use that for staff.

### 12. A signed application gets a desk of its own

Each account has one desk, with the plan's made-up staff and only what that person sent in. The visitor can sit on both sides of it. Everything behind it is the same code as for the sample files, so a typed application goes through the same rules, reviews and decision.

**Cost:** nobody at a plan sees all applicants at once. A real version has one desk for the plan, and staff who sign in to it.

### 13. The second reader is an open model

NVIDIA publishes Nemotron 3.5 Super VL for anyone to run, so a plan could keep it inside its own systems. It cost about three times as much for each page as Claude Haiku 5.5, so the reason is not the price. It comes from another company, so it is less likely to fail in the same places. On our pages it found a value that Haiku left out.

**Cost:** one more company sees the page. The demo reaches it through Vercel, which passes a page only to a host that agreed not to keep it. For real papers, [who may see them](version-2/costs.md#choosing-a-provider) has to be settled first.

### 14. The AI learns from notes, not from training

When a person corrects the first AI, they can write down where to look, and the AI gets [that note](architecture/learning.md) with the next page that looks the same. The search runs inside Postgres. A note can be read, approved, stopped and traced to a person. A change inside a model can do none of that.

**Cost:** a note helps the AI find something. It cannot teach it to read a blurred letter. That would take training, and thousands of corrected pages. Every correction is kept, so that stays possible.

### 15. A check by hand takes two people

When a board does not answer, somebody phones. Until version 0.12 that one person's note counted as the answer. Now a second person does the same check, and is not told what the first one wrote. If the two differ, neither counts. Once the board answers for itself, its answer takes their place.

**Cost:** two calls to the same board, and a team of one coordinator cannot finish such a file. They would need the source to come back.

A check by hand stands in for a source that says nothing. It cannot overrule one that said something, as long as that answer is not too old.

### 16. Asking for help is part of the file

Questions between colleagues end up in email, where nobody finds them later. Here a question belongs to one line, has one name and one date on it, and holds that line until it is answered. The question and the answer are signed with the decision.

**Cost:** a medical director who answers cannot decide that file, so a plan needs two of them. The form says so before the question is sent.

### 17. Nothing is made up about a real person

A number that passes the NPI check digit can belong to somebody. The real registry is asked about it, and the simulated boards and lists are not.

**Cost:** a file with a real number cannot be finished in this prototype. A made-up number shows the whole path.

### 18. One set of rules for the browser and the server

The rules for a good answer are plain functions. The browser runs them while someone types, and the server runs the same ones before it saves. The usual way is to write them twice, and then the two drift apart: the page accepts what the server refuses.

**Cost:** the browser downloads the rules, so nothing in them can be secret. Whatever only the server knows, such as an NPI number that was already used, shows up after sending.

### 19. A medical group is its people

A hospital has a license, a Medicare agreement and inspections of its own, so the plan reviews the hospital. A medical group has none of these. What members need to know is whether each of its doctors is qualified, so each doctor has a file and the group has none. The group, its owners and its other staff are checked against the exclusion lists each month.

**Cost:** a group with 40 doctors is 40 files. Plans often hand that work to the group and audit it, which is [left out](#left-out-and-why).

### 20. Nobody types a decision in twice

In many plans someone reads the decision and types it into claims and the directory. That is where a removed doctor stays in the directory, and an excluded one goes on being paid. Here [the news](architecture/feed.md) is worked out from the files and saved in the same transaction as the change. Then it is sent until there is a receipt. The other way is to send it when the button is pressed. Then a claims system that is down either holds up the decision or never hears of it.

**Cost:** after each change the app works out where everybody on the desk stands. With ten providers that takes a twentieth of a second. With thousands it would have to look only at those the change can reach.

### 21. A name on a list holds the money and not the doctor

Most matches with the exclusion list are somebody else with the same name. While nobody has compared the numbers, claims holds the bills and members still find the doctor. A suspended license is another matter: the board has said so, and it is about care. That takes the doctor out of the directory at once.

**Cost:** for some days, members can make an appointment with someone who turns out to be excluded. A plan can choose the other way in one line of [feed.ts](../src/domain/feed.ts).

### 22. Applying again is a new file

After a no, the old file could have been opened again. Then a decision would no longer be the end of a file, and what the committee saw that day would change under its signature. So there is a new file that names the old one. The papers come along, because a license does not get worse by being sent twice. Answers of sources and reviews stay behind, because they are about a day that is over.

One kind of answer comes along after all: what was wrong. Our first version left it behind too, and somebody whose license was suspended could have been approved on a new file, in a week when the board did not answer. Now the new file has a copy of it with its old day. A copy never counts as an answer. It can only raise a question.

**Cost:** the coordinator goes through every line again, also the ones where nothing has changed. And somebody who was declined for a reason that is long over has to have it settled once more.

### 23. A yes or a no is never carried over

The first form for applying again asked for one thing: what has changed. A felony written into that box raised nothing, because no rule reads a sentence. So every question is asked again, on the same form as the full review, and the rules look at the answers.

**Cost:** seven more answers for a doctor who only had to finish a course.

### 24. An owner leaves with proof

A home health agency whose owner is on the exclusion list can sell that share and come back. It could also just leave the name off the form. The app cannot tell which one it is. So a name that was once on the form stays on the next one, with a share of 0, and is looked up like all the others until a coordinator has written down what proof they saw.

**Cost:** an honest seller sends one more paper. The app does not read that paper. It relies on the person who does.

## Assumptions

| Assumption | Why it matters | Who can confirm it |
|---|---|---|
| The plan follows NCQA time limits, whether or not it is accredited | They are stricter than CMS, so they are safe either way | Compliance |
| License checks and signed applications count for 120 days | Sources disagree: 120 or 180. The prototype uses the stricter one | Compliance |
| Oklahoma's credentialing clock is a target, not a duty | Federal rules may replace it for Medicare Advantage | Counsel |
| The malpractice minimum is $1 million per claim and $3 million a year | CMS leaves the amount to the plan | Medical director, risk |
| Owners of 5% or more get checked against the exclusion list | OIG found plans paying providers whose excluded owners were missed | Compliance |
| Every facility goes to the committee | Common practice, not a rule | Medical director |
| Staff who need no review are checked against the exclusion list too | The rule is about places that employ an excluded person. It does not say how a plan finds out | Compliance |
| The contract with a medical group is looked at every three years | Our number. No rule read for this sets one | Contracting |
| The day of the decision is the first day in the network | A contract with the provider can say another one | Contracting |
| Bills are held while a license is suspended, or a name on a list is not compared | The rules say when a plan may not pay. They do not mention a hold, and the contract limits how long one can last | Claims, counsel |
| A full review opens 180 days before the last one runs out | A signature counts for 180 days. Other plans write to their providers at about the same time | Compliance |
| Only the committee ends a place for a review nobody finished | Some plans do it by themselves when the day comes. No rule read for this asks for that | Medical director, counsel |
| A signed sale is enough proof that an owner has left | No rule read for this says what counts | Compliance, counsel |
| Somebody who was declined can apply again on any day | No rule read for this sets a waiting time. Some plans have one | Medical director |
| A committee vote needs at least three members | No rule read for this sets a number | Medical director |
| Federal tort cover and tribal license exemptions need a person | The law allows them, but the facts have to be confirmed each time | Counsel |

## Left out, and why

| Left out | Why | What it would take |
|---|---|---|
| Site visits by the plan | They can stand in for a lapsed accreditation, and need their own form and visitor | One more kind of evidence on the accreditation line |
| Closing a first application nobody finishes | An applicant who never answers, or withdraws, stays in the queue. A [full review](product/reviews.md#if-they-never-finish) can be ended, because there is a place to lose | An end state that is not a decision, with its own notice |
| The start date of an insurance policy | Only the end date is read, so a policy that starts next month would pass | One more value to read, and one more comparison |
| Sign-in for staff | You can act as anyone, which shows the roles better. Real use needs it first | [Invitations and a second step](version-2/design.md#accounts), behind [session.ts](../src/server/session.ts) |
| Live source checks, apart from the NPI registry | They need contracts, accounts and real people's data | One adapter per source, or one verification vendor, behind [sources](../src/sources/index.ts) |
| Your own document in the live reader | The site is open to everyone, and a real license has a real person on it. The [seven pages](architecture/reading.md#the-pages) are read live | [Uploads](version-2/design.md#reading-real-documents), with a scan for viruses and an account behind each one |
| Sending letters | The deadlines are tracked, the letters are not sent | Templates approved by Compliance, and certified mail for some of them |
| Appeals and hearings | They start after a decision and have their own rules | A second kind of file |
| Delegated credentialing | It is an oversight job more than a file job | Audits of the delegate, in its own section |
| A real claims system | Each has its own format, and the plan's is not known here | One file, [claims.ts](../src/payer/claims.ts), and a week with whoever runs it |
| Letters to members whose doctor leaves | They start from a list of members and their visits | The claims system knows who saw whom |
| Ten-year retention | The evidence is add-only, but demo copies are deleted after 14 days | Backups, legal holds and a retention schedule |
