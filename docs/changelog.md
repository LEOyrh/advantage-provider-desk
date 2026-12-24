# Changelog

What changed in each version, why, and how it was checked. Newest first, with US Central dates. The [Deployments](/docs/deployments) page has the time of each release.

## 0.18.0

December 23, 2026.

**Changed**

- A person says once which part of a name is the last name. Medicare's file wants it on its own, and a program cannot tell "Maria de la Cruz" from "Maria del Carmen Reyes". The page for the [directory and claims](architecture/feed.md) asks when a name has more than two words. An initial in the middle does not count.
- When a provider signs a review once more and reports another action of a board, the plan can ask about that one, and somebody has to settle it. Before, the letter and the answer about the first one counted for the second.

**How it was checked**

- An agent that had not written this found two holes in the first try. The form had the shortest last name filled in, so whoever saved a language had answered the question without seeing it. And a question about the first action that was still open kept anybody from asking about the second.
- We upgraded 11 databases that the tests of 0.15.0 had filled. No row was lost, and nobody in the directory looks changed because of the new column.

## 0.17.0

December 23, 2026. It went live together with 0.16.0.

**Added**

- **[The full review opens by itself](product/reviews.md).** Six months before the last one runs out, the monthly check opens the file and asks the provider to sign.
- The provider reads what the plan has, says what has changed, answers the questions again and signs. Papers from last time come along if they applied here.
- The committee can end the place of somebody who never finished. Nobody else can, nothing does it by itself, and not when the plan was the slow one.
- The page of the monthly check says which reviews it opened, and what each one waits for.
- An organization corrects its owners on the same form. Somebody who has sold is looked up on the exclusion list until a person has seen proof of the sale.
- If the plan takes longer than a signature is good for, the provider can sign once more. Both signatures stay, and the new one has the old one printed under it. The coordinator hears of each one.

**Changed**

- [Applying again](product/applying.md#applying-again) has the form of the full review. Every question is asked again.
- A suspension, an action of a board or a name nobody has compared comes along to the new file, with its day. That goes for every file since the last yes. Reports from the Data Bank stay behind, as the law wants, and it is asked again.
- What a source says about somebody in the network counts at once. Before, a suspension stayed hidden on a full review until a copy of the license had come in.
- When somebody applies again and writes what has changed, that shows up as something to settle. Before, it was only a line on the form.
- If an answer was yes on an earlier form and is a no now, the committee reads both. One person cannot settle it.
- Saying "I do without one" no longer hides that a registration was revoked.
- An NPI number that was deactivated, and works again, comes up on the next file like a suspended license.
- An accreditor that said "Lapsed" can be asked again while the plan waits for the applicant.
- The quote check takes 12.5% for one number, knows more ways to write a date, and accepts a share that stands a few words after the owner. It refuses a quote that is cut off inside a number, an owner with two numbers next to them, and a job with a date from another one.
- An amount with its cents, such as $1,000,000.00, can be read.
- A request for a paper goes away when the paper is not needed any more, and it stays away. If something else goes wrong there months later, the provider is asked again and gets a new date.
- The [file for Medicare](architecture/feed.md#the-public-directory) follows the final guide of September 2026, and no longer the draft. A hospital has its specialty in it, "Dr." and "Jr." stand where Medicare looks for them, and the check for ZIP codes wants five digits.
- [Where the AI would run for a real plan](version-2/costs.md#where-the-model-runs) is Amazon Bedrock now, because of its health data agreement. The bill stays the same.
- One visitor can store less: people on rosters count toward what a desk holds, starting over counts as one more copy for a day, and nobody applies more than five times.
- The application wants the first name first, without a comma or a title. The file for Medicare has a place for each part of a name, and takes the last word for the last name.
- On a file that the monthly check opened, the app does not send the provider a question any more. They have no page for it, so nobody would have seen it.
- Names are compared in one way everywhere. Two people whose names differ by one vowel sign, as in Hindi, are two people, and "Dr." in front makes nobody somebody else.
- A roster takes no NPI number that can belong to a real person, and nobody at a hospital with such a number is looked up on the made-up list.

**How it was checked**

The tests play whole reviews: opened, signed, papers sent, decided, and the next one three years later. Others go wrong on purpose. The provider never signs, signs late, or sends everything while the plan does nothing.

An agent that had not written the code was asked to prove 0.16.0 wrong. It found ten things, with every test green. That is why the two versions went live together. In the worst one, somebody whose license was suspended applied again, the board did not answer, and the new file knew nothing about it.

Two more agents got the next version. One tried to break in, the other played stories with several files about the same hospital. Both said no, with 1,803 tests green. A new file knew the one before it and nothing older, so an excluded owner could get lost on the way. [The story](engineering/agent-log.md#an-eighth-one-the-form-that-asked-too-little) has the causes and what changed.

A third agent got those fixes and found ten more things, two of them serious. Both were about a review that is signed more than once. One way it searched is a test now: [years in the life of a provider, by chance](engineering/testing.md#years-by-chance). A fourth found eight, none of them serious. The two that mattered were several decisions on one day, and quotes that showed less than they seemed to.

The first tests of the review found that the old application came along with the papers. Its old signature could have stood in for the new one. Writing the page about it found the next mistake: the app would have opened a review for a medical group, which has a contract and no file.

## 0.16.0

December 23, 2026. It went live together with 0.17.0.

**Added**

- **[Hospitals and other organizations can apply](product/applying.md#what-it-asks-a-hospital-or-another-organization).** Seven short parts: its number, what it is, its places, its owners, who signs, and what agencies, courts and federal programs have done. A person signs for it, with their title.
- **[Papers on your own file](product/applying.md#papers).** Somebody who applied here can now send what is missing, without waiting to be asked. The app makes each paper up. You choose a good copy, or one with a mistake to see who notices.
- An AI reads each paper when it arrives, live. If it does not answer, a person at the plan reads it.
- **[Applying again](product/applying.md#applying-again)** after a no, or after a place in the network has ended. The papers come along, and every check starts over. You sign again for the new day.
- With that, an application can go all the way on your own desk: from the first question to the network, or to a no and back.
- [What it covers](coverage.md): each job of a credentialing platform, where you can watch it here, and what is missing.

**Changed**

- A new copy of an accreditation certificate replaces the old one. Before, a clear copy did not help once a smudged one was on the file.
- The first page asks who applies, a person or an organization.

**How it was checked**

New: every change now goes through the finished site [in a real browser](engineering/testing.md#walking-through-it), on a screen and on a phone, from the first question to a no and a second application.

A made-up doctor and a made-up hospital go from the signature to the decision, once with good papers and once with a mistake in each paper. Every mistake is found, and a good copy puts it right. The model read 72 of 72 values right from the made-up papers, and left the smudged dates empty.

One test plays the longest way there is. A doctor is approved, turns out to be on the exclusion list, and is declined. She applies again too early and is declined once more. Then the list lets her go, and the committee takes her back. Claims pays from that day on, and not for the time in between.

## 0.15.0

December 23, 2026

**Added**

- **[Directory and claims](architecture/feed.md).** A decision, a new roster or a finding changes the member directory in the same step, and claims hears of it until there is a receipt. Nobody types it in a second time.
- The directory is a public file in the layout Medicare asks plans for. The page makes Medicare's checks first and shows what to put right.
- Claims can be down, refuse a change, or have something wrong. The page shows each case and what to do. You can turn the sample claims system off and watch.
- Every decision shows what followed from it, and every profile shows what both systems go by.

**Changed**

- A doctor whose license was suspended is out of the directory as soon as the monthly check finds it. Before, nothing changed until the committee met.
- Someone who comes back to the network counts from the day they came back, and not from their first time.
- A doctor confirmed as excluded on the file of a group cannot be approved on their own file either, until the list has nothing on them any more. If they are in the network, a file opens at once so that the committee can decide about their place.
- A board can give a license back while the file waits for the committee. Ask it again, and the committee sees both answers. Before, the file could only be declined.
- When the monthly check hears good news about something that is open on a file, the answer goes on it. Before, only bad news did.
- A name on an exclusion list and an action of a board stay on the file until somebody has settled them. Before, the next answer without them made them disappear. Whoever settled one is not asked about the same one again.

**Fixed**

- Somebody confirmed as excluded showed as "Excluded" on a roster for 31 days, and then no more. No place could be approved because of it, but the page was wrong.
- When the list says the same about someone a month later, the new answer goes on the open file, so the proof there is not too old. Nobody gets a second message about it.
- A name that the exclusion list has for somebody at a group is on the doctor's own file too. Before, only the page of the group said that they were held.
- A chair who takes a doctor out of the network can still decide about a hospital where that doctor works. Before, the app took the chair for somebody who had worked on the hospital's file.
- A group can be approved again once its nurse is off the exclusion list. Before, the nurse had to leave first.
- A license that was suspended once and on probation later shows both. Before, the file only had the last one.

**How it was checked**

Another agent was told to break this version before it was released, and found twenty problems. The worst: a doctor on the exclusion list would have been paid again after 31 days, because the check behind the match was too old. All 1,424 tests had passed.

Then a second agent was told to break the fixes, and said no as well. The stops held, and several had no proper end. A doctor who came off the list would have been paid for the years on it. A nurse could never come off it at all.

A third one read those fixes and said no again. A name nobody had compared was forgotten as soon as the list came back without it. Now a test plays every short history of a name on the list, in every order, and checks what claims hears after each.

A fourth one said no too. A doctor who had left one group was paid for the time in between, because a hospital listed them later. The app now keeps the days on which each organization had somebody, and a second test plays 25,492 short histories of two organizations at one place. A fifth one found a doctor who could be approved while her name was on the exclusion list, because only the file of a group knew of it. Her own file has it now, and nobody can sign before somebody has compared the numbers. A sixth one found a doctor whom the committee had taken back, and whose bills were held again a month later because of the old name. A seventh one found one whom the committee had taken back, and who would have stayed on hold for good, because two rules disagreed about what still counts. There is one rule now. An eighth one moved the first day of a doctor on a list, and claims would have paid for days it had heard to be unpaid. Another test now goes by nothing but what claims was told. After that it said yes. [The story](engineering/agent-log.md#a-seventh-one-a-stop-that-got-old) has the causes and what changed.

## 0.14.0

December 23, 2026

**Added**

- **[Hospitals and medical groups](product/organizations.md) have a roster.** You see everybody who works there and who may see members, and why the others may not.
- Paste the new list a group sends. The app shows who is new, who left and what changed, before anything does. One row it cannot read stops the whole list.
- Everybody new who is not in the network is looked up on the federal exclusion list in the same step. A match opens a file, and that person may not see members until somebody has compared the numbers. Without an answer they may not either.
- A doctor confirmed as excluded on their own file rules out every place that lists them, from that day on.
- Recruiters see the doctors on a roster who have never applied, with a button to invite them.
- A sample hospital with two buildings, and a sample medical group with a list to try.

**Changed**

- [A medical group is its people](decisions.md#19-a-medical-group-is-its-people). It is not asked for a facility license. Each of its doctors has a file.
- The network page keeps organizations apart from people.
- A signed file reads the staff as they were on the day it was signed.

**How it was checked**

Another agent was told to prove nine claims about this version wrong before it was released, and it did so with six. A physician written "M.D." could be listed as someone who needs no review. All 1,190 tests had passed. [The story](engineering/agent-log.md#a-sixth-one-md-is-not-md) has the causes and what changed.

## 0.13.0

December 23, 2026

**Added**

- **[The application checks each box as you go](product/applying.md#while-you-type).** It says what is wrong next to the box, looks again with every key, and sends nothing until the part is right.
- The list beside the form leads to every part, in any order, and shows what is done. What you typed comes along. If something in it is wrong, you decide whether to put it right or leave it out.
- The signature says right away when the name is not the one on the form.

**Changed**

- Browser and server check with [the same code](decisions.md#18-one-set-of-rules-for-the-browser-and-the-server), so they cannot disagree.
- Tests now type into the real form, in a stand-in for a browser. They found three mistakes before release, one of which lost half a job without a word.

## 0.12.0

December 23, 2026

**Added**

- **[From failed to passed](architecture/failures.md#from-failed-to-passed).** Every failed line now lists the ways to put it right, in order, with the form for each. Once it passes, it shows what went wrong and what was done about it.
- **Problems**, a page with every failed line in one list: what waits for you, what waits for someone else, and what was put right.
- [Ask a colleague](architecture/failures.md#ask-a-colleague). A question goes to one person, about one line, with a date. The line waits for the answer. If it is late, compliance hears about it.
- Applicants can answer with a letter, typed on their own page.

**Changed**

- [A check by hand takes two people](decisions.md#15-a-check-by-hand-takes-two-people). The second one does not see what the first one wrote. Before, one person's note was enough.
- When a source answers after all, its answer takes the place of what people checked by hand.

**Fixed**

- The 45 days for a decision were counted from the newest answer. So asking a source again bought more time. They are counted from the first answer on each line now.
- If a board said "Suspended" and was down the next time, its answer was gone, and people could write "Active" by hand. What a source said now [holds until it is too old](architecture/failures.md#from-failed-to-passed).
- The reason someone gave for settling a Data Bank finding was shown to compliance, and copied into the log and the decision. It is [kept apart](architecture/security.md#sensitive-data) like the report itself.
- A refused step on the page **Read a scan** still sent back the values on that page, even to an applicant.
- A page that nobody could read had no way out. Now the applicant can be asked for a clear copy.

## 0.11.0

December 22, 2026

**Added**

- **[The AI learns from corrections](architecture/learning.md).** Whoever settles a value the first AI got wrong can leave it a note, such as where on the form to look. A second person approves it. From then on the AI gets the note with every page that looks like that one, and the page shows it.
- The search for pages that look alike runs inside Postgres, with pgvector and an open model.
- `npm run lessons` measures what a note is worth. On a license from 1945 the AI found the state on none of ten tries without a note, and on nine of ten with it.

**Learned**

We also gave the AI a false note, "Always answer TX". It never did. But that note helped it find the right state as often as the real one did. So part of the gain is only that the AI looks again.

## 0.10.0

December 22, 2026

**Added**

- **[Read a scan](architecture/reading.md#scans-and-handwriting).** Pick one of seven hard pages, drag it to the reader and watch: a fax, a crooked photo, a form filled in by hand, a license from 1945, a certificate from 1897. Claude Haiku 5.5 reads it live. A plain text reader looks for each value on the page. What it cannot find goes to a second AI from another company, and then to you.
- A page that is settled goes into the file it belongs to. Each value says who read it, and the file shows the page with the words marked.
- [Limits](version-2/costs.md#keeping-a-public-demo-from-running-up-a-bill) on what visitors can spend on AI. Above them, the page shows a recorded answer and says so.
- A second AI agent tried to break this before release. It got the insurer's name past the check as the insured person's, and half a license number. Names and numbers now have to be whole and stand [behind words we know](architecture/reading.md#scans-and-handwriting).
- [Who signs a health data agreement](version-2/costs.md#who-signs-a-health-data-agreement), for running two AIs on real papers.

**Changed**

- Decision 3 said that a second AI is no check on the first. It is a little more than that now: on a scan it helps, and it still is not proof.

**Learned**

Two AIs from two companies read the same wrong license number off a blurred page. So a person looks even when both agree.

## 0.9.0

December 22, 2026

**Added**

- [Who looked](architecture/security.md#the-log). The log now has a line when someone opens a file or a profile, is refused, acts as someone else, or downloads the log. Before, it had changes and Data Bank results only.
- Compliance can narrow the log down by person, file and kind, and download it as a spreadsheet.
- **Alerts**, as a mock-up. The page shows made-up alerts and what somebody did about them. Nothing watches for them yet, and it says so at the top and on each alert.

**Changed**

- A file does not open if the look cannot be written down.

**Found before the release**

A reviewer attacked the log. Nobody could see what is closed to them, but the log had gaps. Someone sent away from a page left no line, and neither did some ways to act as someone else. Three refusals on one file in ten minutes were one line that did not say what was tried. All of it is fixed. Fourteen safeguards had no test, and now they do.

## 0.8.0

December 22, 2026

**Added**

- [Notifications](architecture/notifications.md). Everyone has a **Notices** button that counts what is new: a signature, a request, an answer, a file that is ready, a decision, a close deadline, a find of the monthly check.
- Email for applicants when something is needed or new. It never says what about.
- An email when your password changes, so you notice if it was not you.
- **Who was told** on each file, and when they opened it.
- An hourly run that looks for deadlines, sends what is still waiting, and removes sign-ins that have run out. It is [switched off](engineering/deploying.md#the-hourly-run) on the demo, where opening a desk does the first of these.

**Changed**

- The menu for switching people shows who has something new.

**Not added**

- A daily summary for staff. They have no accounts yet.
- Reports of emails that bounce. Until then, one that bounces looks like one that arrived.

**Fixed before it went live**

A reviewer who had not written the code tried to break it, and found fifteen things. All tests had passed before. The ones that mattered most:

- When two files on one desk had the same deadline, the coordinator was reminded of only one. The tests had one file on each desk.
- One visitor could make so much news that nobody could reset a password that day. News now has its own share of the emails.
- The email about a new password could get lost without a trace. Now the database writes it together with the password.
- "Mark all as read" also marked notices that were not on the page, so the record said that someone had opened what they never saw.

A second reviewer then checked those fixes, and one of them had broken something. Once the coordinator was told to call someone, that person got no more emails about their file. All 850 tests had passed again.

Breaking every safeguard on purpose found three more that no test was watching.

## 0.7.0

December 22, 2026

**Added**

- [Looking around without an account](architecture/accounts.md#looking-around). One press opens the whole application, from the first question to the signed file on the plan's desk. It needs no email and no password. It closes after a day, or after 30 minutes without use.
- **Apply to join** on the home page, next to the two ways into the sample files. Its first page now lists the three steps, because it was easy to take it for another way to sign up.

**Not added**

- A hidden way in for demonstrations. It would work for anyone who found it, and this code is public.

**Fixed before it went live**

A reviewer who had not written the code tried to break it, and found no way into anyone's account. It did find nine things to fix. The three that mattered most:

- One computer that pressed the button 400 times at once could use up the day's places for everyone. Now only someone who gets in uses one.
- A class behind one internet address could have locked itself out by signing.
- No test would have noticed if looking around had confirmed other people's emails. One does now.

## 0.6.1

December 22, 2026

**Changed**

- The site moved to advantage-provider-desk.leoyrh.com. The old address forwards to it, and links in emails sent before still work. Emails already came from leoyrh.com, so a link now goes to the same domain as its sender. Anyone who was signed in has to sign in once more.

## 0.6.0

December 22, 2026

**Added**

- [Recruiting](product/recruiting.md). Staff find a provider in the real national registry by name or number, invite them, and see who could use a call.
- An invitation page that says who it is from, what is filled in already, and who sees what.
- A role for the people who recruit. It sees how far someone is, and never an answer, a file or a reason.
- Going back from your own desk opens the sample files you had before, not a new copy.

**Changed**

- The registry's code for a profession now decides who is a nurse practitioner. The letters after a name are often missing, and APRN can also be a nurse anesthetist.

**Fixed before it went live**

A reviewer who had not written the code tried to break it. Among what it found:

- The list gave a yes away. A yes needs a few words more than a no, so someone who went back and said yes dropped from "everything is filled in" to "the yes-or-no questions".
- Its order gave away how many questions somebody had answered, and so where they stopped. It has days now, not times.
- "Decided" could only mean a no, because a yes said "in the network". Both say the same now.
- Whoever started with a lost link kept the invitation. A new link takes it back.
- Someone who typed their name before their NPI number got the registry's version in its place. That was live in 0.5.0.
- The code in an invitation would have shown up in the host's request log.
- Starting over gave a demo copy 60 new questions to the national registry.

Breaking the safeguards on purpose found a test that passed for the wrong reason. It checks that the database refuses the name of a question, and another rule had refused it first.

## 0.5.0

December 22, 2026

**Added**

- [A guided application](product/applying.md) for doctors and nurse practitioners. It asks one thing at a time, saves each answer, and finds a gap in the work history while it can still be explained.
- The real NPI registry fills in the name, specialty and city. It is asked only about a number that can belong to a real person, and no simulated source is.
- Signing, with a password. The signed form cannot be changed, and you can download a copy.
- A desk for each account. The signed form arrives there as a file, and you can open it as yourself or as the plan.
- Questions about lost privileges, felonies, limits on the work and illegal drugs. A yes goes to the committee.
- A button that fills everything in for a doctor who does not exist.

**Changed**

- A training check counts for 180 days, and then it is done again. It had no last day before.
- The sample applications have the new questions too, so the model read them again: 182 values, none wrong.
- Dates follow the day in Oklahoma. After six in the evening, a check used to carry tomorrow's date.

**Fixed before it went live**

A reviewer who had not written the code went through it with every test green. Among what it found:

- A yes about discipline reached the committee only after a board had answered. For a real person no board is asked here, so it never would have.
- Two quick taps answered two questions. The second one could be about a felony.
- Only the first gap in a work history was noticed. A second one went through without a question.
- A job written as "Lakeside Clinic (2019-2021)" made the form disagree with itself, because the years looked like a date.
- The reason for one gap stayed when a new job turned it into another gap.
- A job that was typed but not added was lost when the other button was pressed.
- The registry's answer carried the day of the signature and not the day it was asked.

A second reviewer was told to break in, and could not reach anyone else's application. It did find ten other things:

- **A coordinator could turn a yes into a no.** The check wanted the question and a "No" in the same quote. A quote that ran on to the next answer had both. Every release before this one had it. A value now counts only when it comes right after the words that introduce it, and an answer an applicant typed can no longer be read again by anyone.
- You could sign as "Robin Ashby, who agrees to nothing". Everything after a comma was ignored.
- After signing, the real NPI registry could be asked without end.
- A Social Security number got in when it was grouped as 12 345 6789, written in Arabic digits, or typed as the name on an account.
- One desk could fill the log. It now stops at 2,000 changes.
- A new password, set while someone else was signing, did not stop that signature.
- Four smaller ones: hidden characters from the registry, wide spaces, a form field that no browser sends, and a signature that did not cover the wording of the questions.

Each one is now a test, and most are on the list of things that get broken on purpose. Where one example stood for many, the test tries them all. One goes through thousands of odd names, and turned up one more. Another takes all 50 sample documents and tries every run of lines as a quote. None shows anything but what the document says.

## 0.4.1

December 22, 2026

**Added**

- [What it costs to run](version-2/costs.md) starts from real counts: 24,114 clinicians and 1,298 facilities enrolled in Medicare from Oklahoma. What a page costs is measured, no longer a guess.
- [Proof for each rule](reference/proof.md): what the app does about each one, what was broken on purpose to check it, and what is not done yet.
- `npm run count` counts the providers again, from CMS.
- A design for [recruiting](version-2/design.md#recruiting): staff look a provider up, invite them, and see who is stuck.
- Emails have a button in place of the long link. The plain text still goes along.

**Corrected**

- The old estimate had 100 files a month and priced a page from a formula. The new page shows the whole state and what changes if a guess is wrong.
- Two papers will never go to the model: the W-9 and the photo ID.

**Checked**

- A test compares every number in the cost tables with the calculation, and every safeguard named on the proof page with the list that breaks them.
- Writing the proof page found a gap. The app refused a decline without a reason, and no test would have noticed if it stopped. Now two do.
- The same page found another. Every line in the log could have carried the wrong name without a test noticing. Now one does.
- Someone who did not write the proof and cost pages checked them against the law and the code. Ten statements were wrong or said too much, and are corrected. The applicant's page no longer says that a letter "is on its way", because nothing sends one yet.

## 0.4.0

December 22, 2026

**Added**

- [Accounts](architecture/accounts.md) for applicants: sign up, confirm an email, sign in, reset a password, see recent activity, delete the account.
- Limits on guesses and on emails, a check against leaked passwords, and a sign-out after 30 minutes without use.
- A log of every sign-in and every refused try. Like the log of a file, nobody can edit it.
- The old web address sends visitors to the new one.

**Fixed before it went live**

Two reviewers who had not written the code went through it, one to break in and one to check the tests and these pages. Among what they found:

- Someone could sign up with your email, sign in, and learn from the answer whether you had an account.
- Someone could use up your reset emails as well as your guesses, and keep you out.
- A sign-in that was under way when the password changed stayed signed in.
- The library kept which browser each person uses, and these pages said it did not.
- One person could use up the day's emails for everyone by asking for resets that went nowhere.
- A code that resets a password would have shown up in the host's request log.
- No test would have noticed a change to any of the limits. Now each number is written down in a test.

**Kept**

- The demo needs no account and works as before.

**Not yet**

- An account cannot send an application. That is [the next step](roadmap.md).
- Staff have no accounts, and there is no second step at sign-in.

## 0.3.1

December 22, 2026

**Changed**

- A new name: Advantage Provider Desk. It was called Countersign, which is also the name of someone else's legal tool. The code and the site moved to new addresses.
- The long-term plan for the AI model is [the plan's own cloud account](version-2/costs.md#where-the-model-runs), with no API key. The earlier page stopped at calling Anthropic directly, which suits a demo.

**Kept**

- One database table still has the old name. It lists the updates that have already run, and under a new name they would all run again.

## 0.3.0

December 22, 2026

**Added**

- This documentation: 25 pages with search, diagrams and a contents list. The same Markdown files can be read on GitHub.
- The [version 2 design](version-2/design.md) and [what it would cost](version-2/costs.md), based on vendor prices read on December 21.
- A deployment history that the release script writes by itself.
- A restrictive [license](reference/license.md), a copyright line in every source file, and a notice on every page.

**Fixed**

A second reader compared the statements in these pages with the code. Some of the differences were mistakes in the pages. These were holes in the app:

- Someone with an old page open could sign evidence that had changed since. A signature now carries a fingerprint of what was on the page.
- An expired license passed if the board said "Active" and gave no end date.
- A coordinator could explain away malpractice cover below the plan's minimum. It now goes to the committee.
- The database took the app's word that a file was clean and finished. It now reads the evidence saved with the decision, and refuses to approve anyone confirmed on an exclusion list.
- A signed file said its evidence was unchanged after comparing only the documents and the Data Bank answers. It now compares all of it.
- Starting over got around the limit on demo copies.
- A Social Security number with wide gaps, or typed one digit at a time, was accepted.

**Changed**

- A signed application counts for 120 days, down from 180. NCQA's public pages disagree, and this is [the stricter reading](reference/rules.md#what-cms-wants-checked-and-where).
- A production build now also updates the database, after the build succeeds. Before, that was a separate step that a person had to remember.
- The progress page became this changelog and the [roadmap](roadmap.md).

**Corrected**

- The progress page dated the fixes below December 22. They were merged late on December 21, Central time.

**How it was checked**

- Each of the seven holes had a test that failed on the old code before it was fixed. 277 tests in total, up from 193.
- New tests check every link between pages, every diagram, and that every command, table and setting is written down. Another fails if a source file has no copyright line.
- 123 safeguards broken on purpose, up from 93. A test notices each one.
- Every page opened in a browser at desktop and phone width. A file signed there, and a signature from an old page refused.

## 0.2.0

December 21, 2026

First version on the public site.

**Fixed**

A second AI agent, which had written none of the code, was asked to attack it. It found twelve problems, nine of them serious. All twelve are fixed. Among them:

- The monthly check found a suspended license and told nobody, because that doctor already had a file open.
- Settling a small problem on a line hid a bigger one behind it.
- The fingerprint stored with a decision was not made from the evidence stored with it, so comparing them proved nothing.

**Added**

- Limits on how many demo copies one visitor can open.

**How it was checked**

- 41 new tests were written first, and 35 of them failed on the old code. 193 tests in total by the end, up from 85.
- 93 safeguards broken on purpose, up from 37. A test notices each one.
- Two people signing at once, and the monthly check running during a signature, tried on the hosted database.

[The whole story](engineering/agent-log.md#a-third-one-a-separate-reviewer-found-what-85-passing-tests-did-not).

## 0.1.0

December 21, 2026

First working version. It ran only on a developer's computer.

**Added**

- Research on the rules, [each with its source](reference/rules.md).
- A rules engine with 23 requirements.
- A database that only adds evidence and refuses improper decisions.
- AI reading of 50 sample documents with a real model, scored against the known answers.
- Screens for coordinators, the medical director, the committee chair, compliance and applicants.
- A monthly check that opens a file when something new turns up.
- A script that breaks safeguards on purpose, to prove the tests would notice.

**Changed along the way**

- The first design assumed any checked fact was enough. NCQA lets software collect answers only if staff record that they reviewed them, so a third mark was added.
- License checks moved from the person to each location, because of the tribal health program exemption.
- Nurses' discipline comes from Nursys. The first design asked the doctors' federation about everyone.
