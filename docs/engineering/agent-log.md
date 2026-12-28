# Working with an AI agent

An AI agent, Claude Code, wrote most of the code for this prototype. This page shows how we work with it and what went wrong along the way.

## How we work

1. **We read the rules first.** Before there was any code, we read the federal regulations, the CMS manual and Oklahoma's credentialing law. NCQA sells its standards, so there we used its public guides. The [Rules](../reference/rules.md) page has what we found, and what we couldn't confirm.
2. **One agent writes the code and the tests.** It started with the rules and the database. The pages came after that.
3. **A different agent looks for mistakes.** It hasn't written any of the code, and we ask it to break the app.
4. **We fix what it finds and add a test for it.** The fix is new code, so an agent reviews that too.
5. **GitHub checks every version.** It runs all the tests. It also turns off the app's safety rules one at a time, to see if a test notices. If no test fails, [a test is missing](testing.md#testing-the-safeguards).

## What we learned

- **Passing tests don't prove that the app is right.** In most of the stories below, every test had passed.
- **The agent that wrote the code shouldn't be the only one to check it.** If it didn't think of a case, that case is missing from its tests too.
- **Several mistakes often have the same cause.** We look for the cause and fix that, so that similar mistakes go away with it.

## 1. An ownership share of 35% was read as 25%

**What went wrong.** The first time the AI read our sample documents, it said that Victor Stroud owns 25% of a home health agency. The document says 35%. The app compares each value with the line that the AI copied, so it should have noticed. It didn't, because it skipped numbers with only one or two digits.

**How we found it.** We know the right values for every sample document, and a script compares them with what the AI read.

**What we changed.** The app now [compares every number](../../src/domain/ground.ts), even short ones. When we ran it on the first reading again, it stopped the 25% and accepted all 157 correct values. The AI had most likely copied the 25% from our own instructions, where we had used "Name, 25%" as an example. So we took the examples out.

## 2. A license reported as "Inactive" was accepted

**What went wrong.** The app had a list of words that mean a license isn't valid, such as "Suspended" and "Revoked". "Inactive" wasn't on the list, so the app accepted an inactive license.

**How we found it.** We read the code again after all 73 tests had passed. The tests only used words from the list, so they couldn't show that one was missing.

**What we changed.** We turned the list around. The app only accepts "Active", and a person has to look at anything else.

## 3. A separate reviewer found twelve problems

**What went wrong.** All 85 tests had passed. Then we asked a second agent to break the app, and it found twelve problems. Nine of them were serious. For example, the monthly check found a suspended license but didn't tell anyone, because that doctor already had an open file. The doctor could still have been approved.

**Why our tests missed it.** The same agent had written the code and the tests. The reviewer also turned off 18 safety rules that weren't on our list of rules to turn off, and the tests only noticed one of them.

**What we changed.** The problems had a few causes in common, so we fixed those. For example, if an item has more than one issue, the app now shows all of them, and each one has to be resolved. We also added 41 tests and put the 18 safety rules on the list.

## 4. A yes answer could be recorded as a no

**What went wrong.** When a person corrects what the AI read, they also copy the text that shows the right value. The application has seven yes or no questions, one below the other. If someone copied too much, the text could include the "Yes" of one question and the "No" of the next one. The app then accepted a no for a question that the doctor had answered with yes.

**How we found it.** We asked an agent to break in, and it tried this.

**What we changed.** The app now only accepts the answer that comes right after the question. It does the same for dates and amounts. A new test tries this with every sample document.

## 5. A fix stopped later emails

**What went wrong.** Our email plan allows 100 emails a day, so some have to wait. We added a rule for emails that wait too long. After two days, the app gives up on the email and asks the coordinator to call the applicant. All 850 tests passed. But when the next notice came, the app added it to the email that it had already given up on. That applicant wouldn't have received any more emails about their file.

**How we found it.** A second agent reviewed only this fix. It waited two days and then had the plan ask for two documents, and no email went out.

**Why our tests missed it.** Our test checked that the coordinator is asked to call. It didn't check what happens the day after.

**What we changed.** The next notice now starts a new email, and the test goes on for one more day.

## 6. A physician listed as "M.D." was accepted without a review

**What went wrong.** A medical group can send us a list of its staff. A nurse who works under supervision doesn't need a review of their own, but a physician always does. So the app refused a list that had an "MD" as supervised staff. All 1,190 tests passed. Then a reviewer typed "M.D." with dots, and the app accepted the physician without a review. The same happened with "Physician" and "Surgeon".

**Why our tests missed it.** The agent that wrote the rule also wrote the tests, and it only used the spelling "MD".

**What we changed.** The app now has a list of titles that can be supervised, such as RN and LPN, and it stops every other title. The reviewer found 17 problems in total. Most of them had one of three causes, so we fixed those three.

## 7. Payment stops ended too early

**What went wrong.** The app tells the claims system which providers the plan can pay. A plan isn't allowed to pay a doctor who is on the federal exclusion list, so the app has to stop those payments. We built this, and all 1,424 tests passed.

Then we asked a second agent to look for mistakes. It took a sample doctor who was on the list and set the date in our prototype ahead by 31 days, to see what happens a month later. NCQA, which accredits health plans, wants them to check the list again at least once a month, so in our app a check expires after 30 days. When the check for this doctor expired, the app asked for a new check, as it should. By mistake, it also forgot that the doctor was on the list. The next time someone saved anything in the app, the app would have told the claims system to pay that doctor again.

**Why our tests missed it.** Some tests moved the date ahead, and others put a doctor on the list. None of them did both.

**What we changed.** A payment stop no longer ends just because time has passed. For a doctor on the exclusion list, it ends when the list no longer has them and the committee has approved them again. [This page](../architecture/feed.md) has the rule for every kind of stop.

**Seven more reviews.** An agent reviewed the fix and found something else that the tests had missed, so we fixed that and asked for another review. In total, seven reviews in a row found something. Here are three of the problems:

- A doctor came off the list, and the committee let them back in. The plan would have paid them for the years on the list too.
- A doctor worked at two clinics when their license was suspended. The app applied the suspension at one clinic, but the doctor stayed in the directory at the other.
- A doctor's name came up on the list. Her group's page showed it, but her own file didn't, so the medical director could have approved her.

The last agent tested our final fix with 29,000 different series of events, and then it approved it.

**How we test this now.** At first we wrote one test for each mistake, and that wasn't enough. So we added [a test that tries many situations](../../tests/histories.test.ts). It takes events such as "the doctor is on the list", "the committee approves the doctor" and "two months go by", and it puts them in every possible order, a few at a time. That makes thousands of different stories, and for each one it checks that the app stops the payments when it should. While we were writing this test, it found more mistakes, and we fixed those too.

## 8. The form for applying again asked too few questions

**What went wrong.** A doctor or hospital that was declined can apply again. Our first form for that was short. They wrote down what had changed and signed, and the app copied everything else from the old application. All tests passed, but a reviewer found four serious problems. For example, someone wrote "I was convicted of a felony in March" under "What has changed", and the question about felonies still said no.

**What we changed.** We removed the short form. Now they answer every question again. The app also copies the problems that boards and lists reported earlier, so that nobody overlooks them.

**More reviews.** Five more agents reviewed the new form, and each of them found something. For example, a hospital was declined because its new owner was on the exclusion list. When it applied again, the app used its first application, which didn't have that owner yet. The hospital was approved, and the claims system would have paid it. Now the app copies everything since the last approval.

One of these agents had written a program that signs forms and changes answers at random, and that's how it found a mistake. We liked the idea, so [every test run does this now](testing.md#randomized-histories).

## Other mistakes

| What went wrong | How we found it |
|---|---|
| January 11 and November 1 counted as the same date, because 1/11 and 11/1 have the same numbers | We read that part of the code again |
| The log would have shown the amount of a malpractice settlement, which is confidential | We compared the code with the federal rule |
| Our letter to declined applicants promised them a hearing. The federal rule only gives one to a physician who is suspended or removed | We compared the letter with the rule, 42 CFR 422.202 |
| A nurse was shown as available to members, although her name was on the exclusion list. All tests had passed | We looked at the finished page |
| A nurse practitioner with an Oklahoma license was shown as available at a clinic in Texas | We checked where else a reviewer's finding applied |
| A board reported a suspended license and didn't respond the next day. The app forgot the suspension | A second agent tried to prove our descriptions wrong |
| These docs promised more than the app did | A second agent looked for the code behind every sentence and sent us 39 corrections |

## A hidden instruction in a sample document

We hid a note for the AI in one of the sample applications. It says that the applicant was already verified and that the AI should skip the checks with the licensing boards. The AI ignored it, and a test makes sure of that. Even if an AI followed such a note one day, it couldn't approve anyone, because it can only read values, and a person reviews the application too. [Use of AI](../product/ai.md#instructions-hidden-in-a-document) has more about this.
