# Testing

Tests run against a real Postgres database inside the test process, so there is nothing to install. The database is never simulated. One file replaces the simulated sources, to test results the samples do not have, and three replace parts of the web framework. The email service, the list of leaked passwords and the NPI registry are also replaced by test versions.

```bash
npm test
```

## What is tested

| File | What it covers |
|---|---|
| [evaluate.test.ts](../../tests/evaluate.test.ts) | The rules: what makes a file clean, who decides, clocks, gaps, exemptions |
| [answers.test.ts](../../tests/answers.test.ts) | Every way a source's result can be insufficient, on every item of every sample file |
| [extraction.test.ts](../../tests/extraction.test.ts) | The check on each value, the recorded AI run, and that the sample data stays fictional |
| [page.test.ts](../../tests/page.test.ts) | Finding a value on a scan, and what an AI may receive and return |
| [scans.test.ts](../../tests/scans.test.ts) | Adding a scan to a file: both AI models, the person, the limits and the log. The AI models are simulated |
| [commands.test.ts](../../tests/commands.test.ts) | Complete workflows, permissions, the log, and the database guards on their own |
| [hosted-connection.test.ts](../../tests/hosted-connection.test.ts) | The connection to a hosted database: that it is used again while people are busy, and what happens when it breaks |
| [actions.test.ts](../../tests/actions.test.ts) | The step between a form in the browser and a command |
| [accounts.test.ts](../../tests/accounts.test.ts) | Signing up and in, a forgotten password, what a stranger can learn, and what is kept |
| [account-limits.test.ts](../../tests/account-limits.test.ts) | Every limit, and that none can be used against the owner |
| [trial.test.ts](../../tests/trial.test.ts) | Looking around without an email: that it is easy to start, ends after a day, and gives no access to anything else |
| [account-pages.test.ts](../../tests/account-pages.test.ts) | What the account pages show in each state |
| [account-actions.test.ts](../../tests/account-actions.test.ts) | The step between those forms and the rules: cookies, settings and emails |
| [application.test.ts](../../tests/application.test.ts) | The questions: what a valid answer is, what is still open, and the form that results |
| [typed.test.ts](../../tests/typed.test.ts) | Reading the fields of a form, which the browser and the server do with the same code |
| [form-checks.test.ts](../../tests/form-checks.test.ts) | The application in a simulated browser: typing, leaving a field, going back, signing |
| [names.test.ts](../../tests/names.test.ts) | Whether two names are the same, in every alphabet |
| [applications.test.ts](../../tests/applications.test.ts) | Saving answers, and the NPI registry |
| [signing.test.ts](../../tests/signing.test.ts) | The signature: who can sign, what is kept, and the file that is created |
| [facility-apply.test.ts](../../tests/facility-apply.test.ts) | The application of an organization, from its number to the committee |
| [tribal.test.ts](../../tests/tribal.test.ts) | Facilities operated by the Indian Health Service, a tribe or an urban Indian organization: which letters count, and what the state's record changes |
| [papers.test.ts](../../tests/papers.test.ts) | Documents on your own file: both copies of each, what the AI reads, and that no data is invented about a real person |
| [again.test.ts](../../tests/again.test.ts) | Applying again: what is carried over, what starts over, and who may do it |
| [stories.test.ts](../../tests/stories.test.ts) | Several files about the same person or hospital, one after the other: what each one keeps from those before it |
| [signatures.test.ts](../../tests/signatures.test.ts) | A review that is signed two or three times because the plan is slow: every signature counts |
| [walks.test.ts](../../tests/walks.test.ts) | [Several years of one provider, with random events](#randomized-histories) |
| [apply.test.ts](../../tests/apply.test.ts) | The pages and forms of the application, and that no one else can open one |
| [invitation.test.ts](../../tests/invitation.test.ts) | What a recruiter may know, and when to call |
| [invitations.test.ts](../../tests/invitations.test.ts) | Finding, inviting and following a provider, and that this role can do nothing else |
| [invite.test.ts](../../tests/invite.test.ts) | The pages around an invitation, from the start page to the filled-in form |
| [notices.test.ts](../../tests/notices.test.ts) | Who is notified about each event, who is not, and that notices cannot be changed afterwards |
| [outbox.test.ts](../../tests/outbox.test.ts) | That an email is sent once, contains no details, and is never lost without someone being notified |
| [tray.test.ts](../../tests/tray.test.ts) | The Notices button and page, and the hourly run |
| [access.test.ts](../../tests/access.test.ts) | The log of who viewed a file and who was refused, and who may read it |
| [log-pages.test.ts](../../tests/log-pages.test.ts) | The log page, its download, and that the alerts are labeled as a mock-up |
| [remedy.test.ts](../../tests/remedy.test.ts) | Resolving a failed item: every way to do it, the second person, questions to colleagues, and the guards in the database |
| [missing-answers.test.ts](../../tests/missing-answers.test.ts) | A question that is missing from a form: what the app says about it, and which request to the applicant it suggests |
| [roster.test.ts](../../tests/roster.test.ts) | Reading a list that a group sent, comparing it, and who may see members |
| [rosters.test.ts](../../tests/rosters.test.ts) | Accepting a list, people on the exclusion list, and the guards in the database |
| [feed.test.ts](../../tests/feed.test.ts) | Who can be found and paid, where and since when, and the file for Medicare |
| [histories.test.ts](../../tests/histories.test.ts) | Every short history of a name on a list, on one file and on two, a license, an action of a board, a roster, and two organizations at one place, in every order |
| [claims.test.ts](../../tests/claims.test.ts) | From a signature to the directory and claims: the claims system is unavailable, refuses, receives messages twice or late, or has a wrong record. Also the public address |
| [prc.test.ts](../../tests/prc.test.ts) | What a tribal PRC program is told about a provider, for which days, and who can download the file |
| [problem-pages.test.ts](../../tests/problem-pages.test.ts) | What the Issues page and a failed item show, and to whom |
| [lessons.test.ts](../../tests/lessons.test.ts) | Notes for the AI: what a note may contain, who approves it, and which pages it is sent with |
| [overview.test.ts](../../tests/overview.test.ts) | The Overview and Network pages: the work that is waiting, the sample providers, and the map |
| [guide.test.ts](../../tests/guide.test.ts) | The stops of the tour, the explanations of terms and menu items, and that each term is explained as in the glossary |
| [monthly.test.ts](../../tests/monthly.test.ts) | Monthly monitoring: what it finds, and what it does not report again |
| [reviews.test.ts](../../tests/reviews.test.ts) | Recredentialing: when it opens, what gets signed, the full process up to three more years, and how one ends that is not finished |
| [second-review.test.ts](../../tests/second-review.test.ts) | A decline between its two signatures: who can confirm it, send it back or withdraw it, what cancels it, who gets a notice, and the guards in the database |
| [review-form.test.ts](../../tests/review-form.test.ts) | The recredentialing form in a browser: what it counts, when it stops, and what it sends |
| [load.test.ts](../../tests/load.test.ts) | Checks that a file is the same whether it's loaded alone or together with many others |
| [look.test.ts](../../tests/look.test.ts) | The design: the contrast of every text color, and the animations and diagrams |
| [text-recognition.test.ts](../../tests/text-recognition.test.ts) | Reading the sample scans with Tesseract, the text recognition program that the site uses |
| [cost.test.ts](../../tests/cost.test.ts) | That the costs page shows the results of the calculation |
| [docs.test.ts](../../tests/docs.test.ts) | These pages: links, diagrams, and that every command, table and setting is documented |

GitHub runs types, lint, tests and a production build on every pull request, and [tests the site in a browser](#browser-tests). It also breaks every safeguard on the list described below, divided over sixteen machines. For the slow ones, [a list](../../scripts/break-seen.json) records which test file detected the break last time, and that file runs first.

## Testing the safeguards

A passing test is useful only if it fails when the code is wrong. This script checks that.

```bash
npm run break
npm run break -- ground
```

The first command breaks each safeguard on a list, one at a time, in a copy, and runs the tests. The second does it for one part. A break might let "Inactive" pass as active, or remove the trigger that protects evidence. At least one test has to fail. If no test fails for a safeguard, the script lists it at the end and fails.

The script runs several copies at once, and each stops at the first failed test. There are more than 1,400 safeguards on the list, so it takes most of an hour on one computer. It stops with an error if a safeguard's code has moved, so an outdated list is detected.

> "All of them were caught" means that the listed breaks were detected. It does not cover safeguards that are not on the list. A separate reviewer once found 17 of those. [The development log describes it](agent-log.md#3-a-separate-reviewer-found-twelve-problems).

## Randomized histories

The other tests cover cases that someone thought of. [walks.test.ts](../../tests/walks.test.ts) also generates random sequences of events. A doctor or a hospital applies, signs, sells, buys back and changes an answer. Sources fail and recover. A coordinator resolves issues arbitrarily, and someone decides too early. The random numbers come from a seed, so a sequence is the same every time and on every computer.

The test keeps its own record, and after each step it compares that record with the app:

- what was typed on the form
- which answers were yes on a form since the last approval, and are a no now
- which sales someone has seen proof of since the newest signature
- whether an excluded owner still holds the file

At the end, everyone gives correct answers and every source responds. The provider then has to be approved, and the claims system has to be updated. If this does not happen, the workflow has a state that cannot be completed.

The test also counts how often it reaches each of these cases, and fails if the number is too low. Otherwise it could pass without having tested them.

Every run uses 24 sequences. This command runs 200 others of each kind:

```bash
WALK_FROM=100 WALK_MANY=200 npx vitest run tests/walks.test.ts
```

## Browser tests

```bash
npm run build
npm run walk
```

The other tests check whether the rules are right, and this one checks whether a user can complete each process. It opens the built site in Chrome, once at desktop width and once at phone width, and follows ten paths:

- every page, for staff and for visitors
- a doctor who applies, sends one document with a mistake and good copies of the rest, and then the plan, which checks every source
- a hospital, the same way
- a file that ends with a decline, and the same person applying again
- a hospital that is declined, and applies again with a new owner
- recredentialing, from the monthly monitoring run that opens it to three more years
- the tour, to its last stop
- leaving the tour early, as different people
- a long page, down and back up, and a link to a section of another page
- signing an item, first by one coordinator and then by a second one, and the item has to stay open each time

A path fails if it does not reach the end, if a page is wider than the screen, or if the browser reports an error. The path through every page also fails if a staff page loads other pages that nobody opened. [The script](../../scripts/walk.ts) uses the installed Chrome and needs nothing else. This run does not call a real AI. [A simulated one](../../scripts/stand-in.ts) answers instead, so a run costs nothing and gives the same result every time.

## Measuring the AI's accuracy

```bash
npm run eval
```

Every sample document has a list of its true values. The script compares them with the recorded run and sorts the differences into four groups:

| Group | What it means |
|---|---|
| Left out | The document has the value and the model did not return it |
| Wrong, stopped | The check on each value refused it. A person reads it |
| Wrong, not stopped | The most serious group. A test fails if there are any |
| Right, refused | A person has to review a value that was correct |

For the scans, `npm run record` runs both AI models again, live, and prints each answer next to the true one. See [the last result](../architecture/reading.md#test-results-for-the-two-ai-models). `npm run lessons` measures [how much a note from a person helps](../architecture/learning.md#test-results).

## Rules for new tests

1. **Write the test first and see it fail** on the old code. A test that has never failed might not test anything.
2. **Test the kind of mistake, not only the one example.** The answers file builds its cases from every requirement, so a new requirement is covered the day it is added.
3. **Bypass the app** when testing a database guard. Otherwise the app's own check hides whether the guard works.
4. **Add the break** to a list in [scripts/safeguards](../../scripts/safeguards/rules.ts) in the same change as the safeguard.

## Manual checks

- **The appearance of the site**, for every role, at desktop and phone width, before each release.
- **The application under typical browser use:** two quick taps in the same place, the back button, no JavaScript, a job half typed when the other button is pressed, and a session that ends in the middle.
- **Two people at once**, and two senders for one email, on the hosted database. The test database takes one connection at a time and cannot test this.
