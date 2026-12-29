# Decisions

This page explains the choices we made for the prototype, with the reason and the downside of each. The tables at the end list what we assumed about the plan and what we left out.

## Choices

### 1. Status is calculated from the evidence

The database doesn't store that an item is verified. Each time a page loads, the app looks at the evidence and calculates the status as of that day. For example, a license check counts for 120 days, so on day 121 the app stops counting it. Nobody has to update the status, and no program has to run overnight to do it.

**Cost:** the app repeats the calculation on every page load. That is fine for hundreds of files. With thousands, the app would have to keep the results for a while instead (a cache).

### 2. AI only reads documents

The model copies values from a document, and for each value it also has to copy the line that contains the value. It can only fill in values. The app gives it no place to enter a status, resolve an issue or suggest a decision. It is never shown the results from the sources, so they can't influence how it reads a document.

**Cost:** people have to review every item themselves, because the AI doesn't recommend a decision. We accept that, because an auditor will ask who approved a provider and on what evidence, and that has to be a person.

### 3. Code and people check the AI readings

For each value, the AI has to return two things: the value in the format we ask for, and the line of the document that shows it, copied word for word. For example, if a license says "Expires June 30, 2027", the AI has to return 2027-06-30 and copy that line. We ask for this format so the app can compare the date with today's date and tell whether the license has expired. A state has to come back as a two-letter code, and the answer to a question on a form as yes or no. These instructions are in [extract.ts](../src/extraction/extract.ts).

The app accepts the value only if the copied line is in the document and shows the same value. A date, an amount, a state, or a yes or no answer also has to be in a format the app can use and have the right label, such as "Expires". Both checks are short pieces of ordinary code with tests ([ground.ts](../src/domain/ground.ts), [fields.ts](../src/domain/fields.ts)).

The AI reads scans too. But a scan is a picture, so it has no text that the app could search. That's why we use [Tesseract](https://github.com/tesseract-ocr/tesseract), a text recognition program. It finds the words on the same page, and the app checks whether the AI's value and its label are among them. If they aren't, a second AI from another company reads the value, and then a person decides, even if the two AIs agree. In our test on a blurred license, [both read the same wrong number](architecture/reading.md#test-results-for-the-two-ai-models), so a match between them doesn't count as verification.

**Cost:** the check is strict, so people also have to look at values that the AI read correctly. In our test with six readable scans, it sent 13 of 21 values to a person, and the first AI had 12 of those 13 right. In the 56 sample documents, which have 202 values, it refused one that was correct. The check also can't tell whether a name or number was taken from the wrong place on the page. The person who reviews the item has to catch that.

### 4. No "review all" button

Items are reviewed one at a time, with the evidence open. The last step of an item is called Reviewed, and it shows that a person looked at the evidence. If one button marked every item as reviewed, we could no longer be sure of that.

**Cost:** even a file without any problems takes about fourteen clicks, one for each item. If that turns out to be too slow, we would group items that share a source and still require someone to look at the evidence.

### 5. All requirements are in one list, with their sources

Every requirement is one entry in one file, [policy.ts](../src/domain/policy.ts). The entry states what is needed, which source confirms it, how old that proof may be, and which rule requires it. The Rules page shows the same list. A few rules, such as which lists stop payment, are in the code that uses them.

**Cost:** changing a rule still takes a code change and a review. If staff could change rules on a screen, the app would also have to ask for approval of each change and keep a record of it. We didn't build that.

### 6. The database also enforces the most important rules

The app checks every rule first and explains the result in plain language. The database then checks the most important ones again and refuses to save anything that breaks them, even if a bug in the app let it through. Evidence can't be edited, a person can't sign a file they worked on, and a decline needs a written reason and the confirmation of a second reviewer.

**Cost:** these rules are written twice, once in the app and once in the database, so a change to one of them has to be made in both. Before each release, tests confirm that the database really refuses. They send forbidden changes straight to a test database, without going through the app. One example is an approval signed by someone who worked on the file.

### 7. Issues can only be resolved in ways the policy allows

A name match can only be resolved as "same person" or "not the same person". If a license isn't in effect, the coordinator can't resolve the issue by writing an explanation. Either a new check shows that the license is in effect again, or the coordinator passes the issue to the committee. The committee can then only decline, unless the board reinstates the license before the decision. Engineers can find the options for each kind of issue under `SETTLED_BY` in [policy.ts](../src/domain/policy.ts).

**Cost:** at some point there will be a case that the list doesn't cover. If it is a judgment call, the coordinator can leave it to the committee. For any other case, a developer has to change the rules first.

### 8. A source that does not respond has its own status

If the medical board doesn't respond, that says nothing about the doctor. The app records that there was no response, and the item stays open. The coordinator can check again later, or phone the board and record who they spoke to. The result of the call counts once a second person has done the same check and got the same result ([choice 15](#15-a-manual-check-takes-two-people)).

**Cost:** the provider has to wait until the source responds or two people have verified the item. Two people can do this for licenses, certificates, training, drug registrations and the Medicare agreement. For anything else, such as the exclusion list, the file stays open until the source responds.

### 9. Data Bank results are kept separate

The National Practitioner Data Bank is a federal database with reports about malpractice payments and actions against providers. Under federal law, the plan can use a report only for the review it was requested for. The page shows only that a report exists, or that the name on the report isn't the name on the file. The medical directors and the committee chair can open it. A coordinator can request it and open it only if the file is assigned to them. The log shows who opened it and when. The content is never sent to the AI or written to the log.

**Cost:** reviewers need one more click to open a report. If the assigned coordinator is away, no other coordinator can request the report or review that item, because the app has no page yet to assign a file to someone else. In the prototype, compliance staff can't open any report, and the plan's lawyer would have to decide whether they should.

### 10. One app and one database

The prototype is one Next.js app with one Postgres database. All of its code is in one place, about 28,000 lines without the tests. We didn't add a separate system for queues or workflows, because the database can do what the prototype needs. For example, [emails wait in a table](architecture/notifications.md#how-emails-are-sent) until they are sent. The automatic tests use the same kind of database as the app.

**Cost:** source checks don't run in the background, so the user has to wait for the result. Real sources can be slow, so a real version needs background jobs. They are part of [version 2](version-2/design.md#order-of-work).

### 11. Accounts are stored in our own database

A [library](https://better-auth.com) inside the app keeps people signed in and stores their passwords in a form that nobody can read back. The users are in the same database as everything else, so no other company has the list and there is no second service to pay for. If a plan already has its own sign-in, its staff would use that.

**Cost:** we have to write and maintain the limits on wrong passwords, the sign-out after 30 minutes without activity, and the sign-in log. A hosted service includes them.

### 12. Each account has its own workspace

The site is public and anyone can create an account. Each account has its own workspace, so nobody can see another person's application. Everyone gets the same pages, such as the work queue, the issues, the network and monthly monitoring, but each workspace has its own data. An account's workspace contains only the applications that person signed and the plan's fictional staff. The person can send an application, switch to the plan's staff and review it.

The sample files aren't part of anyone's account. Each visitor gets a private copy of them without signing in, so a change one visitor makes isn't shown to the others. An application and the sample files go through the same rules, reviews and decision.

**Cost:** nobody can see all applicants in one place. A real version would have one workspace for the plan with all its applicants, and staff would sign in to it.

### 13. The second AI is an open model

NVIDIA publishes Nemotron 3.5 Super VL for anyone to run, so a plan could keep it inside its own systems. The first AI is Claude Haiku 5.5 from Anthropic. We wanted the second one to come from a different company, because it is then less likely to make the same mistakes. On our pages it found a value that Haiku left out.

**Cost:** each page costs about three times as much as with Haiku, and more companies receive it. The demo sends the page to Vercel, and Vercel sends it to a company that runs the model and has agreed not to keep the page. Before real documents are used, the plan has to decide [who may see them](version-2/costs.md#choosing-the-ai-model).

### 14. Corrections are given to the AI as notes, without training

When a person corrects the first AI, they can write a note about where to look. After a second person has approved [the note](architecture/learning.md), the AI gets it together with the next page that looks similar. Staff can read each note, see who wrote and approved it, and stop it. If we trained the model instead, nobody could look up what one correction had changed.

**Cost:** a note helps the AI find something, but it can't teach the AI to read a blurred letter. That would take training and thousands of corrected pages. We keep every correction, so a model could be trained with them later.

### 15. A manual check takes two people

When a board doesn't respond, a coordinator phones it. Until version 0.12, that one person's note counted as the result. Now a second person does the same check without being shown what the first one wrote. If the two results differ, neither counts. When the board responds, its result replaces the manual one.

If the source has already returned a result, a manual check can't replace it until that result expires. For a license, that is after 120 days.

**Cost:** the plan makes two calls to the same board. A team with one coordinator can't finish such a file unless the source becomes available again.

### 16. Questions to colleagues are part of the file

Questions between colleagues often end up in email, where they are hard to find later. Here a question belongs to one item and is addressed to one person, with one due date. The item stays open until the question is answered. When the medical director or the committee signs the decision, the question and the answer are part of what they sign.

**Cost:** answering a question counts as working on the file, so a medical director who answers one can no longer approve that provider. Another medical director or the committee chair then has to sign the decision. The form says this before the question is sent.

### 17. No simulated results about real people

If someone types a valid NPI number, it can belong to a real person. The app looks that number up in the real registry, but it doesn't check it against the simulated boards and lists, because the results would be made up.

**Cost:** a file with a real number can't be finished in this prototype. To see the whole process, use a fictional number.

### 18. One set of rules for the browser and the server

While someone fills in the form, the browser points out mistakes right away, such as a date that doesn't exist or an NPI number with a missing digit. The server then checks every answer again before it saves anything, because a browser can be changed to send whatever someone wants. Both run the same code. If the rules were written once for the browser and once for the server, someone could change one and forget the other, and the form would accept an answer that the server refuses.

Some checks run only on the server. For example, it looks up the NPI number in the national registry if the number can belong to a real person, and it checks whether this account has already sent an application with it. The form asks for the number at the start, and the server checks it as soon as the person presses **Continue**.

**Cost:** anyone can read the rules that the browser downloads, so they can't contain anything secret. A rule that has to stay private, or that needs the database, can only run on the server.

### 19. Doctors in a medical group are reviewed individually

A hospital has its own license, Medicare agreement and inspections, so the plan reviews the hospital. A medical group has none of these. Members need to know whether each of its doctors is qualified, so each doctor has a file and the group has none. The group, its owners and its other staff are checked against the exclusion lists each month.

**Cost:** a group with 40 doctors needs 40 files. A plan can also let a large group review its own doctors and then check how the group does it. The prototype [doesn't include that](#left-out-and-why).

### 20. Decisions update claims and the directory automatically

If the app only recorded the decision, someone would have to type it into the claims system and the directory. If they forgot or did it late, members would still find a doctor in the directory who was removed from the network, and the plan might still pay a doctor who is on the federal exclusion list.

Here nobody has to type anything. When a decision or a monthly check changes a provider's status, the app creates [the updates](architecture/feed.md) itself, saves them together with that change and sends them.

If the claims system is down at that moment, the decision is still saved. The update waits in a queue until the claims system is back, so it isn't lost. In the demo, a coordinator then presses **Send again**, or the update goes out with the next change someone saves. In real use, a job would send the waiting updates every hour. That job is already written, but it is [switched off in the demo](engineering/deploying.md#the-hourly-run).

**Cost:** after each change the app calculates the status of everyone in the workspace. With ten providers that takes a twentieth of a second. With thousands it would be too slow, so the app would have to recalculate only the providers that the change affects.

### 21. A coordinator has one day to check a name on the exclusion list

When a doctor's name is on the federal exclusion list, it can be a different person with the same name. To be sure, a coordinator has to compare the Social Security number. The app can't do this itself, because the government only offers that check [on its website](https://oig.hhs.gov/exclusions/tips.asp), for one person at a time.

The claims system holds payment from the day the match is found. What happens in the directory depends on the match:

- **Only the name is the same.** Members can still find the doctor that day and the next. If nobody has compared the number by then, the app takes the doctor out of the directory until someone has.
- **The birth date or the NPI number is the same too.** The app takes the doctor out of the directory right away.

A suspended license also takes a doctor out of the directory right away, because the medical board has already confirmed it.

**Cost:** if the coordinators are late, members can't find a doctor who did nothing wrong. If the plan wants to give coordinators more days, a developer can change that number in [policy.ts](../src/domain/policy.ts).

### 22. Applying again creates a new file

When someone who was declined applies again, the app creates a new file that refers to the old one. If it opened the old file again, the evidence in it would change after the committee had signed, and the file would no longer show what the committee saw that day. The documents are copied to the new file, so the provider doesn't have to send the same license again. Source results and reviews aren't copied, because they apply to an earlier date.

The exception is a source result that showed a problem. In our first version, the new file didn't show that a board had suspended the license. If the board then didn't respond, the provider could have been approved without anyone seeing the suspension on the new file. Now the new file has a copy of that result with its original date, so the coordinator sees that there was a problem. The source still has to be checked again before the provider can be approved.

**Cost:** the coordinator has to review every item again, even if nothing about it has changed. If the old file had a problem that is over by now, someone has to look at it and resolve it again on the new file.

### 23. The yes or no questions are asked again when someone reapplies

Our first version of this form only had a text box that asked what had changed. If a doctor wrote about a felony there, the app didn't raise an issue, because its rules can't read free text. Now the form asks every yes or no question again, as it does for recredentialing, and the rules check each answer.

**Cost:** a doctor or nurse practitioner has to answer all seven questions again, and an organization has to answer two, even if nothing has changed.

### 24. A former owner stays on the form until there is proof of the sale

A home health agency whose owner is on the exclusion list can sell that share and apply again. It could also leave the name off the form without a sale, and the app can't tell the difference. So the new form lists every earlier owner, and the agency enters a share of 0 for an owner who has sold. The app keeps checking that person against the exclusion list until a coordinator has recorded what proof of the sale they saw.

**Cost:** if the owner really did sell, the agency has to send proof of the sale. The app doesn't read that document, so a coordinator has to check it.

### 25. A second reviewer has to confirm every decline

A decline needs two people, the committee chair and a second reviewer. In our first version, the chair picked the second reviewer's name from a list, and the file was closed right away. The app didn't tell the second reviewer about it or ask them to agree.

Now the chair signs first, and the decline is only final after the second reviewer has confirmed it under their own name. The second reviewer has to be another medical director or committee chair who didn't work on the file. If the evidence changes in between, the app cancels the decline, because the second reviewer would be confirming a decision that was based on different evidence.

The second reviewer reads the reason for the decline and checks that it isn't discrimination. For example, a plan may not turn a provider down only because of the type of license they have ([42 CFR 422.205](https://www.ecfr.gov/current/title-42/section-422.205)). Federal rules don't require a second person to check this. We added that step ourselves.

**Cost:** a decline takes longer. A provider who is already in the network stays in it until the second reviewer has signed. If a board has suspended the license, the doctor doesn't stay in the directory during that time, because [the app removes them as soon as monitoring finds it](architecture/feed.md#effects-of-each-event).

## Assumptions

We read the federal rules, the Oklahoma rules and NCQA's public guides ([Rules](reference/rules.md)), and they don't answer every question. Where a row says "Our choice", we decided it ourselves. The plan should confirm every row before it uses an app like this.

| Assumption | Why we assumed it | Who can confirm it |
|---|---|---|
| The plan follows NCQA time limits, whether or not it is accredited | NCQA's limits are stricter than those of CMS, so a plan that meets them also meets the CMS limits | Compliance |
| License checks count for 120 days | NCQA's 2025 guide says 180 days, but two companies that sell credentialing software say that NCQA lowered it to 120. With 120 days, the plan meets both | Compliance |
| The signed application of a doctor or nurse practitioner counts for 120 days | Our choice. NCQA allows an accredited plan 180 days | Compliance |
| Oklahoma's time limit for credentialing is a target we set ourselves, and not a legal duty | Medicare Advantage plans follow federal rules, so Oklahoma's limit may not apply to them | Counsel |
| The malpractice minimum is $1 million per claim and $3 million a year | Our choice. CMS lets each plan set its own amount | Medical director, risk |
| Owners of 5% or more are checked against the exclusion list | In September 2026 [a federal report](reference/rules.md#exclusions-preclusion-and-opt-out) said that plans had paid providers who were missing from the CMS Preclusion List. One reason was that CMS had left out some organizations whose owners were excluded or had felony convictions | Compliance |
| Every facility goes to the committee | This is common practice and not a rule | Medical director |
| Staff of a group or facility who don't have a file of their own are also checked against the exclusion list | A plan isn't allowed to contract with a place that employs an excluded person. The rule doesn't say how to check that, so the app compares every name on the staff list with the exclusion list whenever someone runs the monthly monitoring | Compliance |
| The contract with a medical group is reviewed every three years | Our choice. Medicare also gives a plan three years to review each provider again | Contracting |
| The day of the decision is the first day in the network | A contract with the provider can set another day | Contracting |
| The plan holds payment while a license is suspended. It also holds payment after a name match on a federal list, until someone has checked whether it is the same person | Our choice. The rules say when a plan isn't allowed to pay, but they don't mention putting payment on hold. The contract with the provider limits how long a hold can last | Claims, counsel |
| If only the name matches, a coordinator has until the end of the next day to compare the Social Security number. After that, the app takes the doctor out of the directory | Our choice. It gives the coordinator time to compare the number. If the doctor is on the list after all, members could still find them for one day longer | Compliance, medical director |
| Recredentialing opens 180 days before the last review expires | This leaves time for documents, checks and a committee meeting, and [at least one other plan](product/reviews.md) also writes to its providers six months ahead. A doctor's signature only counts for 120 days, so a doctor who signs in the first two months may have to sign again before the decision | Compliance |
| Only the committee can end a provider's participation when a review wasn't finished | Our choice. Some plans end it automatically on the due date. That takes doctors away from their patients because a form is late, so we want people to decide it | Medical director, counsel |
| A signed sale agreement is enough proof that an owner has left | Our choice. The plan may want to see more than the agreement | Compliance, counsel |
| Someone who was declined can apply again on any day | Our choice. Some plans have a waiting time, and this plan could set one too | Medical director |
| A committee vote needs at least three members | Our choice, so that one or two people can't decide as a committee | Medical director |
| A person has to confirm federal tort coverage and tribal license exemptions | People who work for a tribal health program can have federal malpractice coverage, and a license from another state can be enough. Both only apply to that job, so someone has to confirm that this is the job the provider will do for the plan | Counsel |
| The plan can accept a letter instead of a facility's state license when the Indian Health Service, a tribe or tribal organization, or an urban Indian organization operates it | This is how we read 25 U.S.C. 1647a. That law is about taking part in federal health care programs. It wasn't written for Medicare Advantage plans, and some parts of it only cover care for Indians | Counsel |
| The facility's own letter is enough to show that it meets the state's standards | These facilities don't need a state license if they meet the state's standards for one. The law doesn't say how a plan should check that, so we accept a letter in which the facility confirms it | Compliance, counsel |
| If the state license of such a facility has expired, it can still use the letter | The law only mentions licenses that are suspended or were revoked. The app shows the expired license to the committee, which decides | Counsel |
| An urban Indian organization has to send its liability insurance policy | A facility run by a tribe can send a letter about its federal liability coverage instead. Since 2021, an urban Indian organization has the same coverage ([25 U.S.C. 1660i](https://www.law.cornell.edu/uscode/text/25/1660i)), but the app doesn't accept its letter yet | Counsel, risk |

## Left out, and why

| Left out | Why | What it would take |
|---|---|---|
| Site visits by the plan | A visit can replace an accreditation that has expired. The plan would need a form for it and someone to make the visit | One more kind of evidence on the accreditation item |
| Closing a first application that is never finished | The app can only end [an unfinished recredentialing](product/reviews.md#unfinished-reviews), because that removes the provider from the network, and an applicant isn't in it yet. An applicant who never answers, or withdraws, stays in the queue | A way to close a file without a decision, with its own notice |
| The start date of an insurance policy | Only the end date is read, so a policy that starts next month would pass | One more value to read, and one more comparison |
| Assigning a file to another coordinator | When a file is opened, the app picks the coordinator, and no page can change that later. A real plan needs such a page for when a coordinator is on vacation or leaves | A page where a manager picks the coordinator, and an entry in the log |
| Sign-in for staff | In the demo you can switch between staff members, so you can see what each role can do. Staff sign-in is needed before real use | [Invitations and a second step at sign-in](version-2/design.md#accounts), behind [session.ts](../src/server/session.ts) |
| Live source checks, apart from the NPI registry | They need contracts, accounts and real people's data | A connection to each source, or to one company that checks them all, behind [sources](../src/sources/index.ts) |
| Reading your own document live | The site is open to everyone, and a real license has a real person's details on it. The app does read our [seven sample pages](architecture/reading.md#the-pages) live | [Uploads](version-2/design.md#reading-real-documents), with a virus scan and an account behind each one |
| Sending letters | The deadlines are tracked, but the letters aren't sent | Templates approved by Compliance, and certified mail for some of them |
| Appeals and hearings | They start after a decision and have their own rules | A separate kind of file for an appeal |
| Delegated credentialing | Here a large group reviews its own doctors and the plan checks how the group does it, so there is little work on individual files | A separate part of the app where the plan audits the group |
| A real claims system | Each has its own format, and the plan's isn't known here | A new version of one file, [claims.ts](../src/payer/claims.ts), written together with the people who run the claims system |
| Letters to members whose doctor leaves | The plan has to know which members saw that doctor | Data from the claims system about which member saw which doctor |
| Ten-year retention | Demo copies are deleted after 14 days, and an account's data is deleted together with the account. The prototype doesn't make sure that records are kept for ten years | Backups, legal holds and a retention schedule |
