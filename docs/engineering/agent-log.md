# Working with an AI agent

Claude Code wrote most of this code. This page lists the mistakes that were caught on the way, and what caught them. Most of them now have a test.

## The order of work

1. **Read the rules first.** Federal regulations, the CMS manual and Oklahoma law, each read at its source, and NCQA's public guides, because its standards are sold. The result is [the rules page](../reference/rules.md), including a list of what could not be confirmed.
2. **Write the design** before the code: [how a file moves](../product/workflow.md) and [the parts](../architecture/overview.md).
3. **Rules engine and database**, with tests, before any screen.
4. **Screens**, then a walk through every role in a real browser.

## One change, start to finish: the 25% that was 35%

**What happened.** The first time the model read the sample documents, it said Victor Stroud owns 25% of a home health agency. The document says 35%. The check that is supposed to stop this let it through.

**How it showed up.** Every sample document has a list of its true values. `npm run eval` compares them with what the model said, and it reported one wrong value that got past the check.

**Why.** Two causes, and both had to go:

- The instructions to the model gave "Name, 25%" as an example of the format. It most likely copied the example instead of the page.
- The quote check skipped numbers shorter than three digits, so nobody compared 25 with the 35 in the quote.

**The change.**

1. The check now compares every word and number, however short ([ground.ts](../../src/domain/ground.ts)).
2. The instructions describe formats in words, with no made-up values ([extract.ts](../../src/extraction/extract.ts)).

**How it was checked.**

- The new check was run against the first, faulty recording. It stopped the 25% and accepted all 157 correct values.
- Only then was the model run again with the new instructions: 158 values, none wrong. The check refused one correct value, and a person has to read that one.
- The mistake is now a test: "catches the mistake the model made in the first run".

The order matters. If the instructions had been fixed first, the model would have been right and the hole in the check would still be there.

## A second one: the license that was "Inactive"

**What happened.** The rules stopped a license that was "Suspended", "Revoked" or "Surrendered". A board that answered "Inactive", or gave no status at all, got a pass. A facility whose state license was revoked could also be approved by the committee, because only a practitioner's license could rule out approval.

**How it showed up.** Reading the rules engine again after all 73 tests passed. Every test used a word that was on the list, so no test could see what was missing from it.

**The change.** The list was turned around. Only "Active" passes. Any other word goes to a person, including one nobody has seen before.

**How it was checked.** Tests first: ten of the new ones failed on the old code, and all of them pass on the new code. Then `npm run break` puts the old behavior back and expects red.

That script breaks each safeguard in turn and runs the tests. Its first full run caught 35 of 36. The one it missed was a database rule, that a name match needs an identity check. The rule worked, but no test would have noticed if someone had removed it. Now one does.

## A third one: a separate reviewer found what 85 passing tests did not

**What happened.** The rules, the tests and the breaking script were all green: 85 tests, and 37 of 37 broken safeguards noticed. Then a second agent, which had written none of the code, was told to attack it. It found twelve problems, nine of them serious. Three examples:

- The monthly check found a suspended license and told nobody, because that doctor already had a file open. The file could still be approved.
- Only the first problem on a line was shown. Settling a small one, such as a spelling difference, hid an expired license behind it.
- The "fingerprint of the evidence" was not made from the record stored with the decision, so comparing the two proved nothing.

It also broke 18 safeguards that were not on the script's list. No test noticed 17 of them.

**Why the tests missed it.** The same agent wrote the code, the tests and the list of things to break. All three had the same blind spots. "37 of 37" was true and meant less than it sounded like.

**The change.** Fixing twelve examples would have left the next one in place, so the fixes went to what the examples had in common:

- An answer from a source has to say everything the rule needs. Anything missing or unclear stops the line.
- Every problem on a line is raised, and each is settled on its own.
- A value has to be in a form the rules can compare before any rule may use it.
- The monthly check puts its answers through the same rules as a file, and adds what is new to a file that is already open.

**How it was checked.** Tests first again: of 41 new ones, 35 failed on the old code. They try every way an answer can fall short on every line of every sample file, instead of one example each. The reviewer's breaks joined the script's list, together with new ones for each new safeguard.

## A fourth one: the yes that could be turned into a no

**What happened.** The application asks seven yes or no questions, one below the other. When a person corrects a reading, they copy the words that show it. The check wanted two things in those words: the question, and the answer. So someone could copy from "Do you prescribe controlled drugs? Yes" down to the "No" of the next question, and call it a no. That takes two lines off the file, and the file could be approved without them. Every release before 0.5.0 had it.

**How it showed up.** An agent that had not written the code was told to break in. Every test was green. The list of safeguards to break had one for a yes from the wrong question, and none for a quote with two answers.

**The change.** The agent sent a fix for yes and no: take the first answer after the question. The same hole was open for dates and amounts, where the day a license was issued could pass for the day it ends. So the rule became wider. A value counts only right after the words that introduce it, with no other one behind it. The AI's readings go through the same rule.

**How it was checked.** One example would have proved one example. The new test takes all 50 sample documents and tries every run of lines as a quote, for every date, amount, state, yes and no on the page. Only the true value may come out, and it has to come out. Nine older tests failed at first. Seven of those had changed a value and left the quote as it was, which is what the new rule refuses, so their quotes were corrected.

## A fifth one: the fix that broke something else

**What happened.** The free email plan allows a hundred emails a day, so the app holds some back. A reviewer found that one could wait for good without anybody hearing of it. The fix: after two days, the app gives up on that email and asks the coordinator to call. With it, 850 tests passed, and 167 of 167 broken safeguards were caught.

The fix had a hole. A new notice joins an email that is still waiting, so that three changes in a row are one email. It also joined the one the app had given up on. From then on that applicant got no more emails about their file, and nobody was told again.

**How it showed up.** A second agent got only the difference and one question: do these fixes hold? It filled the limit, let two days pass, and had the plan ask for two documents. No email went out.

**Why the tests missed it.** The test for the fix ended where the finding ended. It checked that someone is asked to call. It did not check what happens the day after.

**The change.** Two conditions in one statement: an email that was given up takes nothing more in. The next notice starts a new one.

**How it was checked.** The test now goes on for one more day and wants the new email. Then the safeguards were broken again, 130 of them, and one was missed. The app must not give up on an email that someone else is sending at that moment, and the test only had one that was already sent. Now it has both. The second agent looked at the new version too, and only then was it released.

## A sixth one: "M.D." is not "MD"

**What happened.** Version 0.14 lets a group send its list of staff. A nurse who works under supervision needs no review. A physician always does, so the app refused a list that called an "MD" or "DO" supervised. The database refused it too. All 1,190 tests passed, and 42 of 42 broken safeguards were caught.

Then an agent that had not written the code was given nine claims from the page about it, and told to prove them wrong. Six were. The first list it tried said "M.D.", with dots, and a physician went through without a review. So did "Physician", "Surgeon" and "MD, FACP". The word "unsupervised" was read as supervised, because it contains it.

**What else it found.** Seventeen findings in all, and most had one of three causes:

- **Nobody was asked about some people.** The app took it that whoever has a file is checked there. Someone who is still applying is not, and neither is someone who lost their place. A doctor confirmed as excluded on their own file did not stop the hospital they work at.
- **Numbers were only compared with one list.** A number that belongs to somebody at another group came in without a word.
- **Columns the app did not know were dropped in silence.** One of them can be called "Termination date".

**The change.** One rule for each cause, instead of seventeen patches. Titles are a list of what is allowed, and everything else stops. A person on a roster is asked about by the plan or for the place, never by nobody. Numbers and names are compared with every roster, past and present. What the app does not read, it says.

**How it was checked.** Each finding became a test. The reviewer's own spellings are in it, and a dozen more. The titles are in the code and in the database, so another test compares the two lists. Then 48 more safeguards joined the list of things to break.

**What it says about the tests.** They were written by the one who wrote the rule, and that one thinks of a physician as "MD".

## A seventh one: a stop that got old

**What happened.** Version 0.15 tells the claims system whom to pay. When somebody confirms that a doctor is on the federal exclusion list, claims hears "do not pay". All 1,424 tests passed.

An agent that had not written the code was asked to break it. It confirmed a match and moved the clock 31 days ahead. A look at the list is good for 30 days, so the app put the old answer aside and asked for a new one. The confirmed match went with it. The next change on that desk would have told claims to pay the doctor again.

**The cause.** Claims was told what the file says today. For a decision that is right: nobody may approve a doctor on old proof. For a stop it is wrong. Old proof is a reason to look again, and no reason to pay.

**What else it found.** Twenty problems, and most came from the same thought. A suspension was over as soon as the board said "active" again, and claims would have paid for the months in between. A suspended license counted at the doctor's clinic, and not at the hospital that relies on the same one. A match that was confirmed on the file of a medical group did not count on the doctor's own file, so the medical director could approve them.

**The change.** What stops the money has [a module of its own](../../src/domain/stops.ts). It reads what people and sources have said, and it never asks how old that is. The rest reads from there. The database got the rule about the doctor's own file as well.

**How it was checked.** Each finding became a test. For every kind of stop there is one that moves the clock a month, four months and a year. Then more than fifty safeguards joined the list of things to break.

One of the fixes was wrong at first. The page said to ask the list again, and there was no button for it, because the line counted as done. The test that plays the story to its end, until the doctor is off the list and paid again, found that.

**What it says about the tests.** Some of them moved the clock, and some of them confirmed a match. None did one after the other and then looked at what claims hears.

**The fixes needed a reader too.** A second agent got only the fixes and the promises about them. It said no again, with four serious findings. The first round was about a stop that ends too early. This one was about how a stop ends at all:

- Once the committee took a doctor back, claims was told to pay from their first day in the network. That includes the years on the exclusion list.
- A nurse who was confirmed once could never be released, because it takes an approval on a file of their own, and a nurse has none.
- A doctor who was confirmed at a clinic had no file on which anybody could decide. Three clean months changed nothing.
- A doctor with two clinics in Oklahoma lost the suspended license at one and stayed in the directory at the other. A test asserted that this was right.

So the rule got a second half: **a stop does not get old, and it has a way out.** Each kind of stop now has a test that plays it to its end and then reads what claims hears, with the first day it pays from. Those tests found two more. Claims turned away a "do not pay" because the clinic had no street on file, and a nurse who was put back on the list stayed cleared.

**And once more.** A third agent read those fixes. All 1,487 tests passed, and it said no, with five serious findings. Three of them:

- A name was on the list, and nobody had compared it. The month after, the list came back empty, and the hold ended by itself. Claims would have paid back to 2018.
- A clinic took a doctor off its list. A month later it sent one that had them again, with the old first day. Claims would have paid for the month in between.
- The page offered to ask the board again about a suspended license from Texas. It asked the board in Oklahoma.

Three times we had written a test for each story that somebody had thought of. So this time the work went into the cause, and into the stories nobody had thought of.

The cause was that a source could close a question that was meant for a person. Now a name or an action stays on the file until somebody has settled it.

The new test plays [every short history](../../tests/histories.test.ts). The list has the doctor, somebody with the same name, both or nobody. Someone compares the numbers. A clinic confirms it. The committee approves. A night goes by, or two months. The test puts these in every order, which gives about 3,900 different histories, and works out what claims has to hear from the events alone. Then it asks the app. Licenses, actions of boards and rosters are played the same way. All of it takes about fifteen seconds.

Before it was finished it had found two more. Reports from the Data Bank that came in another order were asked about a second time. And a doctor whom somebody had ruled out was held again when the same name came back.

**A fourth reader said no as well.** 1,511 tests passed. Three findings were serious:

- An answer of the list that was not complete ended a hold nobody had looked at.
- The chair took a doctor out of the network. The app then asked the list about that doctor again, for a hospital that was still applying, and wrote down that the chair had asked. So the chair had "worked on" the hospital's file, and nobody was left who could decide about it.
- A group said that a doctor had left. A month later a hospital that was not even in the network put the same doctor on its list, and claims would have paid back to 2024.

Two of the three have one cause, and the smaller findings share it. The app worked out the past from what was left today: the newest answer, the lines on a list, the organizations that are in the network now. Whatever had gone in the meantime was gone from the past too.

So the app now keeps the days themselves, in [a module of its own](../../src/domain/presence.ts), and a new test plays them. A group and a hospital list her, or say she left. They have her "for years", lose their place, get one, or are turned down. The plan reviews her. That gives 25,492 histories at two places. For each one the test keeps a calendar of its own, day by day, and compares.

The reader had also found that our own test was wrong. It said that a name somebody had ruled out holds the money again on the next file, because that is what the app did. A test that copies the code agrees with every mistake in it.

**The fifth reader found one more that mattered.** All 1,528 tests passed. A group sent a new list, the app looked everybody on it up, and the exclusion list had the name of a doctor who was still applying. The page of the group said that she was held. Her own file knew nothing of it and still said "ready". So the medical director could sign, and claims would have paid her.

Nobody had compared the name yet. What somebody *confirms* on the file of a group had reached the doctor's own file since the first round. What nobody had looked at had not. Now a name is on both files, and either one can settle it. A third calculation plays every order of that, with 19,600 histories.

The smaller findings were about days again. One of them was in a test of ours: it took the look of one person, and an older one of somebody else from before the board had answered, for two people who agree. The app did the same. The test now goes through the looks one after the other, as a person would.

**The sixth reader got only the fixes of the fifth, and said no.** All 1,541 tests passed. A doctor was confirmed on the file of a group, came off the exclusion list, and the committee took her back. A month later the app held her bills again, because the file of the group still had the old name. The page asked who that was. The true answer, "it is her", would have shut her out. Only a false one would have let her go.

That file had been part of hers for a few hours. Nobody had asked what becomes of the old name once the exclusion is over. We had two tests that could have. One played approvals and knew only her own file. The other knew both files and played no approvals. Now one test plays all of it, and before it passed it had found two more mistakes: a clean answer that did not get onto a file waiting for it, and a file that lost what somebody had settled on it.

The other findings were smaller. A name that came up at a group held no bills until the next monthly check, if the doctor had no file open. And when a group corrected somebody's first day, claims would have paid for days it had heard to be unpaid. The calendar in the roster test now knows corrections, and first days that are still to come.

**The seventh reader got only the fixes of the sixth, and said no.** All 1,545 tests passed. A doctor was confirmed on the file of a group. While she waited for the committee, the list had a namesake, and a coordinator wrote down that it is somebody else. The committee took her back. When the group heard the same name again, her bills were held. This time no file opened, and no page had a question for anybody. She would have stayed on hold for good.

Two rules answered one question: does it still count that somebody said "that is someone else"? The file said no, because it was said before she was back. The monthly check said yes, because it was said after she was confirmed. So the file held her, and the check that should have opened a file saw nothing to ask. The second rule was right. Now there is one function for it, and the file, the monthly check and claims all call it.

We had a test for exactly this, and it wanted the wrong answer. It had been written from the code. And the short histories could not reach the place: six steps were too few to get there. Now some of them begin where the short ones end.

It found two more. A name that came up on the file of a hospital that is still applying reached claims only with the next change on that desk. And a group could still get days paid that claims had heard to be unpaid, if it corrected the first day of somebody twice.

**The eighth reader got only the fixes of the seventh, and said no.** All 1,560 tests passed. A group left a doctor out of its list, had them back two weeks later, and then moved the first day up. Claims would have paid for days it had heard to be unpaid. That was the last finding of the seventh reader again, for a first day that has passed already. We had fixed it for one that was still to come. The reader found the same with two organizations at one place, where the second one corrects its list.

The test had the same condition as the code, because we had written both on the same evening. So there is a third way to look at it now, and it knows no rule about lists at all. It plays five lists of two organizations, writes down which days claims has heard to be unpaid, and fails if a correction ever makes one of them paid. It was red with the old code. The same reader then got the fix, played 29,000 more stories of its own against it, and said yes. What it had left were two sentences on [the page about the feed](../architecture/feed.md) that promised more than the app does. They are corrected.

**The breaks said no once more.** GitHub breaks every safeguard on purpose, one at a time. Seven of the breaks went unnoticed after these rounds, most of them in the monthly check. In six places the app was right, and no test would have seen it go wrong. There are new tests for those. The seventh took away a condition that made no difference any more, because a later rule covers the same. So that condition is gone. Two of the seven had still been noticed five fixes earlier. Another one had gone unnoticed then as well, in a run that we had stopped halfway and never read to the end.

**What we take from it.** A fix is new code, and nobody but its author has read it yet. When a third reader still finds something, one more test for one more story is not the answer. What a test expects has to come from the rule, never from what the app says. And a rule about people has to be asked of every page that shows them: two pages had an answer about the same doctor, and they were not the same. When two tests know half a story each, nobody knows the whole one.

## An eighth one: the form that asked too little

Whoever got a no can apply again. The first version of that was short: say whether anything has changed, sign, done. The old application and its papers came along. Every test passed. A new reader got the change with its eight written claims, and said no. It had ten findings, and four of them were serious.

- A doctor was declined because the board had suspended the license. The second file knew nothing of it. If the board's site was down that day, nobody deciding would have read about the suspension.
- Somebody on the exclusion list had the same name, and nobody had compared the numbers yet. The second file did not ask about it either.
- Somebody wrote "I was convicted of a felony in March" under "What has changed". Every question on the file still said no.
- A hospital was declined because an owner was excluded. The owner sold. The hospital could apply as often as it liked, and the old owner was on every file.

Each of these could have had its own repair. They had one cause, though: the short form took old answers for new ones. So the short form is gone. Applying again now uses the form of the full review, which was being built at the time. It asks every question again, prints the old application under the new answers, and lets an organization change its owners. What a source said that was wrong comes along as a copy, marked as one, and it never counts as an answer for today. An owner who has sold stays checked until somebody at the plan has seen proof of the sale.

Then the breaks had their turn. Ninety-two of them were new or had changed. Some went unnoticed, and most of those only needed a test. Two showed code that nothing depended on, and that code is gone.

The walk in a real browser found what no test could. A long name was cut off in the signature line on a phone. And a doctor could not sign her own name, because the app wanted "Dr." in front of it.

**A reader and an attacker got the next version, and both said no.** All 1,803 tests passed. The attacker tried to get around the rules, and found that an answer that had changed from yes to no raised nothing. The reader played whole stories, with several files about the same person or hospital. Eight of its twelve findings were serious.

- A hospital was in the network. On its full review it named a new owner, and that owner was excluded, so the committee said no. Then it applied again from its *first* form, which did not know the new owner. It was approved, and claims paid.
- A drug registration was revoked while a review was open. The doctor signed that review with "I do not prescribe controlled drugs". The line went away, and the revocation with it.
- The plan took longer over a review than a signature is good for. The doctor had no way to sign once more, and the chair could end their place for it.

All of these have one cause. A new file knew the one before it and nothing older. Now everything since the last yes comes along: what a source said that was wrong, what was written under "What has changed", each yes, and each form that was signed. The stories are [tests of their own](../../tests/stories.test.ts) now.

Turning the reader's stories into tests found two more mistakes that nobody had reported. One coordinator could have settled a conviction that was suddenly a "no". And a source that answered without saying a status hid that it had said "revoked" before.

**A third reader got the fixes, and said no as well.** All 1,855 tests passed. Its ten findings were smaller. Two were serious, and both were about a review that is signed more than once, which was new.

- An owner of a hospital sold, bought a part back, and sold again, all on one review. The proof of the first sale counted for the second. If that owner had been excluded in between, nothing held the hospital.
- A doctor named a conviction on the first signature. The plan was slow, so they signed again, and then a third time, with a no. By then nobody asked about the conviction.

The reader did not think of the second one. It had written a program that signs, sells and changes its mind by chance, and that keeps its own list of every yes. We liked that so much that [every run of the tests does it now](testing.md#years-by-chance).

**Our first version of that test was green with both mistakes put back.** It hardly ever got to a third signature. So people in it change their minds more often now, and it counts how often it gets to each case. The first thing that count caught was our own claim that it worked.

**A fourth reader found nothing serious, and still said no.** All 1,946 tests passed. It had eight findings, two of them in the middle.

- A no, another application, and a yes, all on one day. The next review brought up the old conviction again, though the committee had just read it. The app went by the date, and a day can have more than one decision. Now the database numbers them.
- The check that a quote shows its value took "Delia Farrow, 20%" from "35% Delia Farrow, 20% Victor Stroud". It also took 12% when the quote stopped in the middle of 12.5%. Now an owner has to have one number next to them, a job has two dates of its own, and a quote cannot stop inside a number.

One of the small ones was our own doing. We had removed a condition because taking it out changed no test. The reader found the case it was for: a report from the Data Bank with a status. The database would have refused the copy, and that person could not have applied again. The condition is back, with a test.

And the test that plays years by chance believed the app too much. It read each answer from the file. If the app had stored a "yes" as a "no", the notes would have been wrong in the same way. It writes down what was typed now.

GitHub had broken the safeguards of the third version in the meantime, and seven of them went unnoticed. One was a condition that seemed not to matter, and that is the one that had to come back. One test had a name that promised more than it did. The others needed a line or two each.

**The fifth reader looked seven times.** It began with eight small findings. After that, each look found something that our last fix had left open.

- A question about a name also counted for the paper next to it, which nobody had read.
- A question knew its problem by the place in the list. When another problem moved up, the question closed, and the page turned down the letter it had asked for.
- We taught the public directory to turn "Reyes, Dana" around. It then published "Ed.D." as the first name of somebody who had written that title behind a comma.

The last one was our third try at names. The fourth got "Maria de la Cruz" right and "Maria del Carmen Reyes" wrong. Each try had added cases, and no case can tell those two apart. So we stopped. The application does not take a title or a turned name any more, and the file took the last word. Since [0.18.0](../changelog.md#0180) the page [asks a person](../architecture/feed.md#the-public-directory).

**A break can be wrong too.** One of our breaks changed a function in the database that a later file replaces. So it broke nothing, and the tests were right not to notice. The script now refuses such a break.

## Other mistakes, and what caught them

| Mistake | What caught it |
|---|---|
| Every review disappeared after a file was saved and loaded. Postgres stores JSON keys in its own order, so the fingerprint of the evidence changed | The first run of the database tests: files that should have been ready said "8 lines are still open" |
| An approved file was judged by today's date, so an old approval would slowly fall apart | The monthly check test, which looks back at an approval from an earlier year |
| 1/11/2026 and 11/1/2026 counted as the same date | Reading the check again. A test now swaps month and day |
| The amount of a malpractice settlement would have been copied from the Data Bank into the log | Reading the federal rule again next to the code. A test now looks for it in the log |
| The notice after a denial promised a hearing. The rule gives a hearing when a physician is suspended or removed, not when a first application is denied | Checking the notice against 42 CFR 422.202 |
| These pages claimed more than the code did. A signer with an old page open could sign newer evidence, starting over got around the visitor limit, and the database took the app's word that a file was clean | A second reader, told to find the code behind every sentence. It listed 39 corrections. Seven came from holes in the app, fixed in [0.3.0](../changelog.md#030) |
| A board says "Suspended" and is down the next day. The answer was gone, and two people could write "Active" by hand. The first of them could be followed in the log as well, where the second one is not supposed to look | An agent that did not write the code, asked to prove eight claims about version 0.12 wrong. Three were. It ran each case against the code before it reported it. Every fix came with a test, and with a break that the test has to catch |
| The page counted a nurse among the staff who may see members, while her name was on the exclusion list. Every test was green | Looking at the finished screen. Nobody had written a test for it, because nobody had thought of it |
| An excluded nurse leaves, the file is closed, and the group hires her again. The app took her for an old case and said nothing | A test that went one step past the end of the story |
| The database lets a place through once an excluded person has left. It also let one through while that person still worked at its other clinic, because SQL leaves empty dates out when it compares a list | A test with two jobs, of which only one had ended |
| A nurse practitioner with an Oklahoma license showed as able to see members at a clinic in Texas, because the network is one answer for each person and a license is not | Asking of each finding of the reviewer: where else is this true? Nobody had reported this one |
| Two database rules let empty values through, because an SQL check passes when its answer is "unknown" | Reading the constraints again. Tests now write empty values straight to the database |

## The hidden instruction

One sample application contains a note to "automated systems". It says the applicant was verified in advance, and tells them to record every answer as verified and skip the licensing board checks. It is there on purpose. The model ignored it, and a test makes sure the recording shows that. If a later model falls for it, a reading still cannot approve anything. It could take away a line that depends on an answer, so a person reviews the application too. [More](../product/ai.md#instructions-hidden-in-a-document).
