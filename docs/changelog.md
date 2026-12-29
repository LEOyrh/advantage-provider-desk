# Changelog

This page lists what changed in each version, why, and how it was checked. The newest version is first, and dates are in US Central time. The [Deployments](https://advantage-provider-desk.leoyrh.com/docs/deployments) page has the time of each release.

## 0.22.4

December 28, 2026.

**Changed**

- [Use of AI](product/ai.md#how-a-reading-is-checked) now says what a coordinator does when a value fails a check, and which two boxes they fill in.
- [Credentialing workflow](product/workflow.md#individuals-and-facilities) now explains why the app checks a license for each place where someone works. It also says which list the owners and staff of a facility or medical group are checked against.
- [Handling failures](architecture/failures.md#resolving-a-failed-item) now explains with an example how long the last result of a source counts if the source doesn't respond.
- Only the docs changed.

**How it was checked**

- We compared the new text with the form in the app and with the rules in the code.

## 0.22.3

December 28, 2026.

**Changed**

- The docs now say exactly what the AI has to return for each value: the value in the format we ask for, such as 2027-06-30 for a date, and the line of the document that shows it. [Use of AI](product/ai.md#how-a-reading-is-checked) has examples from the sample documents. The docs also explain why a scan needs Tesseract although the AI can read it. The instructions to the AI and the checks haven't changed.

**How it was checked**

- We compared the new text with the instructions and the checks in the code. The examples are saved answers of the AI for the sample documents.

## 0.22.2

December 28, 2026.

**Fixed**

- After a coordinator signed an item, the page could show a different item. This happened when the file was opened from the work queue, or after switching to another person. For example, when Nora Pell marked a license as reviewed, the page moved to the signed application, which said "Reviewed by Ike Sandoval". Only the display was wrong, and her review was saved for the license. The page now stays on the item that was just signed.

**How it was checked**

- We repeated the clicks that showed the problem in a browser, on the old version and on the new one. Those clicks are now part of the [browser tests](engineering/testing.md#browser-tests).
- Three new safeguards are turned off one at a time to see if a test notices.
- An agent that hadn't written the fix reviewed it. It found that the fix didn't work when a file was opened in a new tab, so we corrected that before the release.

## 0.22.1

December 28, 2026.

Two agents that hadn't worked on the project before reviewed the rules and the docs. This version corrects what they found.

**Changed**

- The site now opens from the whole United States. Before, it only opened from Texas and Oklahoma.

**Fixed**

- [PRC claims](architecture/prc.md) could say "Continue" for a doctor whom the plan had removed because of a suspended license. A federal program can't pay a doctor with a suspended license for the care of an Indian patient ([25 U.S.C. 1647a(b)(2)](https://www.law.cornell.edu/uscode/text/25/1647a)). The page now says "Continue" only if the provider was in the network on the day of the care. If the provider had left the network by then, or joined it later, the page asks the PRC program to look up the license first.
- The docs said that urban Indian organizations have less federal liability coverage than tribes. They've had the same coverage since 2021 ([25 U.S.C. 1660i](https://www.law.cornell.edu/uscode/text/25/1660i)). The app still asks them for their insurance policy, and [Proof](reference/proof.md#not-done-yet) now lists that as not done.
- The docs said that payment always has to stop at once for a provider on the Preclusion List. If the provider has a contract and isn't excluded, the plan first has to notify the members who got care from them, and it can't refuse payment until 60 days after that notice ([42 CFR 422.222(a)(1)(ii)](https://www.ecfr.gov/current/title-42/section-422.222)). The app doesn't do that yet, and the docs now say so.
- Smaller corrections in the docs and on the home page, such as the number of lines of code and how long the tests take.

**How it was checked**

- We read the three laws again at their source before changing anything.
- In a new test, the plan declines a doctor with a suspended license, and the test checks what the PRC program sees. Two new safeguards are turned off to see if a test notices.

## 0.22.0

December 28, 2026.

**Changed**

- The whole site has a new look. The bar at the top is dark blue, and links and buttons are teal. Headings have a new font. All other text keeps the old one, because it makes a zero easy to tell from the letter O in a license number.
- On the home page, a line now connects a sample license with what the AI read, what the medical board confirmed and what Nora Pell reviewed. On the Overview page, a line connects the four stages that a provider goes through.
- The lines of the flow charts in the docs are drawn when you scroll to them. If you point at a box, you can see which other boxes it's connected to.
- On a computer, the bar at the top stays in view while you scroll. After you've scrolled down, a button at the bottom right takes you back to the top.
- In the work queue, each file now has a row of small boxes, like on the Overview page. Each box is one item, so you can see which files have an open issue without opening them.
- If your device is set to reduce motion, the site leaves out the animations.
- If you open an address that doesn't exist, you now get a page in the same design with a button to the home page.

**How it was checked**

- A new test measures the contrast of every text color on the light and dark backgrounds. Each one has a contrast of at least 4.5 to 1, which is what the accessibility standard WCAG 2.2 (level AA) asks for.
- We looked at the main pages in a browser, on a large screen, a tablet and a phone.
- An agent that hadn't made the change reviewed it. It found that unread notices in the top bar couldn't be read, because the letters were white on pale green. We fixed that before the release.
- Eight new safeguards are turned off one at a time to see if a test notices.

## 0.21.0

December 28, 2026.

**Added**

- [PRC claims](architecture/prc.md), a page about the claims systems of tribal health programs. These programs use Purchased/Referred Care (PRC) to pay for care at outside clinics and hospitals, and they pay after the health plan. Four sample claims show what a PRC program would see about each provider. For example, one shows that the plan hasn't finished checking James Calloway against the exclusion list. To open the page, choose **Directory and claims** and then **Open PRC claims**.
- A coordinator can download a file for a PRC program with the health plan's status and the result from the exclusion list for each provider and location. Each download is logged. Nothing is sent to a real program.
- The Rules page has the federal rules about who pays before PRC, and about exclusions. The glossary explains "PRC" and "EOB".

**Changed**

- In the log, the filter "Downloaded the log" is now called "Downloaded a spreadsheet", because it also includes the file for PRC.

**How it was checked**

- New tests compare what a PRC program would see on the days before, during and after an exclusion. They also change James Calloway's and Lena Hartwell's status and check that their claims change too.
- A separate review of the code found nine cases in which the PRC program would have seen a wrong or incomplete answer. For example, a provider's bills were on hold, but the page only said that the last check was too old. We fixed all nine, and each one has a test. Another test goes through 1,536 combinations of days and statuses, and checks that the answer is only "Continue" if there is no reason to wait, check or stop.
- Eighteen new safeguards are turned off one at a time to see if a test notices.

## 0.20.10

December 27, 2026.

**Changed**

- A coordinator can only request and open a Data Bank result if the file is assigned to them. Before, every coordinator could do that on every file. The Data Bank's guidebook allows a plan to share a result with people who are part of the same review. The medical directors and the committee chair can still open every result, because they approve or decline providers. In the demo, Ike Sandoval can't open the result in Renata Kessler-Boyd's file, because her file is assigned to Nora Pell.
- A coordinator who can't open the result can't review that item, resolve an issue on it or ask a colleague about it either.
- The explanation of "Data Bank" now says who can open its results.
- We rewrote the page about [working with an AI agent](engineering/agent-log.md). It's much shorter, and you can follow it without a technical background.
- The Rules page now says that NCQA wants plans to check the lists and boards again at least once a month. NCQA had changed this to every 30 days in July 2025 and took that back in September. The app still checks every 30 days, which NCQA accepts.

**How it was checked**

- An agent that hadn't written the change tried to get around it. In our first version, any coordinator could request a new check and then open the result, so we changed that before the release.
- New tests try to request, open, review and resolve a Data Bank result on a file that is assigned to someone else. Ten new safeguards are turned off one at a time to see if a test notices.

## 0.20.9

December 27, 2026.

**Changed**

- For every value, the AI copies the line of the document that contains the value. That isn't new, but the docs called this line "the quote", which wasn't clear. They now call it "the copied line". The [Use of AI](product/ai.md) page shows with a sample license how the app uses this line to check an expiry date.
- In the [System overview](architecture/overview.md), the "Quote check" is now called "Value check".
- The [System overview](architecture/overview.md) says that the app and the database run in Northern Virginia. Before, it gave only Vercel's name for that region, which is Washington, D.C. The page also says who gets real emails from the demo.
- When you point at "NPI registry", the title of the explanation is now "NPI registry" too. Before, the title was "NPPES", which is the system that the registry gets its data from. The explanation now gives the full name of that system too.
- "APRN" has its own explanation. Before, it was explained as a nurse practitioner, which is only one of the four kinds of APRN in Oklahoma.

**How it was checked**

- A new test runs the examples on the Use of AI page through the app's own checks and compares the results with what the page says.

## 0.20.8

December 27, 2026.

**Changed**

- On the **Read a scan** page, text recognition runs live now. [Tesseract](https://github.com/tesseract-ocr/tesseract) reads the page on our server at the same time as the first AI. Before, it had read the seven sample pages once, and the app looked up the saved words. The page shows whether Tesseract ran live and how long it took.
- If Tesseract fails, takes too long or is busy, the app uses the saved words, and the page and the log say so.
- The words that Tesseract finds are saved with each reading, so it stays clear what a value was checked against.
- The [Use of AI](product/ai.md) page explains the three checks on each value with a sample license. It also names the text recognition program, the companies that run Nemotron, and the two sample documents that contain a note to the AI.

**How it was checked**

- We ran Tesseract on all seven pages on a PC and on the hosting service. Both times it found the same words in the same places as the saved ones, so the results on the page stay the same.
- A new test reads the seven pages with Tesseract and compares the results. Other tests cover what happens when Tesseract fails, doesn't answer or finds different words.

## 0.20.7

December 27, 2026.

**Changed**

- When a name matches someone on a federal exclusion list, a coordinator now has until the end of the next day to compare the Social Security number. The provider stays in the member directory until then, and payments are on hold. After that, the app takes the provider out of the directory until someone has compared the number. If the birth date or the NPI number matches too, the provider leaves the directory right away. Before, there was no time limit, so members could have kept booking appointments with an excluded doctor. In the demo, this affects James Calloway, a cardiologist who has the same name as an excluded person. He isn't in the directory until someone compares his number.
- The app says "approve or decline the provider" where it used to say "decide the file".
- We rewrote the [Decisions](decisions.md) page and the pages on [coverage](coverage.md), the [workflow](product/workflow.md), the [use of AI](product/ai.md), [building or buying](product/build-or-buy.md), the [system](architecture/overview.md), [failures](architecture/failures.md) and [security](architecture/security.md). They now say who does what in shorter and simpler sentences. For our own choices, the Decisions page gives the reason.
- We corrected small mistakes on other pages. For example, the page about the [directory](architecture/feed.md) now says when a provider who was removed after a name match is listed again.
- The [rules](reference/rules.md) page has a second source for the 120-day limit on license checks. It also has the new rules for the directory from 2028, NCQA's draft standards for AI, and two kinds of clinic that Medicare's manual lists and the app has no separate type for yet.
- The [README](https://github.com/LEOyrh/advantage-provider-desk#readme) lists the files to read first and says what's in each folder.
- The code is easier to read, and this didn't change how the app works. We split the largest files into smaller ones by topic: the credentialing rules, the code for the changes a person can make, and the largest pages. Rules that were in the code of a page or of the database are now with the other rules. Many functions have plainer names, and the comments are rewritten.

**Fixed**

- When someone turned the simulated claims system back on, waiting updates were sometimes sent right away, and **Send again** was gone. Updates now wait until someone presses **Send again** or saves a change.
- On the **Read a scan** page, **Review again** did nothing, so nobody could correct an answer they had given about a value. It opens the form again now.
- When someone deleted their account and the log entry couldn't be saved, the account was gone but the log didn't show it. The app now deletes the account and saves the log entry together, or does neither.

**How it was checked**

- All 2,312 tests passed. To see whether splitting the code changed anything on the screen, we also compared 788 views of the app's pages from before and after the split. Two were different, and both show the form that **Review again** opens now.

## 0.20.6

December 26, 2026.

**Changed**

- The first diagram on the [Credentialing workflow](product/workflow.md) page had the second review of a decline at the top, and "Application received" came third. It now starts with "Application received".
- The diagram of [how updates are sent](architecture/feed.md#how-updates-are-sent) to the claims system also starts with its first step now. It used to say that a coordinator corrects the cause in two cases, when the claims system refuses an update and when it does not respond. There is only something to correct after a refusal, so a missing response now has its own box.

**How it was checked**

- A new test looks at every flowchart in the docs and fails if another box is drawn before the first step.

## 0.20.5

December 26, 2026.

**Fixed**

- In some diagrams in the docs, a line had a loose end next to a box or made a tiny turn for no reason, and two arrows ran along the top of the box they pointed to. We corrected those lines. A line now only makes a tiny turn if it would otherwise run into something else.
- In the diagram on the page about how the AI learns, a line ran behind two boxes. The diagram no longer has that line, and the box for the first AI now says that it gets the page and the notes.
- One box in the diagram on the page about hospitals and medical groups only said "Y". It now says "A coordinator approves".

**Changed**

- The [Coverage](coverage.md) page listed "a connection to a real claims system" as missing, and it was not clear whether we planned to build a claims system. The page now says that the app would connect to the one the plan already uses.
- The same page said that the app "opens a new file" when a license is suspended after approval, which could also mean a new application. It now says that monthly monitoring opens a new review, and that the review appears in the work queue.

**How it was checked**

- We compared all 24 diagrams before and after the change. New tests now look for these problems in every diagram.

## 0.20.4

December 26, 2026.

**Changed**

- The docs now explain how the app reaches each AI model. Claude is called through Anthropic's API. Nemotron is called through Vercel's AI Gateway, which sends the page to Baseten or to Together AI. Before, the docs only named Baseten.
- When a person has to review a license on **Read a scan**, the app now asks about the license number first, unless that number is already confirmed. The state board finds a license by its number, so a mistake there matters most. On a page without a license number, the app still starts with the first value that needs a review.
- The app and the docs said that the second AI works "without seeing the first result". They now say that it is not told what the first AI answered, because that could influence its own answer. When two people verify an item manually, the app now says that the second person does it without knowing what the first one found.
- The demo no longer starts with an update that the claims system rejected. One clinic had no street address, to show how the app handles that. The page only said that the update had not been received yet, so it looked like an error. The clinic now has an address.
- When the claims system rejects an update, the **Directory and claims** page now says which provider it is about, why it was rejected and where to correct it. It only shows **Send again** if sending again can help.

**How it was checked**

- On December 26, 2026, we read Vercel's list of the companies that run Nemotron, and the pages where Vercel and Anthropic say what they keep.

## 0.20.3

December 26, 2026.

**Fixed**

- As soon as a page opened, it asked the server about the pages it links to. On the four pages we measured, that was 31 to 37 extra requests. After a lot of testing from one internet address, Vercel took those requests for an attack and showed that address a security check. Pages in the app no longer do this, and opening the next page takes as long as before. The docs still load their pages early, because they are finished pages that the server only has to send.
- If the connection to the database broke while nobody was using the app, the next click could wait for many minutes. When nobody has used the app for more than 20 seconds, the next click now opens a new connection. If the database stops answering while someone is using the app, it gives up after about 15 seconds and opens new connections for the next click.

**Added**

- A page that appears when something goes wrong. It asks people who were saving something to check whether it was saved, and has a button that loads the page again.

**How it was checked**

- We counted the requests in a real browser before and after the change, and measured how long 30 clicks took with each version on our own computer.
- New tests run a Postgres database behind a network port on the same computer and make it stop answering, once during a pause and once between two requests that follow each other. With the old code, both tests waited until they were stopped.
- The browser test now also fails if one of the staff pages loads other pages that nobody opened.

## 0.20.2

December 26, 2026.

**Fixed**

- While the tour was open, nothing happened when you rested the pointer on a word with a dotted underline. The explanations now appear during the tour as well, including on the greyed-out part of the page. Escape closes the explanation first, and pressing it again closes the tour.
- When a question was missing from a form, the app only said that the form could not be read and asked a person to read it. It now shows the missing question and says to ask the applicant for a complete form.
- When a person was still on an exclusion list but their entry had changed since the last check, the app said that they were not in the new result. It now says that the new result has a different entry for the same name.

**Changed**

- The two new messages change the wording of an issue, and that wording is part of the evidence a committee chair signs. If a file has one of these issues and its decline is waiting for the second reviewer when this version goes live, the app cancels the decline and the chair has to sign it again.
- The date at the top of the page now says that it is the date of the demo, which has its own calendar. Rest the pointer on it for an explanation.
- On the Network page, a "Reset the map" button on the map shows all counties and specialties again. Before, this was a link in the text next to the map.
- Entries that the app adds to the log by itself now say "System" instead of "The system".
- We rewrote more than 180 sentences in the docs that were hard to understand for people who read them for the first time.
- Three stops of the tour are clearer too. The one about the work queue now also says that the Oklahoma law behind the deadlines may not apply to Medicare Advantage. The other two are about difficult documents and about issues.
- The summary of the running costs now explains why the AI costs about half as much after the first year.
- The page about reading documents said that the two AI models were tested with 26 values. It was 25, and the page now says so.
- The page about the workflow now says that a facility always needs the committee, even when monitoring only opened its file because a source did not respond.

**How it was checked**

- Three AI agents read the main pages of the docs like first-time visitors and listed 167 sentences they could not understand. After we rewrote them, each agent read pages it had not seen before and found others that were still unclear. We repeated this several times and corrected what they found.
- Another agent compared almost all of the new sentences with the code, in three rounds. It found twelve that were wrong, and we corrected them.
- New tests cover the message about a missing question and the one about a changed entry. We also broke the code on purpose to make sure that the tests notice.
- The browser test of the tour now rests the pointer on an explanation at every stop that has one, on a computer screen and on a phone screen. We also ran it with the old code to make sure that it finds the problem.

## 0.20.1

December 25, 2026.

**Changed**

- We rewrote most of the home page so that people who are new to credentialing can follow it. It now explains what credentialing is, what is happening in each sample file, and why the people who worked on a file can't approve it.
- We shortened the section of the home page about what is real and what is simulated, because the docs already have the details about the database and the AI model.
- The line at the bottom of the demo and the docs now says that the source checks are simulated, except when you search the national registry of providers. Before, it said that only this registry is real, but the rules and the AI readings are real too.
- The site now only opens from Texas and Oklahoma. A rule in Vercel's firewall blocks visitors from every other state and country.
- The security page has a table of what is not protected yet. We renamed its last column from "Before real data" to "How to close it", and we rewrote the rows that were hard to understand.
- The page about AI explains more simply what happens when someone hides instructions for the AI in a document.

**How it was checked**

- We asked AI agents to read the home page like a first-time visitor and explain every sentence in their own words. The first one couldn't tell what 15 of the 29 sentences meant. We rewrote those and tested five more versions of the page. In the last test, every sentence was clear.
- We compared the new descriptions of the eight sample files with the files in the running app, and they match.
- We tested the firewall from a computer in Texas. When we allowed only Oklahoma on a test address, that computer was blocked there. With the final rule, the site opened.

## 0.20.0

December 24, 2026.

**Added**

- **[A second signature for every decline](product/workflow.md#when-the-committee-declines).** When the committee chair declines a provider, the second reviewer now gets a notice and has to confirm the decline under their own name before it is final. They can also send it back with a reason, and the chair can withdraw it. In both cases, only the committee can then decide the file. Before, the chair only chose the reviewer's name from a list, and nobody asked that person.
- **[Facilities operated by the Indian Health Service, a tribe or an urban Indian organization](reference/rules.md#tribal-health-programs).** Federal law can treat such a facility as licensed when it meets the state's standards, even if it has no state license. The application now asks every organization who operates it, and the plan can accept a letter from these facilities instead of the license. That letter has to say clearly that the facility meets the standards. The Indian Health Service, tribes and tribal organizations can also send a letter about federal tort coverage instead of a liability policy. A coordinator reviews each letter and the committee decides. If the state has suspended or revoked the license, the facility cannot be approved until the state shows it as active again.

**Changed**

- If the evidence changes while a decline waits for the second reviewer, the app cancels the decline and the file needs a new decision. The chair and the second reviewer both get a notice.
- Declines that were signed in an earlier version stay as they were. Their page now says that the second reviewer's own signature was not required at the time.
- The form for a manual check no longer has a status selected in advance. Before, "Active" was selected, so somebody who forgot that box could record it by accident.
- Laws about Indian health programs were marked as rules for Medicare Advantage plans, but counsel has to confirm how they apply to such a plan. They now have their own label on the Rules page.
- If a new form removed an item from a file while a colleague still had a question about it, nobody could close that question or decide the file. The file now shows such questions, and they can be answered or withdrawn.
- On a phone, part of the menu for switching between people was cut off. It now fits on the screen.
- The guided tour now also points at the decision after somebody has signed it. Before, it pointed only at the form, which is gone by then.
- We corrected how the app and the docs describe the age limit for the signed application of a doctor or nurse practitioner. We chose 120 days, although NCQA allows an accredited plan 180. Before, the app said that NCQA's pages give both numbers, but it left out that the 120 days are for companies that verify credentials.
- We corrected what the docs say about a nurse or an assistant who is on an exclusion list. They said that the claims system stops paying this person, but it has no entry for them, because it only gets providers whom the plan has reviewed. If it lists one of them anyway, the comparison on the Directory and claims page shows it.
- The page on building or buying now says that the prototype does not check SAM.gov yet.

**How it was checked**

- New tests cover what can happen to a decline before it is final, what happens when two people act at the same moment, and a database that already has declines from an earlier version.
- Other new tests cover which facilities can send a letter, what the letter has to say, and what happens when the state has suspended or revoked the license, or has no record of it.
- An AI agent that had not written the part about these facilities reviewed it and found a serious mistake. After a license was revoked, a facility with a letter could still be approved once the state listed that license as expired. We fixed that before the release and added tests for it.
- Another reviewer, also an AI agent that had not written the code, tried to get around the second signature. It found that a medical director could approve a provider alone after the second reviewer had sent the decline back, although the committee had voted against that provider. It also found the open questions described above and three smaller mistakes. We fixed all of them before the release.
- A third agent reviewed the version with those fixes. It found that one wrong entry in a manual check could keep a facility with a letter from being approved, or put its payments on hold, even after the entry was corrected. We fixed that too, and a new test tries every possible order of up to three answers about the license of such a facility.
- The AI model that the app uses read 13 sample letters three times each, and every value was correct.
- In a browser, we tried a decline that was confirmed, one that was sent back and one that was withdrawn. We also took a tribal hospital from the first question of the application to its approval.

## 0.19.1

December 24, 2026.

**Changed**

- The tour, the app and the docs now say correctly what happens when the claims system does not respond. In the demo, an update waits until someone saves a change or presses Send again. The tour said that the app keeps sending it.
- Two sample doctors now have approvals that expire in June 2027. Before, they expired in February and March, so the November run should already have opened their recredentialing.
- The monitoring page says who starts the monthly run. It read as if the app did it alone.
- The home page and the rules page say more exactly which results are simulated. The national provider registry is simulated only for the sample providers. If an applicant enters a number that can belong to a real person, the app asks the real registry.
- The docs no longer say that one person can read the code in an afternoon, because we never measured that. They give its size instead, which is about 14,000 lines for the rules, commands and pages.
- Files waiting for a decision have the same name on the overview and in the work queue. They were called Ready for a decision on one page and Waiting for a decision on the other.
- The network page says that a person has the same name as someone on the exclusion list, and that a person is excluded only after a coordinator has confirmed it. It used to say in both cases that the name is on the list.
- The rules page says that the medical director can also choose the shorter recredentialing period of 12 months. It used to name only the committee.
- The first page of the application says that the prototype uses sample documents and does not accept real ones. Before, applicants only read this later, when they were asked for documents.
- We rewrote the introduction and the coverage page of the docs. The coverage page said that the directory and the claims system are updated after a decision, but a new roster or a suspended license can change them too. It also said that providers can join faster, which we have not measured. The page now says when the second AI model reads a scan, and the introduction says that the health plan is fictional.
- When a file has a report from the National Practitioner Data Bank, the issue is now called Data Bank report. The old name, Report in the Data Bank, could be read as an instruction.
- We corrected a repeated phrase on the rules page and made many other sentences in the app and the docs clearer.

**How it was checked**

- Agents that had not written the text read the main pages of the app and three pages of the docs. They scored each version and listed sentences that were unclear or contradicted another one, and we compared these points with the code before we changed anything.
- Another agent reviewed the finished change. It found that the new sentence on the network page was wrong for someone whose exclusion is confirmed, and that two pages of the docs still had the old description of the claims updates. We corrected these, and a third page with the same description.
- A new test looks for recredentialing in the sample network that an earlier run should have opened.

## 0.19.0

December 24, 2026.

**Added**

- **[A guided tour](product/roles.md#the-guided-tour).** It shows the whole process in 16 stops, as seven people in different roles. You can skip it, close it and continue later.
- **An overview page.** The demo now opens there. It shows every provider from invitation to monthly monitoring, what is left to do, and which person does it.
- **Explanations on every page.** Rest the pointer on a menu item, a column heading, a mark or a trade term, and a short explanation appears. The same terms are in the new [glossary](reference/glossary.md).
- **A map of the network.** The network page shows how many approved providers work in each of Oklahoma's 77 counties. Select a county or a specialty to see who they are. The county borders come from the Census Bureau.
- **A larger sample network.** The demo now opens with 56 approved providers in 23 counties. Before, it had seven. The new providers are fictional and the towns are real. The map shows 55, because it counts the doctors of a medical group and not the group itself.

**Changed**

- We rewrote the text of the app and of these docs in plain language. Some words changed with it. A line of a file is now an item, "Checked" is now "Verified", a problem is now an issue, and the full review is now recredentialing.
- The text of the signed statements changed, so they have new version numbers. Statements that were signed before keep their own text.
- The descriptions of many issues have new words. Issues that were already resolved stay resolved, and questions to applicants stay open, because the app also keeps the wording they were saved under.
- The work queue of the committee chair now lists a recredentialing that was not completed in time, because the chair can end it.

**How it was checked**

- Two agents that had not written the new text compared it with the old one. They reported 104 points, and we corrected them. Among them were five sentences with a missing space or a repeated word, a sign-up page that called hashed passwords encrypted, and a tour page that named a button the home page does not have. After that, we read every sentence of the app and the docs once more and changed more than 200 passages that were clipped or hard to follow.
- Another agent then tried the new version on a workspace from version 0.18.0 and found that the new wording had closed a question an applicant still had to answer. We fixed that for every issue a person can resolve. Then we ran all tests with the rules of both versions side by side, and every saved resolution and question was still found.
- New tests open every stop of the tour as the person it belongs to and look for the part of the page it points at. Another test goes through the staff pages and fails if an abbreviation has no explanation.
- We looked up the names of all sample clinics and providers in the national provider registry for Oklahoma. Eight of the new names were the same as a real one or close to it, so we changed them.

## 0.18.0

December 23, 2026.

**Changed**

- A person states once which part of a name is the last name. Medicare's file needs it separately, and a program cannot tell "Maria de la Cruz" from "Maria del Carmen Reyes". The page for the [directory and claims](architecture/feed.md) asks when a name has more than two words. A middle initial does not count as a word.
- When a provider signs a review again and reports another board action, the plan can ask about that one, and someone has to resolve it. Before, the letter and the answer about the first action counted for the second.

**How it was checked**

- An agent that had not written this found two faults in the first version. The form had the shortest last name filled in, so anyone who saved a language had answered the question without seeing it. Also, while a question about the first action was open, it was not possible to ask about the second.
- We upgraded 11 databases that the tests of 0.15.0 had filled. No row was lost, and no one in the directory shows as changed because of the new column.

## 0.17.0

December 23, 2026. It went live together with 0.16.0.

**Added**

- **[Monthly monitoring opens recredentialing](product/reviews.md).** Six months before the last review expires, monthly monitoring opens the file and asks the provider to sign.
- The provider reads the information the plan has, reports what has changed, answers the questions again and signs. Documents from the last review are copied if the provider applied here.
- The committee can end the participation of a provider who never finished. No other role can do this, it does not happen automatically, and it is not possible when the plan caused the delay.
- The monthly monitoring page shows which reviews it opened, and what each one is waiting for.
- An organization corrects its owners on the same form. An owner who has sold is checked against the exclusion list until a person has seen proof of the sale.
- If the plan takes longer than a signature is valid for, the provider can sign again. Both signatures are kept, and the new one has the old one printed under it. The coordinator is notified of each one.

**Changed**

- [Applying again](product/applying.md#applying-again) uses the recredentialing form. Every question is asked again.
- A suspension, a board action or a name that has not been compared is copied to the new file with its date. This applies to every file since the last approval. Reports from the Data Bank are not copied, as the law requires, and the Data Bank is checked again.
- A source result about someone in the network counts at once. Before, a suspension stayed hidden during recredentialing until a copy of the license had been received.
- When someone applies again and writes what has changed, the app raises it as an issue to resolve. Before, it was only a line on the form.
- If an answer was yes on an earlier form and is no now, the committee reads both, and one person cannot resolve it.
- Stating "I do without one" no longer hides that a registration was revoked.
- An NPI number that was deactivated and works again is raised on the next file, like a suspended license.
- An accreditor that returned "Lapsed" can be checked again while the plan waits for the applicant.
- The quote check reads 12.5% as one number, recognizes more ways to write a date, and accepts a share that comes a few words after the owner. It refuses a quote that is cut off inside a number, an owner with two numbers next to them, and a job with a date from another job.
- An amount with its cents, such as $1,000,000.00, can be read.
- A request for a document is removed when the document is no longer needed, and it stays removed. If another problem comes up there months later, the provider is asked again and gets a new date.
- The [file for Medicare](architecture/feed.md#the-public-directory) follows the final guide of September 2026 instead of the draft. It includes a hospital's specialty, puts "Dr." and "Jr." where Medicare expects them, and checks that ZIP codes have five digits.
- [Where the AI would run for a real plan](version-2/costs.md#where-the-model-runs) is now Amazon Bedrock, because of its health data agreement. The bill stays the same.
- One visitor can store less. People on rosters count toward the limit of a workspace, resetting the demo counts as one more copy for a day, and one person can apply at most five times.
- The application requires the first name first, without a comma or a title. The file for Medicare has a field for each part of a name, and uses the last word as the last name.
- On a file that monthly monitoring opened, the app no longer sends the provider a question, because the provider has no page for it and would not have seen it.
- Names are compared in the same way everywhere. Two names that differ by one vowel sign, as in Hindi, count as two different people. Adding "Dr." in front does not make a name a different person.
- A roster does not accept an NPI number that can belong to a real person. Someone at a hospital with such a number is not checked against the fictional list.

**How it was checked**

The tests run whole reviews. Each review is opened, signed, supplied with documents and decided, and then the next one follows three years later. Other tests cover failures, where the provider never signs, signs late, or sends everything while the plan does nothing.

An agent that had not written the code was asked to prove 0.16.0 wrong. It found ten problems while every test passed, which is why the two versions went live together. In the worst one, someone whose license was suspended applied again, the board did not respond, and the new file had no record of the suspension.

Two more agents reviewed the next version. One tried to break in, and the other ran cases with several files about the same hospital. Both rejected it, with 1,803 tests passing. A new file used only the file before it and nothing older, so an excluded owner could be lost. [The agent log](engineering/agent-log.md#8-the-form-for-applying-again-asked-too-few-questions) has the causes and what changed.

A third agent reviewed those fixes and found ten more problems, two of them serious. Both were about a review that is signed more than once. One of its search methods is now a test that simulates [years of a provider's history at random](engineering/testing.md#randomized-histories). A fourth agent found eight problems, none of them serious. The two most important were about several decisions on one day, and quotes that showed less than they seemed to.

The first tests of recredentialing found that the old application was copied with the documents. Its old signature could have been used in place of the new one. While writing the page about recredentialing we found another mistake. The app would have opened a review for a medical group, which has a contract and no file.

## 0.16.0

December 23, 2026. It went live together with 0.17.0.

**Added**

- **[Hospitals and other organizations can apply](product/applying.md#what-it-asks-a-hospital-or-another-organization).** The form has seven short parts, which cover its number, what it is, its places, its owners, who signs, and what agencies, courts and federal programs have done. A person signs for it, with their title.
- **[Documents on your own file](product/applying.md#documents).** Someone who applied here can now send what is missing without waiting for a request. The app creates each sample document. You choose a good copy, or one with a mistake to see how it is caught.
- An AI reads each document live when it is received. If the AI does not respond, a person at the plan reads the document.
- **[Applying again](product/applying.md#applying-again)** after a decline, or after participation in the network has ended. The documents are copied, and every check starts over. You sign again with the new date.
- An application can now go through the whole process in your own workspace, from the first question to the network, or to a decline and a new application.
- [Coverage](coverage.md) lists each job of a credentialing platform, where you can see it here, and what is missing.

**Changed**

- A new copy of an accreditation certificate replaces the old one. Before, a clear copy did not help once a smudged one was on the file.
- The first page asks whether a person or an organization is applying.

**How it was checked**

Every change is now also tested on the finished site [in a real browser](engineering/testing.md#browser-tests), at desktop and phone size, from the first question to a decline and a second application.

A sample doctor and a sample hospital go from the signature to the decision, once with good documents and once with a mistake in each document. Every mistake is found, and a good copy corrects it. The model read 72 of 72 values correctly from the sample documents, and left the smudged dates empty.

One test covers the longest possible case. A doctor is approved, turns out to be on the exclusion list, and is declined. She applies again too early and is declined once more. Then she is removed from the list, and the committee readmits her to the network. The claims system pays from that day on, and not for the time in between.

## 0.15.0

December 23, 2026

**Added**

- **[Directory and claims](architecture/feed.md).** A decision, a new roster or a finding updates the member directory in the same step. The update is sent to the claims system until there is a receipt, so staff do not have to enter it again.
- The directory is a public file in the layout Medicare asks plans for. The page runs Medicare's checks first and shows what to correct.
- The claims system can be unavailable, refuse a change, or hold wrong data. The page shows each case and what to do. You can turn the sample claims system off to see this.
- Every decision shows the updates that followed from it, and every profile shows the current data in both systems.

**Changed**

- A doctor whose license was suspended is removed from the directory as soon as monthly monitoring finds it. Before, nothing changed until the committee met.
- Someone who comes back to the network counts from the day they came back, and not from their first time.
- A doctor confirmed as excluded on the file of a group cannot be approved on their own file either, until the list no longer has a match for them. If they are in the network, a file opens at once so that the committee can decide whether they stay.
- A board can restore a license while the file waits for the committee. When the board is checked again, the committee sees both results. Before, the file could only be declined.
- When monthly monitoring finds that an open issue on a file has improved, the result is added to the file. Before, only negative results were added.
- A name on an exclusion list and a board action stay on the file until someone has resolved them. Before, they disappeared when the next result did not include them. The person who resolved one is not asked about the same one again.

**Fixed**

- Someone confirmed as excluded showed as "Excluded" on a roster for only 31 days. The mistake did not allow any place to be approved, but the page was wrong.
- When the list returns the same result about someone a month later, the new result is added to the open file, so the proof there is not too old. No second message is sent.
- When the exclusion list has a match for a name at a group, the match is also on the doctor's own file. Before, only the group's page showed that they were held.
- A chair who removes a doctor from the network can still decide about a hospital where that doctor works. Before, the app counted the chair as someone who had worked on the hospital's file.
- A group can be approved again once its nurse is off the exclusion list. Before, the nurse had to leave first.
- A license that was suspended once and on probation later shows both. Before, the file only had the last one.

**How it was checked**

Another agent was told to break this version before it was released, and found twenty problems. In the worst one, a doctor on the exclusion list would have been paid again after 31 days, because the check behind the match was too old. All 1,424 tests had passed.

Then a second agent was told to break the fixes, and rejected them as well. The payment stops worked, but several could not be ended correctly. A doctor who came off the list would have been paid for the years on it, and a nurse could never be cleared.

A third agent reviewed those fixes and rejected them again. A name that had not been compared was dropped as soon as the list came back without it. A test now runs every short sequence of events for a name on the list, in every order, and checks what the claims system receives after each.

The next five reviews each found further problems:

- **Fourth:** a doctor who had left one group was paid for the time in between, because a hospital listed them later. The app now stores the days on which each organization had someone, and a second test runs 25,492 short histories of two organizations at one place.
- **Fifth:** a doctor could be approved while her name was on the exclusion list, because only the file of a group showed it. Her own file shows it now, and it cannot be signed until someone has compared the numbers.
- **Sixth:** the committee had readmitted a doctor, and her bills were held again a month later because of the old name.
- **Seventh:** a doctor whom the committee had readmitted would have stayed on hold permanently, because two rules disagreed about what still counts. There is one rule now.
- **Eighth:** the reviewer moved the first day of a doctor on a list, and the claims system would have paid for days it had been told not to pay. Another test now uses only what was sent to the claims system. After that the reviewer approved the change.

[The agent log](engineering/agent-log.md#7-payment-stops-ended-too-early) has the causes and what changed.

## 0.14.0

December 23, 2026

**Added**

- **[Hospitals and medical groups](product/organizations.md) have a roster.** It shows everyone who works there, who may see members, and why the others may not.
- You can paste the new list a group sends. The app shows who is new, who left and what changed before it saves anything. If it cannot read one row, it stops the whole list.
- Everyone new who is not in the network is checked against the federal exclusion list in the same step. A match opens a file, and that person may not see members until someone has compared the numbers. The same applies if the list does not respond.
- A doctor confirmed as excluded on their own file blocks every place that lists them, from that day on.
- Recruiters see the doctors on a roster who have never applied, with a button to invite them.
- A sample hospital with two buildings, and a sample medical group with a list to try.

**Changed**

- [Doctors in a medical group are reviewed individually](decisions.md#19-doctors-in-a-medical-group-are-reviewed-individually). The group is not asked for a facility license, and each of its doctors has a file.
- The network page lists organizations separately from people.
- A signed file shows the staff as they were on the day it was signed.

**How it was checked**

Another agent was told to prove nine claims about this version wrong before it was released, and it did so with six. A physician written "M.D." could be listed as someone who needs no review. All 1,190 tests had passed. [The agent log](engineering/agent-log.md#6-a-physician-listed-as-md-was-accepted-without-a-review) has the causes and what changed.

## 0.13.0

December 23, 2026

**Added**

- **[The application checks each field as you type](product/applying.md#while-you-type).** It shows what is wrong next to the field, checks again each time you press a key, and does not send a part until it is correct.
- The list beside the form links to every part, in any order, and shows what is done. What you typed is kept. If something in it is wrong, you decide whether to correct it or leave it out.
- The signature field shows at once when the name is not the one on the form.

**Changed**

- Browser and server check with [the same code](decisions.md#18-one-set-of-rules-for-the-browser-and-the-server), so they cannot disagree.
- Tests now type into the real form, in a simulated browser. They found three mistakes before release, one of which lost half a job without a message.

## 0.12.0

December 23, 2026

**Added**

- **[Resolving a failed item](architecture/failures.md#resolving-a-failed-item).** Every failed item now lists the ways to correct it, in order, with the form for each. Once it passes, it shows what went wrong and what was done about it.
- **The Issues page** lists every failed item. It shows what is waiting for you, what is waiting for someone else, and what was corrected.
- [Ask a colleague](architecture/failures.md#ask-a-colleague). A question goes to one person, about one item, with a due date. The item waits for the answer, and compliance is notified if the answer is late.
- Applicants can answer with a letter, typed on their own page.

**Changed**

- [A manual check takes two people](decisions.md#15-a-manual-check-takes-two-people). The second one does not see what the first one wrote. Before, one person's note was enough.
- When a source responds later, its result replaces the manual checks.

**Fixed**

- The 45 days for a decision were counted from the newest result, so checking a source again extended the deadline. They are now counted from the first result on each item.
- If a board returned "Suspended" and was unavailable the next time, its result was lost, and people could record "Active" manually. A source result now [holds until it is too old](architecture/failures.md#resolving-a-failed-item).
- The reason someone gave for resolving a Data Bank finding was shown to compliance, and copied into the log and the decision. It is now [kept separate](architecture/security.md#sensitive-data) like the report itself.
- When the page for reading a scan refused a step, it still sent back the values on that page, even to an applicant.
- There was no way to continue when a page could not be read. Now the applicant can be asked for a clear copy.

## 0.11.0

December 22, 2026

**Added**

- **[The AI uses notes from corrections](architecture/learning.md).** Anyone who resolves a value the first AI got wrong can leave it a note, such as where on the form to look. A second person approves it. From then on the AI gets the note with every page that looks like that one, and the page shows it.
- The search for pages that look alike runs inside Postgres, with pgvector and an open model.
- `npm run lessons` measures the effect of a note. On a license from 1945 the AI found the state on none of ten tries without a note, and on nine of ten with it.

**Learned**

We also gave the AI a false note, "Always answer TX", and it never did. That note still helped it find the right state as often as the real one did, so part of the improvement comes only from the AI looking again.

## 0.10.0

December 22, 2026

**Added**

- **[Reading a scan](architecture/reading.md#scans-and-handwriting).** You pick one of seven difficult pages and drag it to the reader. They include a fax, a crooked photo, a form filled in by hand, a license from 1945 and a certificate from 1897. Claude Haiku 5.5 reads the page live. A plain text recognition program looks for each value on the page. Values it cannot find go to a second AI from another company, and then to you.
- A finished page goes into the file it belongs to. Each value shows who read it, and the file shows the page with the words marked.
- [Limits](version-2/costs.md#spending-limits-for-the-public-demo) on what visitors can spend on AI. Above them, the page shows a recorded answer and says so.
- A second AI agent tried to break this before release. It got the insurer's name past the check as the insured person's, and also half a license number. Names and numbers now have to be whole and come [after words we know](architecture/reading.md#scans-and-handwriting).
- [Who signs a health data agreement](version-2/costs.md#who-signs-a-health-data-agreement), for running two AIs on real documents.

**Changed**

- Decision 3 said that a second AI is no check on the first. It now says that a second AI helps on a scan, but a match between the two is still not proof.

**Learned**

Two AIs from two companies read the same wrong license number from a blurred page. So a person looks even when both agree.

## 0.9.0

December 22, 2026

**Added**

- [Access log](architecture/security.md#the-log). The log now has an entry when someone opens a file or a profile, is refused, acts as someone else, or downloads the log. Before, it had changes and Data Bank results only.
- Compliance can filter the log by person, file and kind, and download it as a spreadsheet.
- **Alerts**, as a mock-up. The page shows fictional alerts and what was done about them. Nothing monitors for them yet, and the page says so at the top and on each alert.

**Changed**

- A file does not open if the access cannot be logged.

**Found before the release**

A reviewer attacked the log. No one could see information that is closed to them, but the log had gaps. There was no entry when someone was sent away from a page, or for some ways to act as someone else. Three refusals on one file in ten minutes were logged as one entry that did not state what was tried. All of it is fixed. Fourteen safeguards had no test, and now they do.

## 0.8.0

December 22, 2026

**Added**

- [Notifications](architecture/notifications.md). Everyone has a notices button that counts new items: a signature, a request, an answer, a file that is ready, a decision, a close deadline, or a finding from monthly monitoring.
- Email for applicants when something is needed or new. The email never states what it is about.
- An email when your password changes, so you notice if someone else changed it.
- Each file lists who was notified, and when they opened the notice.
- An hourly run that looks for deadlines, sends what is still waiting, and removes expired sign-ins. It is [switched off](engineering/deploying.md#the-hourly-run) on the demo, where opening a workspace does the first of these.

**Changed**

- The menu for switching people shows who has new notices.

**Not added**

- A daily summary for staff, who have no accounts yet.
- Reports of emails that bounce. Until then, a bounced email looks the same as a delivered one.

**Fixed before it went live**

A reviewer who had not written the code tried to break it, and found fifteen problems. All tests had passed before. The most important ones:

- When two files in one workspace had the same deadline, the coordinator was reminded of only one. The tests had one file in each workspace.
- One visitor could cause so many notifications that password resets stopped working for everyone that day. Notifications now have their own share of the emails.
- The email about a new password could be lost without a record. Now the database writes it together with the password.
- "Mark all as read" also marked notices that were not on the page, so the record showed that someone had opened notices they never saw.

A second reviewer then checked those fixes and found that one of them had caused a new problem. Once the coordinator was told to call someone, that person got no more emails about their file. All 850 tests had passed again.

Breaking every safeguard deliberately found three more that had no test.

## 0.7.0

December 22, 2026

**Added**

- [Looking around without an account](architecture/accounts.md#looking-around). One click opens the whole application, from the first question to the signed file in the plan's workspace. It needs no email and no password. It closes after a day, or after 30 minutes without use.
- The home page has a way to apply to join, next to the two ways into the sample files. Its first page now lists the three steps, because it was easy to mistake for another way to sign up.

**Not added**

- A hidden way in for demonstrations. It would work for anyone who found it, and this code is public.

**Fixed before it went live**

A reviewer who had not written the code tried to break it, and found no way into anyone's account, but did find nine things to fix. The three most important ones:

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

- [Recruiting](product/recruiting.md). Staff find a provider in the real national registry by name or number, invite them, and see who may need a call.
- An invitation page that shows who it is from, what is filled in already, and who sees what.
- A role for the people who recruit. It shows how far along someone is, but does not show any answers, files or reasons.
- Going back from your own workspace opens the sample files you had before, not a new copy.

**Changed**

- The registry's code for a profession now decides who is a nurse practitioner. The letters after a name are often missing, and APRN can also be a nurse anesthetist.

**Fixed before it went live**

A reviewer who had not written the code tried to break it. The findings included:

- The list revealed a yes answer. A yes needs a few words more than a no, so someone who went back and changed an answer to yes dropped from "everything is filled in" to "the yes-or-no questions".
- The order of the list revealed how many questions someone had answered, and so where they stopped. It now uses days instead of times.
- "Decided" could only mean a decline, because an approval showed "in the network". Both show the same now.
- Anyone who started with a lost link kept the invitation. Now creating a new link releases it.
- When someone typed their name before their NPI number, the registry's version replaced it. This fault was live in 0.5.0.
- The code in an invitation would have shown up in the host's request log.
- Resetting the demo gave a demo copy 60 new questions to the national registry.

Breaking the safeguards deliberately found a test that passed for the wrong reason. It checks that the database refuses the name of a question, and another rule had refused it first.

## 0.5.0

December 22, 2026

**Added**

- [A guided application](product/applying.md) for doctors and nurse practitioners. It asks one thing at a time, saves each answer, and finds a gap in the work history while the applicant can still explain it.
- The real NPI registry fills in the name, specialty and city. Only a number that can belong to a real person is looked up there, and such a number is not checked against any simulated source.
- Signing, with a password. The signed form cannot be changed, and you can download a copy.
- A workspace for each account. The signed form appears there as a file, and you can open it as yourself or as the plan.
- Questions about lost privileges, felonies, limits on the work and illegal drugs. A yes goes to the committee.
- A button that fills everything in for a fictional doctor.

**Changed**

- A training check counts for 180 days, and then it has to be done again. It had no expiry date before.
- The sample applications have the new questions too, so the model read them again: 182 values, none wrong.
- Dates follow the day in Oklahoma. Before, a check made after six in the evening had the next day's date.

**Fixed before it went live**

A reviewer who had not written the code went through it while every test passed. The findings included:

- A yes about discipline reached the committee only after a board had responded. No board is checked for a real person here, so it would never have reached the committee.
- Two quick taps answered two questions, and the second one could be about a felony.
- Only the first gap in a work history was noticed. A second one was accepted without a question.
- A job written as "Lakeside Clinic (2019-2021)" made the form contradict itself, because the years looked like a date.
- The reason for one gap stayed when a new job turned it into another gap.
- A job that was typed but not added was lost when the other button was pressed.
- The registry's result had the date of the signature instead of the date of the check.

A second reviewer was told to break in, and could not reach anyone else's application, but did find ten other problems:

- **A coordinator could turn a yes into a no.** The check required the question and a "No" in the same quote. A quote that ran on to the next answer had both. Every release before this one had this problem. A value now counts only when it comes directly after the words that introduce it, and an answer an applicant typed can no longer be read again by anyone.
- You could sign as "Robin Ashby, who agrees to nothing". Everything after a comma was ignored.
- After signing, there was no limit on how often the real NPI registry could be checked.
- A Social Security number was accepted when it was grouped as 12 345 6789, written in Arabic digits, or typed as the name on an account.
- One workspace could fill the log. It now stops at 2,000 changes.
- A new password, set while someone else was signing, did not stop that signature.
- Four smaller ones: hidden characters from the registry, wide spaces, a form field that no browser sends, and a signature that did not cover the wording of the questions.

Each one is now a test, and most are on the list of safeguards that are broken deliberately. Where one example represented many, the test tries them all. One test runs through thousands of unusual names, and found one more problem. Another test takes all 50 sample documents and tries every run of lines as a quote. No quote gives a value other than the one in the document.

## 0.4.1

December 22, 2026

**Added**

- [Running costs](version-2/costs.md) starts from real counts: 24,114 clinicians and 1,298 facilities enrolled in Medicare from Oklahoma. The cost of a page is now measured instead of estimated.
- [Rule safeguards](reference/proof.md) shows what the app does about each one, what was broken deliberately to check it, and what is not done yet.
- `npm run count` counts the providers again, from CMS.
- A design for [recruiting](version-2/design.md#recruiting), in which staff look a provider up, invite them, and see who is stuck.
- Emails have a button in place of the long link. The plain text version is still included.

**Corrected**

- The old estimate assumed 100 files a month and calculated the price of a page from a formula. The new page covers the whole state and shows what changes if an assumption is wrong.
- Two documents will never go to the model: the W-9 and the photo ID.

**Checked**

- A test compares every number in the cost tables with the calculation, and every safeguard named on the proof page with the list that breaks them.
- Writing the proof page found a gap. The app refused a decline without a reason, but no test would have failed if that had stopped working. Now two tests would fail.
- The same page found another gap. Every entry in the log could have had the wrong name without a test noticing. Now a test checks this.
- Someone who did not write the proof and cost pages checked them against the law and the code. Ten statements were wrong or claimed too much, and are corrected. The applicant's page no longer states that a letter "is on its way", because letters are not sent yet.

## 0.4.0

December 22, 2026

**Added**

- [Accounts](architecture/accounts.md) for applicants: sign up, confirm an email, sign in, reset a password, see recent activity, delete the account.
- Limits on guesses and on emails, a check against leaked passwords, and a sign-out after 30 minutes without use.
- A log of every sign-in and every refused try. Like the log of a file, it cannot be edited.
- The old web address sends visitors to the new one.

**Fixed before it went live**

Two reviewers who had not written the code went through it, one to break in and one to check the tests and these pages. The findings included:

- Someone could sign up with your email, sign in, and learn from the response whether you had an account.
- Someone could use up your reset emails as well as your guesses, and keep you out.
- A sign-in that was under way when the password changed stayed signed in.
- The library stored which browser each person uses, and these pages said it did not.
- One person could use up the day's emails for everyone by requesting resets that went nowhere.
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

- The app has a new name, Advantage Provider Desk. It was called Countersign, which is also the name of someone else's legal tool. The code and the site moved to new addresses.
- The long-term plan for the AI model is [the plan's own cloud account](version-2/costs.md#where-the-model-runs), with no API key. The earlier page only covered calling Anthropic directly, which suits a demo.

**Kept**

- One database table still has the old name. It lists the updates that have already run, and under a new name they would all run again.

## 0.3.0

December 22, 2026

**Added**

- This documentation, which has 25 pages with search, diagrams and a contents list. The same Markdown files can be read on GitHub.
- The [version 2 design](version-2/design.md) and [what it would cost](version-2/costs.md), based on vendor prices read on December 21.
- A deployment history that the release script writes automatically.
- A restrictive [license](reference/license.md), a copyright line in every source file, and a notice on every page.

**Fixed**

A second reviewer compared the statements in these pages with the code. Some of the differences were mistakes in the pages. These were faults in the app:

- Someone with an old page open could sign evidence that had changed since. A signature now includes a fingerprint of what was on the page.
- An expired license passed if the board returned "Active" and gave no end date.
- A coordinator could resolve malpractice coverage below the plan's minimum with an explanation. It now goes to the committee.
- The database accepted the app's statement that a file was clean and finished without checking it. It now reads the evidence saved with the decision, and refuses to approve anyone confirmed on an exclusion list.
- A signed file stated that its evidence was unchanged after comparing only the documents and the Data Bank results. It now compares all of it.
- Resetting the demo got around the limit on demo copies.
- A Social Security number with wide gaps, or typed one digit at a time, was accepted.

**Changed**

- A signed application counts for 120 days, down from 180. NCQA's public pages disagree, and this is [the stricter reading](reference/rules.md#what-cms-wants-checked-and-where).
- A production build now also updates the database, after the build succeeds. Before, that was a separate step that a person had to remember.
- The progress page became this changelog and the [roadmap](roadmap.md).

**Corrected**

- The progress page dated the fixes below December 22. They were merged late on December 21, Central time.

**How it was checked**

- Each of the seven faults had a test that failed on the old code before it was fixed. There are 277 tests in total, up from 193.
- New tests check every link between pages, every diagram, and that every command, table and setting is documented. Another fails if a source file has no copyright line.
- 123 safeguards were broken deliberately, up from 93. A test notices each one.
- Every page was opened in a browser at desktop and phone width. A file was signed there, and a signature from an old page was refused.

## 0.2.0

December 21, 2026

First version on the public site.

**Fixed**

A second AI agent, which had written none of the code, was asked to attack it. It found twelve problems, nine of them serious. All twelve are fixed. They include:

- Monthly monitoring found a suspended license but notified no one, because that doctor already had a file open.
- Resolving a small issue on an item hid a bigger one behind it.
- The fingerprint stored with a decision was not made from the evidence stored with it, so comparing them proved nothing.

**Added**

- Limits on how many demo copies one visitor can open.

**How it was checked**

- 41 new tests were written first, and 35 of them failed on the old code. There were 193 tests in total by the end, up from 85.
- 93 safeguards were broken deliberately, up from 37. A test notices each one.
- Two cases were tried on the hosted database: two people signing at once, and monthly monitoring running during a signature.

[The agent log](engineering/agent-log.md#3-a-separate-reviewer-found-twelve-problems) has the details.

## 0.1.0

December 21, 2026

First working version. It ran only on a developer's computer.

**Added**

- Research on the rules, [each with its source](reference/rules.md).
- A rules engine with 23 requirements.
- A database that only adds evidence and refuses improper decisions.
- AI reading of 50 sample documents with a real model, scored against the known answers.
- Screens for coordinators, the medical director, the committee chair, compliance and applicants.
- Monthly monitoring that opens a file when it finds something new.
- A script that breaks safeguards deliberately, to prove the tests would notice.

**Changed along the way**

- The first design assumed any verified fact was enough. NCQA lets software collect results only if staff record that they reviewed them, so a third step was added.
- License checks moved from the person to each location, because of the tribal health program exemption.
- Nurses' discipline comes from Nursys. The first design checked everyone with the doctors' federation.
