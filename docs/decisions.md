# Decisions

This page lists the design choices, the assumptions behind them, and what was left out of the prototype.

## Choices

For each choice, this page explains what we did, why, and what the downside is.

### 1. Status is calculated from the evidence

The database does not store that an item is verified. Each time a page loads, the app looks at the evidence and calculates the status as of that day (`evaluate`). For example, a license check counts for 120 days, so on day 121 the app stops counting it. No nightly job is needed for that.

**Cost:** the app repeats the calculation on every page load. A small plan has hundreds of files. With thousands, the app would have to keep the results for a while instead (a cache).

### 2. AI only reads documents

The model copies values from a document and must quote the words they came from. It cannot set a status, resolve an issue or suggest a decision, because the table it writes to has no field for any of these. It is never shown the results from the sources, so they cannot influence how it reads a document.

**Cost:** people do more reviewing than they would with an "AI recommends approval" button. We accept that, because an auditor will ask who approved a provider and on what evidence, and that has to be a person.

### 3. Code and people check the AI readings

The AI has to quote the words it took a value from. The app accepts the value only if those words are in the document and contain the value. The value must also be in a format the rules can use. For example, a date has to be written as 2027-06-30, because the app could not tell from the text "June 30, 2027" when that day has passed. Both checks are short pieces of ordinary code with tests ([ground.ts](../src/domain/ground.ts), [fields.ts](../src/domain/fields.ts)).

A scan has no text of its own, so a plain text recognition program supplies the text for this check. Values it cannot find go to a second AI from another company, and then to a person, even if the two AIs agree. In our test on a blurred license, [both read the same wrong number](architecture/reading.md#test-results-for-the-two-ai-models), so a match between them does not count as verification.

**Cost:** the check is strict. In the recorded run it refused one correct value out of 202, and a person had to read that one. On readable scans a person looked at 13 of 21 values, and the first AI already had 12 of them right. The check also cannot tell whether a name or number was taken from the wrong place on the page. The person who reviews the item has to catch that.

### 4. No "review all" button

Items are reviewed one at a time, with the evidence open. If one button signed fourteen items at once, the Reviewed step would not show that a person had looked at each of them.

**Cost:** a clean file takes about fourteen clicks. If that turns out to be too slow, we would group items that share a source and still require someone to look at the evidence.

### 5. All rules are in one list, with their sources

Every requirement is one entry in one file, [policy.ts](../src/domain/policy.ts). The entry states what is needed, who confirms it, how old it may be, and which rule requires it. The Rules page shows the same list.

**Cost:** changing a rule still takes a code change and a review. We chose this for now, because an editing screen would need its own approvals and history.

### 6. The database also enforces the most important rules

The app checks every rule first and explains the result in plain language. The database then checks the most important ones again and refuses to save anything that breaks them, even if a bug in the app let it through. Evidence cannot be edited, a person cannot sign a file they worked on, and a decline needs grounds and the confirmation of a second reviewer.

**Cost:** these rules are written twice, once in the app and once in the database, so a change to one of them has to be made in both. Before each release, tests confirm that the database really refuses. They use a separate test database, skip the app and try to save something forbidden, such as an approval signed by someone who worked on the file.

### 7. Issues can only be resolved in ways the policy allows

A name match can only be resolved as "same person" or "not the same person". If a license is not in effect, the coordinator cannot resolve the issue by writing an explanation. Either a new check shows that the license is in effect again, or the coordinator passes the issue to the committee, which can then only decline. The options for each kind of issue are listed in `SETTLED_BY`.

**Cost:** at some point there will be a case that the list does not cover. If it is a judgment call, the coordinator can leave it to the committee. Anything else needs a change to the rules.

### 8. A source that does not respond has its own status

If the medical board does not respond, the check counts as neither a pass nor a fail. The file stays open, and the coordinator can try again or phone the board and record who they spoke to. The result of that call is saved with the coordinator's name. It counts once a second person has done the same check and recorded the same result ([choice 15](#15-a-manual-check-takes-two-people)). Neither of them approves or declines the provider, because that is up to the medical director or the committee.

### 9. Data Bank results are kept separate

Under federal law, the plan can use these reports only for the review they were requested for. The page shows only that a report exists, or that the name on it differs. Only coordinators, the medical director and the committee chair can open the report, and the log shows who opened it and when. The content is never sent to the AI or written to the log.

**Cost:** reviewers need one more click to open a report. In the prototype, compliance staff cannot open one at all, and the plan's lawyer would have to decide whether they should.

### 10. One Next.js app and one Postgres

There is no message broker, workflow engine or set of microservices. Emails wait in [a table](architecture/notifications.md#how-emails-are-sent). Actions, rules and pages are in one codebase of about 14,000 lines. Tests run the same SQL on a real Postgres inside the test process.

**Cost:** source checks run while the user waits. Real sources are slow, so a real version needs background jobs. They are part of [version 2](version-2/design.md#order-of-work).

### 11. Accounts are stored in our own database

A [library](https://better-auth.com) inside the app hashes passwords and creates sessions. The users are stored in the same Postgres as everything else, so no other company holds the list and there is no second service to pay for.

**Cost:** we have to write and maintain the limits on wrong passwords, the sign-out after 30 minutes without activity, and the sign-in log. A hosted service includes them. A plan with its own sign-in would use that for staff.

### 12. Each account has its own workspace

The site is public and anyone can create an account, so one person's application must not be visible to everyone else. That is why each account has its own workspace. Everyone gets the same pages, such as the work queue, the issues, the network and monthly monitoring, but each workspace has its own data. An account's workspace contains only the application that person signed and the plan's fictional staff. The person can send an application, switch to the plan's staff and review it. Nobody else can open that workspace.

The sample files are separate from that. Each visitor gets a private copy of them and does not need an account, so a change one visitor makes is not shown to the others. An application and the sample files go through the same rules, reviews and decision.

**Cost:** nobody can see all applicants in one place. A real version would have one workspace for the plan with all its applicants, and staff would sign in to it.

### 13. The second AI is an open model

NVIDIA publishes Nemotron 3.5 Super VL for anyone to run, so a plan could keep it inside its own systems. It cost about three times as much for each page as Claude Haiku 5.5, so we did not choose it for the price. It comes from another company, so it is less likely to make the same mistakes. On our pages it found a value that Haiku left out.

**Cost:** one more company receives the page. The demo reaches the model through Vercel, which passes a page only to a host that agreed not to keep it. Before real documents are used, the plan has to decide [who may see them](version-2/costs.md#choosing-the-ai-model).

### 14. Corrections are given to the AI as notes, without training

When a person corrects the first AI, they can write a note about where to look. The AI gets [that note](architecture/learning.md) with the next page that looks the same. The search for similar pages runs inside Postgres. A note can be read, approved, stopped and traced to a person, which is not possible with a change inside a model.

**Cost:** a note helps the AI find something, but it cannot teach the AI to read a blurred letter. That would take training and thousands of corrected pages. Every correction is kept, so training stays possible.

### 15. A manual check takes two people

When a board does not respond, a coordinator phones it. Until version 0.12, that one person's note counted as the result. Now a second person does the same check without being shown what the first one wrote. If the two results differ, neither counts. When the board responds, its result replaces the manual one.

**Cost:** the plan makes two calls to the same board. A team with one coordinator cannot finish such a file unless the source becomes available again.

A manual check can replace a missing response. It cannot overrule a result the source has already returned, as long as that result is not too old.

### 16. Questions to colleagues are part of the file

Questions between colleagues often end up in email, where they are hard to find later. Here a question belongs to one item and is addressed to one person, with one due date. The item stays open until the question is answered. The question and the answer are signed with the decision.

**Cost:** answering a question counts as working on the file, so a medical director who answers one can no longer approve that provider. The plan needs a second medical director for that. The form says this before the question is sent.

### 17. No simulated results about real people

If someone types a valid NPI number, it can belong to a real person. The app looks that number up in the real registry, but it does not check it against the simulated boards and lists, because the results would be made up.

**Cost:** a file with a real number cannot be finished in this prototype. To see the whole process, use a fictional number.

### 18. One set of rules for the browser and the server

While someone fills in the form, the browser points out mistakes right away, such as a date that does not exist or an NPI number with a missing digit. The server then checks every answer again before it saves anything, because a browser can be changed to send whatever someone wants. Both run the same code. If the rules were written once for the browser and once for the server, someone could change one and forget the other, and the form would accept an answer that the server refuses.

Some checks run only on the server. For example, it looks up the NPI number in the national registry if the number can belong to a real person, and it checks whether this account has already sent an application with it. The form asks for the number at the start, and the server checks it as soon as the person presses **Continue**.

**Cost:** anyone can read the rules that the browser downloads, so they cannot contain anything secret. A rule that has to stay private, or that needs the database, can only run on the server.

### 19. Doctors in a medical group are reviewed individually

A hospital has its own license, Medicare agreement and inspections, so the plan reviews the hospital. A medical group has none of these. Members need to know whether each of its doctors is qualified, so each doctor has a file and the group has none. The group, its owners and its other staff are checked against the exclusion lists each month.

**Cost:** a group with 40 doctors needs 40 files. Plans often let the group do that work itself and audit it. The prototype [does not include that](#left-out-and-why).

### 20. Decisions update claims and the directory automatically

In many plans, someone reads the decision and types it into the claims system and the directory manually. If they forget or do it late, members still find a doctor in the directory who was removed from the network, and the plan may still pay a doctor who is on the federal exclusion list.

Here nobody has to type anything. When a decision or a monthly check changes a provider's status, the app creates [the updates](architecture/feed.md) itself, saves them together with that change and sends them.

If the claims system is down at that moment, the decision is still saved. The update waits in a queue until the claims system is back, so it is not lost. In the demo, a coordinator then presses **Send again**, or the update goes out with the next change someone saves. In real use, a job would send the waiting updates every hour. That job is already written, but it is [switched off in the demo](engineering/deploying.md#the-hourly-run).

**Cost:** after each change the app calculates the status of everyone in the workspace. With ten providers that takes a twentieth of a second, but with thousands it would have to look only at those the change can affect.

### 21. A coordinator has one day to check a name on the exclusion list

When a doctor's name is on the federal exclusion list, it is usually a different person with the same name. To be sure, a coordinator has to compare the Social Security number. The app cannot do this itself, because the government only offers that check [on its website](https://oig.hhs.gov/exclusions/tips.asp), for one person at a time.

The claims system holds payment from the day the match is found. What happens in the directory depends on the match:

- **Only the name is the same.** Members can still find the doctor that day and the next. If nobody has compared the number by then, the app takes the doctor out of the directory until someone has.
- **The birth date or the NPI number is the same too.** The app takes the doctor out of the directory right away.

A suspended license also takes a doctor out of the directory right away, because the medical board has already confirmed it.

**Cost:** if the coordinators are late, members cannot find a doctor who did nothing wrong. A plan can allow more days in one line of [policy.ts](../src/domain/policy.ts).

### 22. Applying again creates a new file

When someone who was declined applies again, the app creates a new file that refers to the old one. If it opened the old file again, the evidence in it would change after the committee had signed, and the file would no longer show what the committee saw that day. The documents are copied to the new file, because a license is still valid evidence when it is submitted again. Source results and reviews are not copied, because they apply to an earlier date.

The exception is a source result that showed a problem. Our first version did not copy these either, so someone with a suspended license could have been approved on a new file in a week when the board did not respond. Now the new file has a copy of the result with its original date. A copy can raise an issue, but it never counts as a current result.

**Cost:** the coordinator has to review every item again, even if nothing about it has changed. If a source showed a problem that ended long ago, someone has to resolve that issue again too.

### 23. Anyone who applies again answers every yes or no question again

Our first version of this form only had a text box that asked what had changed. If a doctor wrote about a felony there, the app did not raise an issue, because its rules cannot read free text. Now the form asks every yes or no question again, as it does for recredentialing, and the rules check each answer.

**Cost:** a doctor who was declined for one thing, such as unfinished training, still has to answer all seven yes or no questions when they apply again.

### 24. A former owner stays on the form until there is proof of the sale

A home health agency whose owner is on the exclusion list can sell that share and apply again. It could also leave the name off the form without a sale, and the app cannot tell the difference. So the app puts every earlier owner on the next form, with a share of 0. It checks that person like all the other owners until a coordinator has recorded what proof of the sale they saw.

**Cost:** if the owner really did sell, the agency has to send proof of the sale. The app does not read that document, so a coordinator has to check it.

### 25. A second reviewer has to confirm every decline

A decline needs two people, the committee chair and a second reviewer. In our first version, the chair picked the second reviewer's name from a list, and the file was closed right away. The second reviewer did not have to open the file or confirm anything, so their name could be on a decision they knew nothing about.

Now the chair signs first, and the decline is only final after the second reviewer has confirmed it under their own name. If the evidence changes in between, the app cancels the decline, because the two people would have signed on different evidence.

The second reviewer checks the decline for discrimination. For example, a plan may not turn a provider down only because of the type of license they have ([42 CFR 422.205](https://www.ecfr.gov/current/title-42/section-422.205)). Federal rules do not require a second person to check this. We added that step ourselves.

**Cost:** a decline takes longer, and the provider stays in the network until the second person has signed. If a board has suspended the license, the doctor does not stay in the directory during that time, because [the app removes them as soon as monitoring finds it](architecture/feed.md#effects-of-each-event).

## Assumptions

| Assumption | Why it matters | Who can confirm it |
|---|---|---|
| The plan follows NCQA time limits, whether or not it is accredited | They are stricter than CMS, so they are safe either way | Compliance |
| License checks count for 120 days | Sources disagree on 120 or 180. The prototype uses the stricter one | Compliance |
| The signed application of a doctor or nurse practitioner counts for 120 days | NCQA allows an accredited plan 180. We chose a stricter limit | Compliance |
| Oklahoma's time limit for credentialing is a target we set ourselves, and not a legal duty | Federal rules may replace it for Medicare Advantage | Counsel |
| The malpractice minimum is $1 million per claim and $3 million a year | CMS leaves the amount to the plan | Medical director, risk |
| Owners of 5% or more are checked against the exclusion list | OIG found plans paying providers whose excluded owners were missed | Compliance |
| Every facility goes to the committee | This is common practice and not a rule | Medical director |
| Staff who need no review are checked against the exclusion list too | A plan may not contract with a place that employs an excluded person, but the rule does not say how the plan has to find out | Compliance |
| The contract with a medical group is reviewed every three years | We chose this number, because we found no rule that sets one | Contracting |
| The day of the decision is the first day in the network | A contract with the provider can set another day | Contracting |
| Bills are held while a license is suspended, or while nobody has checked whether a name on the exclusion list or a similar list is the same person | The rules state when a plan may not pay. They do not mention a hold, and the contract limits how long one can last | Claims, counsel |
| A coordinator has one day to compare a name on the exclusion list before the doctor leaves the directory | We chose this number, because we found no rule that sets one | Compliance, medical director |
| Recredentialing opens 180 days before the last review expires | A signature counts for 120 days for a doctor or nurse practitioner and 180 for an organization, so a form that is signed on the first day may have to be signed again. Other plans write to their providers at about the same time | Compliance |
| Only the committee can end a provider's participation when a review was not finished | Some plans end it automatically on the due date, but we found no rule that requires it | Medical director, counsel |
| A signed sale is enough proof that an owner has left | We found no rule that says what counts as proof | Compliance, counsel |
| Someone who was declined can apply again on any day | Some plans have a waiting time, but we found no rule that sets one | Medical director |
| A committee vote needs at least three members | We chose this number, because we found no rule that sets one | Medical director |
| A person has to confirm federal tort coverage and tribal license exemptions | The law allows them, but the facts have to be confirmed each time | Counsel |
| The plan can accept a letter instead of a facility's state license when the Indian Health Service, a tribe or tribal organization, or an urban Indian organization operates it | 25 U.S.C. 1647a is about taking part in federal health care programs. We found no rule that says how a Medicare Advantage plan has to apply it, and parts of the law speak only of care for Indians | Counsel |
| The facility's own letter is enough to show that it meets the state's standards | The law requires that it meets them, and does not say how a plan finds out | Compliance, counsel |
| A facility with an expired state license can still use that letter | The law names suspended and revoked licenses only. The committee sees the expired license | Counsel |
| An urban Indian organization sends a liability policy | Its federal coverage comes from another law, which the prototype does not check | Counsel, risk |

## Left out, and why

| Left out | Why | What it would take |
|---|---|---|
| Site visits by the plan | They can replace a lapsed accreditation, and need their own form and visitor | One more kind of evidence on the accreditation item |
| Closing a first application that is never finished | An applicant who never answers, or withdraws, stays in the queue. [Recredentialing](product/reviews.md#unfinished-reviews) can be ended, because the provider is already in the network and can be removed | A way to close a file without a decision, with its own notice |
| The start date of an insurance policy | Only the end date is read, so a policy that starts next month would pass | One more value to read, and one more comparison |
| Sign-in for staff | In the demo you can act as anyone, which shows the roles better. Staff sign-in is needed before real use | [Invitations and a second step](version-2/design.md#accounts), behind [session.ts](../src/server/session.ts) |
| Live source checks, apart from the NPI registry | They need contracts, accounts and real people's data | One adapter per source, or one verification vendor, behind [sources](../src/sources/index.ts) |
| Reading your own document live | The site is open to everyone, and a real license has a real person's details on it. The [seven pages](architecture/reading.md#the-pages) are read live | [Uploads](version-2/design.md#reading-real-documents), with a virus scan and an account behind each one |
| Sending letters | The deadlines are tracked, but the letters are not sent | Templates approved by Compliance, and certified mail for some of them |
| Appeals and hearings | They start after a decision and have their own rules | A separate kind of file for an appeal |
| Delegated credentialing | It is mainly oversight work, with little work on individual files | Audits of the delegate, in its own section |
| A real claims system | Each has its own format, and the plan's is not known here | A new version of one file, [claims.ts](../src/payer/claims.ts), written together with the people who run the claims system |
| Letters to members whose doctor leaves | The plan has to know which members saw that doctor | Data from the claims system about which member saw which doctor |
| Ten-year retention | Evidence can only be added, but demo copies are deleted after 14 days | Backups, legal holds and a retention schedule |
