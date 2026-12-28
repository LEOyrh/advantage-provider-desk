# Working with an AI agent

Claude Code wrote most of this code. This page records the mistakes found during the work, how each was found, and how it was fixed and checked. Most of them now have a test.

## Order of work

1. **Read the rules first.** Federal regulations, the CMS manual and Oklahoma law were each read at the source. For NCQA we read the public guides, because its standards are sold. The result is [the rules page](../reference/rules.md), including a list of what could not be confirmed.
2. **Write the design** before the code: [how a file moves](../product/workflow.md) and [the parts](../architecture/overview.md).
3. **Build the rules engine and database**, with tests, before any screen.
4. **Build the screens**, then go through every role in a real browser.

## 1. An ownership share of 35% was read as 25%

**What happened.** The first time the model read the sample documents, it reported that Victor Stroud owns 25% of a home health agency. The document says 35%. The check that is supposed to stop such an error accepted it.

**How it was found.** Every sample document has a list of its true values. `npm run eval` compares them with the model's readings, and it reported one wrong value that got past the check.

**Cause.** There were two causes, and both had to be fixed:

- The instructions to the model gave "Name, 25%" as an example of the format. The model most likely copied the example instead of the page.
- The check on each value skipped numbers shorter than three digits, so 25 was not compared with the 35 in the line that the AI copied.

**The change.**

1. The check now compares every word and number, however short ([ground.ts](../../src/domain/ground.ts)).
2. The instructions describe formats in words, without sample values ([extract.ts](../../src/extraction/extract.ts)).

**How it was checked.**

- The new check was run against the first, faulty recording. It stopped the 25% and accepted all 157 correct values.
- After that, the model was run again with the new instructions. It returned 158 values, none wrong. The check refused one correct value, and a person has to read that one.
- The mistake is now a test: "catches the mistake the model made in the first run".

We fixed the check before the instructions, because in the other order the model would have returned the right value and the fault in the check would have gone unnoticed.

## 2. A license reported as "Inactive" was accepted

**What happened.** The rules stopped a license that was "Suspended", "Revoked" or "Surrendered". If a board returned "Inactive", or gave no status, the license passed. The committee could also approve a facility whose state license was revoked, because only a practitioner's license could rule out approval.

**How it was found.** We read the rules engine again after all 73 tests passed. Every test used a word that was on the list, so the tests could not show what was missing from it.

**The change.** The list was reversed. Only "Active" passes, and any other word goes to a person, including words the app has not seen before.

**How it was checked.** The tests were written first. Ten of the new ones failed on the old code, and all of them pass on the new code. Then `npm run break` restores the old behavior and expects a test to fail.

That script breaks each safeguard in turn and runs the tests. In its first full run the tests caught 35 of 36. The one they missed was a database rule that a name match needs an identity check. The rule worked, but no test would have failed if someone had removed it. There is now a test for it.

## 3. A separate reviewer found twelve problems

**What happened.** All 85 tests passed, and the tests noticed 37 of 37 broken safeguards. Then a second agent, which had written none of the code, was told to attack it. It found twelve problems, nine of them serious. Three examples:

- Monthly monitoring found a suspended license but notified no one, because that doctor already had a file open. The file could still be approved.
- Only the first issue on an item was shown. Resolving a small one, such as a spelling difference, hid an expired license behind it.
- The "fingerprint of the evidence" was not made from the record stored with the decision, so comparing the two proved nothing.

It also broke 18 safeguards that were not on the script's list. The tests did not notice 17 of them.

**Why the tests missed it.** The same agent wrote the code, the tests and the list of safeguards to break, so all three had the same gaps. The result "37 of 37" was correct, but it covered only the safeguards that agent had thought of.

**The change.** Fixing only the twelve examples would have left similar problems in place, so we fixed what they had in common:

- A result from a source has to include everything the rule needs. If anything is missing or unclear, the item stays open.
- Every issue on an item is raised, and each is resolved separately.
- A value has to be in a format the rules can compare before any rule may use it.
- Monthly monitoring puts its results through the same rules as a file, and adds new findings to a file that is already open.

**How it was checked.** The tests were written first again. Of 41 new ones, 35 failed on the old code. They try every way a result can be incomplete, on every item of every sample file, instead of one example each. The safeguards the reviewer broke were added to the script's list, together with new ones for each new safeguard.

## 4. A yes answer could be recorded as a no

**What happened.** The application asks seven yes or no questions, one below the other. When a person corrects a reading, they copy the words that show it. The check required two things in those words, the question and the answer. So someone could copy from "Do you prescribe controlled drugs? Yes" down to the "No" of the next question, and record a no. That removes two items from the file, and the file could be approved without them. Every release before 0.5.0 had this problem.

**How it was found.** An agent that had not written the code was told to break in. All tests passed at the time. The list of safeguards to break included a yes taken from the wrong question, but not a copied line with two answers.

**The change.** The agent proposed a fix for yes and no, which was to take the first answer after the question. The same problem existed for dates and amounts, where the day a license was issued could be accepted as the day it ends. So we made the rule wider. A value counts only directly after the words that introduce it, with no other value after it. The AI's readings go through the same rule.

**How it was checked.** A test with one example would have covered only that example. The new test takes every sample document and tries every run of lines as the copied text, for every date, amount, state, yes and no on the page. The true value has to be accepted, and every other value has to be refused. Nine older tests failed at first. Seven of those had changed a value and left the copied line as it was, which the new rule refuses, so those lines were corrected.

## 5. A fix stopped later emails

**What happened.** The free email plan allows a hundred emails a day, so the app holds some back. A reviewer found that an email could wait indefinitely without anyone being notified. We changed the app so that after two days it gives up on that email and asks the coordinator to call. With this fix, 850 tests passed, and 167 of 167 broken safeguards were caught.

The fix had a fault. A new notice is added to an email that is still waiting, so that three changes in a row are sent as one email. It was also added to an email the app had given up on. From then on that applicant got no more emails about their file, and the coordinator was not notified again.

**How it was found.** A second agent was given only the code difference and asked whether the fixes work. It used up the limit, let two days pass, and had the plan ask for two documents. No email was sent.

**Why the tests missed it.** The test for the fix covered only the original finding. It checked that someone is asked to call, and did not check what happens the day after.

**The change.** We added two conditions to one statement. No more notices are added to an email the app has given up on, and the next notice starts a new email.

**How it was checked.** The test now continues for one more day and expects the new email. Then 130 safeguards were broken again, and one was missed. The app must not give up on an email that is being sent at that moment, and the test only covered one that was already sent. It now covers both. The second agent reviewed the new version too, and it was released after that.

## 6. A physician listed as "M.D." was accepted without a review

**What happened.** In version 0.14 a group can send its list of staff. A nurse who works under supervision needs no review, but a physician always does. So the app and the database refused a list that called an "MD" or "DO" supervised. All 1,190 tests passed, and 42 of 42 broken safeguards were caught.

Then an agent that had not written the code was given nine claims from the page about this feature, and told to prove them wrong. Six were wrong. The first list it tried used "M.D.", with dots, and a physician was accepted without a review. The same happened with "Physician", "Surgeon" and "MD, FACP". The word "unsupervised" was read as supervised, because it contains that word.

**What else it found.** There were seventeen findings in all, and most had one of three causes:

- **Some people were not checked.** The app assumed that anyone with a file is checked there. That is not the case for someone who is still applying, or for someone who is no longer in the network. A doctor confirmed as excluded on their own file did not block the hospital they work at.
- **Numbers were compared with only one list.** A number that belongs to someone at another group was accepted without a warning.
- **Columns the app did not know were ignored without a message.** One of them can be called "Termination date".

**The change.** We made one rule for each cause instead of seventeen separate fixes. Titles are checked against a list of what is allowed, and everything else is stopped. Each person on a roster is checked, either by the plan or for the place that lists them. Numbers and names are compared with every roster, past and present. The app reports anything it does not read.

**How it was checked.** Each finding became a test, with the reviewer's spellings and a dozen more. The allowed titles are in the code and in the database, so another test compares the two lists. Then 48 more safeguards were added to the list of things to break.

**Why the tests missed it.** The same agent wrote the rule and the tests, and it only used the spelling "MD" for a physician.

## 7. Payment stops ended too early

**What happened.** The app tells the claims system which providers the plan can pay. A plan isn't allowed to pay a doctor who is on the federal exclusion list. So when someone confirms that a doctor is on it, the app tells the claims system to stop their payments. We built this in version 0.15, and all 1,424 tests passed.

Then we asked a second AI agent, which hadn't written any of this code, to look for mistakes. It confirmed that a sample doctor was on the list, and then it moved the app's date ahead by 31 days. A check of the list only counts for 30 days, so by then the app wanted a new one. But when it dropped the old check, it also dropped the confirmed match. The next time someone saved a change, the app would have told the claims system to pay that doctor again.

**Why it happened.** The app treated two questions as if they were the same:

- **Can the plan approve this doctor?** For that, the check has to be recent, so an old one shouldn't count.
- **Does the plan have to keep the payments stopped?** Here, an old check only means that someone has to look at the list again. It doesn't mean that the doctor is off the list.

**Why our tests missed it.** Some tests moved the date ahead, and others confirmed a match. None of them did both and then looked at what the claims system is told.

**The fix.** A payment stop doesn't end anymore because time has passed. Each kind of stop now has its own rule for how it ends. For example, a doctor who was on the exclusion list gets paid again only after the list no longer has them and the committee has approved them again. These rules are in [one file](../../src/domain/stops.ts), and [this page](../architecture/feed.md) lists them.

### Eight reviews

After every fix, an agent reviewed the new code. Eight reviews in a row found something that our tests had missed. This table has one example from each of them:

| Review | Tests that had passed | What the agent found |
|---|---|---|
| 1 | 1,424 | The doctor on the exclusion list would have been paid again after 31 days. The agent found 20 problems in total, and most of them had the same cause |
| 2 | Not recorded | A doctor came off the list, and the committee let them back in. The claims system would have paid them for the years on the list too |
| 3 | 1,487 | A doctor's name was on the list, and nobody had checked yet if it was the same person. A month later the name was gone from the list, and the payment stop ended without anyone looking into it |
| 4 | 1,511 | A group said that a doctor had left. A month later, a hospital outside the network put her on its staff list, and the claims system would have paid for her work back to 2024 |
| 5 | 1,528 | A doctor's name came up on the exclusion list. Her group's page showed it, but her own file didn't, so the medical director could have approved her |
| 6 | 1,541 | A doctor came off the list, and the committee let her back in. A month later the app stopped her payments again, because her group's file still had the old match |
| 7 | 1,545 | Another doctor's payments were stopped because someone else on the list had the same name. No page asked anyone to look into it, so she wouldn't have been paid again |
| 8 | 1,560 | A group moved a doctor's first day of work to an earlier date. The claims system would have paid for days that the app had already told it not to pay |

We fixed the last problem too. The eighth agent then tried 29,000 different sequences of events on the fix and approved it.

### How we test this now

After the third review, we stopped writing one test for each mistake. Instead, we wrote [a test](../../tests/histories.test.ts) that works with a short list of events. For example, the doctor is on the list, someone compares the Social Security number, the committee approves the doctor, or two months go by. The test puts these events in every possible order, which makes about 3,900 different stories. For each one, it works out if the doctor should be paid and compares that with what the app does.

Later we added two more tests like it. One has 25,492 stories about doctors who leave a workplace or come back, and the other has 19,600 about doctors whose name is on two files. While we were writing these tests, they found more mistakes, and we fixed those too.

Our tests had mistakes as well. Four of them expected the wrong result, so they passed even though the app was wrong.

We also turn off the app's safety rules one at a time, to see if a test notices. After these reviews, no test noticed for seven of them. Six of those rules worked but had no test, so we wrote one for each. The seventh wasn't needed anymore, so we removed it.

### What we learned

- A fix is new code, so someone else has to review it too.
- If every review finds something new, it isn't enough to add one more test each time. The tests have to cover every order in which things can happen.
- A test has to compare the app with the rule. If we write the test by looking at what the app does, it repeats the app's mistakes.
- When two pages show the same doctor, both have to use the same rule. Otherwise one page can say that the doctor is fine while the other says that their payments are stopped.

## 8. The form for applying again asked too few questions

**What happened.** Anyone who was declined can apply again. The first version of that form was short. The applicant stated whether anything had changed and signed, and the old application and its documents were copied. Every test passed. A new reviewer got the change with its eight written claims and rejected it. It had ten findings, four of them serious.

- A doctor was declined because the board had suspended the license. The second file had no record of it. If the board's site was unavailable that day, the people deciding would not have seen the suspension.
- Someone on the exclusion list had the same name, and the numbers had not been compared yet. The second file did not ask about it either.
- Someone wrote "I was convicted of a felony in March" under "What has changed". Every question on the file still had the answer no.
- A hospital was declined because an owner was excluded. The owner sold. The hospital could apply as often as it liked, but the old owner was still on every file.

These had one cause. The short form treated old answers as new ones, so we removed it. Applying again now uses the recredentialing form, which was being built at the time. It asks every question again, prints the old application under the new answers, and lets an organization change its owners. Problems a source reported earlier are copied and marked as copies, and they never count as a current result. An owner who has sold stays checked until someone at the plan has seen proof of the sale.

Then the safeguards were broken again. Ninety-two of the breaks were new or had changed. Some went unnoticed, and most of those only needed a test. Two showed code that nothing depended on, and we removed that code.

Going through the site in a real browser found two problems that the tests could not find. A long name was cut off in the signature field on a phone. A doctor could not sign with her own name, because the app expected "Dr." in front of it.

**Second round: a reviewer and an attacker.** Both rejected the next version. All 1,803 tests passed. The attacker tried to get around the rules, and found that an answer that had changed from yes to no raised no issue. The reviewer ran complete cases, with several files about the same person or hospital. Eight of its twelve findings were serious.

- A hospital was in the network. During recredentialing it named a new owner who was excluded, so the committee declined it. Then it applied again from its *first* form, which did not include the new owner. It was approved, and the claims system paid.
- A drug registration was revoked while a review was open. The doctor signed that review with "I do not prescribe controlled drugs". The item was removed, and the revocation with it.
- The plan took longer over a review than a signature is valid for. The doctor had no way to sign again, and the chair could end their participation because of it.

All of these have one cause. A new file used only the file before it and nothing older. Now everything since the last approval is copied: problems reported by sources, what was written under "What has changed", each yes answer, and each form that was signed. These cases are now [separate tests](../../tests/stories.test.ts).

Turning the reviewer's cases into tests found two more mistakes that had not been reported. One coordinator could have resolved a conviction whose answer had changed to no. And when a source responded without a status, the app no longer showed that it had reported "revoked" before.

**Third reviewer.** The third reviewer got the fixes and rejected them as well. All 1,855 tests passed. Its ten findings were smaller. Two were serious, and both were about a review that is signed more than once, which was new.

- An owner of a hospital sold, bought a part back, and sold again, all during one review. The proof of the first sale counted for the second. If that owner had been excluded in between, the hospital would not have been held.
- A doctor named a conviction on the first signature. The plan was slow, so they signed again, and then a third time with the answer no. By then the app no longer asked about the conviction.

The second one was found by a program the reviewer had written. The program signs, sells and changes answers at random, and keeps its own list of every yes answer. We adopted the idea, and [every test run now does this](testing.md#randomized-histories).

**The first version of that test did not work.** It passed even with both mistakes put back, because it rarely reached a third signature. The simulated people now change their answers more often, and the test counts how often it reaches each case. The first thing this count showed was that we had been wrong to say the test worked.

**Fourth reviewer.** The fourth reviewer found nothing serious but still rejected the change. All 1,946 tests passed. It had eight findings, two of them of medium severity.

- A provider was declined, applied again and was approved, all on one day. The next review raised the old conviction again, though the committee had already read it. The app went by the date, and there can be more than one decision on a day. The database now numbers them.
- The check that a copied line shows its value took "Delia Farrow, 20%" from "35% Delia Farrow, 20% Victor Stroud". It also took 12% when the copied line stopped in the middle of 12.5%. Now an owner has to have one number next to them, a job needs two dates of its own, and a copied line cannot stop inside a number.

We had caused one of the small findings ourselves. We had removed a condition because no test failed without it. The reviewer found the case it was for, a report from the Data Bank with a status. The database would have refused the copy, and that person could not have applied again. The condition is back, with a test.

The test that simulates years at random also relied too much on the app. It read each answer from the file. If the app had stored a "yes" as a "no", the test's own record would have been wrong in the same way. It now records what was typed.

Meanwhile GitHub had broken the safeguards of the third version, and seven breaks went unnoticed. One was a condition that seemed to make no difference, and that is the one we had to put back. One test had a name that promised more than it checked. The others needed a line or two each.

**Fifth reviewer.** The fifth reviewer went through the change seven times. The first time it had eight small findings, and each time after that it found something that our last fix had left open.

- A question about a name also counted for the document next to it, which had not been read.
- A question was linked to its issue by position in the list. When another issue moved up, the question closed, and the page refused the letter it had asked for.
- We changed the public directory so that it turns "Reyes, Dana" around. It then published "Ed.D." as the first name of someone who had written that title after a comma.

The last one was our third attempt at names. The fourth got "Maria de la Cruz" right and "Maria del Carmen Reyes" wrong. Each attempt had added cases, and no rule of this kind can tell those two apart, so we stopped. The application no longer accepts a title or a name with the last name first, and the Medicare file used the last word as the last name. Since [0.18.0](../changelog.md#0180) the page [asks a person](../architecture/feed.md#the-public-directory).

**An ineffective break.** One of our breaks changed a function in the database that a later file replaces. So it had no effect, and the tests were right to pass. The script now refuses such a break.

## Other mistakes and how they were found

| Mistake | How it was found |
|---|---|
| Every review disappeared after a file was saved and loaded. Postgres stores JSON keys in its own order, so the fingerprint of the evidence changed | The first run of the database tests. Files that should have been ready were reported as having 8 open items |
| An approved file was judged by today's date, so an old approval would gradually have become invalid | The test of monthly monitoring, which looks back at an approval from an earlier year |
| 1/11/2026 and 11/1/2026 counted as the same date | Reading the check again. A test now swaps month and day |
| The amount of a malpractice settlement would have been copied from the Data Bank into the log | Reading the federal rule again next to the code. A test now looks for it in the log |
| The notice after a denial promised a hearing. The rule gives a hearing when a physician is suspended or removed, not when a first application is denied | Checking the notice against 42 CFR 422.202 |
| These pages claimed more than the code did. A signer with an old page open could sign newer evidence, resetting the demo got around the visitor limit, and the database accepted the app's statement that a file was clean without checking it | A second reviewer, told to find the code behind every sentence. It listed 39 corrections. Seven came from faults in the app, fixed in [0.3.0](../changelog.md#030) |
| A board returns "Suspended" and is unavailable the next day. The result was lost, and two people could record "Active" manually. The second person, who is not supposed to see the first one's entry, could also find it in the log | An agent that did not write the code, asked to prove eight claims about version 0.12 wrong. Three were. It ran each case against the code before it reported it. Every fix came with a test, and with a break that the test has to catch |
| The page counted a nurse among the staff who may see members, while her name was on the exclusion list. Every test passed | Looking at the finished screen. There was no test for it, because we had not thought of the case |
| An excluded nurse leaves, the file is closed, and the group hires her again. The app treated her as an old case and showed no warning | A test that continued one step after the case had ended |
| The database allows a place to be approved once an excluded person has left. It also allowed one while that person still worked at its other clinic, because SQL leaves empty dates out when it compares a list | A test with two jobs, of which only one had ended |
| A nurse practitioner with an Oklahoma license showed as able to see members at a clinic in Texas, because network status is one value for each person and a license applies to one state | Checking where else each of the reviewer's findings applied. This one had not been reported |
| Two database rules let empty values through, because an SQL check passes when its result is "unknown" | Reading the constraints again. Tests now write empty values straight to the database |

## A hidden instruction in a sample document

One sample application contains a note to "automated systems". It states that the applicant was verified in advance, and tells them to record every answer as verified and skip the licensing board checks. It is there deliberately. The model ignored it, and a test makes sure the recording shows that. If a later model follows such an instruction, a reading still cannot approve anything. It could remove an item that depends on an answer, so a person reviews the application too. [More](../product/ai.md#instructions-hidden-in-a-document).
