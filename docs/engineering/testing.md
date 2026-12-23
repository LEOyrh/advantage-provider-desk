# Testing

Tests run against a real Postgres, inside the test process. There is nothing to install. The database is never faked. One file replaces the simulated sources, to try answers the samples do not have, and three stand in for the web framework. The email service, the list of leaked passwords and the NPI registry are stood in for too.

```bash
npm test
```

## What is tested

| File | What it covers |
|---|---|
| [evaluate.test.ts](../../tests/evaluate.test.ts) | The rules: what makes a file clean, who decides, clocks, gaps, exemptions |
| [answers.test.ts](../../tests/answers.test.ts) | Every way a source's answer can fall short, on every line of every sample file |
| [extraction.test.ts](../../tests/extraction.test.ts) | The quote check, the recorded AI run, and that made-up data stays made up |
| [page.test.ts](../../tests/page.test.ts) | Finding a value on a scan, and what an AI may see and say |
| [scans.test.ts](../../tests/scans.test.ts) | A scan on its way into a file: both AIs, the person, the limits and the log. The AIs are stood in for |
| [commands.test.ts](../../tests/commands.test.ts) | Whole journeys, permissions, the log, and the database guards on their own |
| [actions.test.ts](../../tests/actions.test.ts) | The step between a form in the browser and a command |
| [accounts.test.ts](../../tests/accounts.test.ts) | Signing up and in, a forgotten password, what a stranger can learn, and what is kept |
| [account-limits.test.ts](../../tests/account-limits.test.ts) | Every limit, and that none can be turned against the owner |
| [trial.test.ts](../../tests/trial.test.ts) | Looking around without an email: easy to start, gone after a day, and a way into nothing else |
| [account-pages.test.ts](../../tests/account-pages.test.ts) | What the account pages show in each state |
| [account-actions.test.ts](../../tests/account-actions.test.ts) | The step between those forms and the rules: cookies, settings and emails |
| [application.test.ts](../../tests/application.test.ts) | The questions: what a good answer is, what is still open, and the form it makes |
| [typed.test.ts](../../tests/typed.test.ts) | Reading the boxes of a form, which the browser and the server do with the same code |
| [form-checks.test.ts](../../tests/form-checks.test.ts) | The application in a stand-in for a browser: typing, leaving a box, going back, signing |
| [names.test.ts](../../tests/names.test.ts) | Whether two names are the same, in every alphabet |
| [applications.test.ts](../../tests/applications.test.ts) | Saving answers, and the NPI registry |
| [signing.test.ts](../../tests/signing.test.ts) | The signature: who can sign, what is kept, and the file that arrives |
| [facility-apply.test.ts](../../tests/facility-apply.test.ts) | The application of an organization, from its number to the committee |
| [papers.test.ts](../../tests/papers.test.ts) | Papers on your own file: both copies of each, what the AI reads, and that nothing is made up about somebody real |
| [again.test.ts](../../tests/again.test.ts) | Applying again: what comes along, what starts over, and who may |
| [stories.test.ts](../../tests/stories.test.ts) | Several files about the same person or hospital, one after the other: what each one still knows of those before it |
| [signatures.test.ts](../../tests/signatures.test.ts) | A review that is signed two or three times, because the plan is slow: every signature counts |
| [walks.test.ts](../../tests/walks.test.ts) | [Years in the life of one provider, by chance](#years-by-chance) |
| [apply.test.ts](../../tests/apply.test.ts) | The pages and forms of the application, and that nobody else can open one |
| [invitation.test.ts](../../tests/invitation.test.ts) | What whoever recruits may know, and when to call |
| [invitations.test.ts](../../tests/invitations.test.ts) | Finding, inviting and following a provider, and that this role can do nothing else |
| [invite.test.ts](../../tests/invite.test.ts) | The pages around an invitation, from the front door to the filled-in form |
| [notices.test.ts](../../tests/notices.test.ts) | Who hears about what, who does not, and that nobody can change it afterwards |
| [outbox.test.ts](../../tests/outbox.test.ts) | That an email goes out once, says nothing, and is never lost without somebody hearing of it |
| [tray.test.ts](../../tests/tray.test.ts) | The Notices button and page, and the hourly run |
| [access.test.ts](../../tests/access.test.ts) | The log of who looked and who was refused, and who may read it |
| [log-pages.test.ts](../../tests/log-pages.test.ts) | The log page, its download, and that the alerts say they are a mock-up |
| [remedy.test.ts](../../tests/remedy.test.ts) | From failed to passed: every way out, the second person, questions to colleagues, and the guards in the database |
| [roster.test.ts](../../tests/roster.test.ts) | Reading a list that a group sent, comparing it, and who may see members |
| [rosters.test.ts](../../tests/rosters.test.ts) | Taking a list over, people on the exclusion list, and the guards in the database |
| [feed.test.ts](../../tests/feed.test.ts) | Who can be found and paid, where and since when, and the file for Medicare |
| [histories.test.ts](../../tests/histories.test.ts) | Every short history of a name on a list, on one file and on two, a license, an action of a board, a roster, and two organizations at one place, in every order |
| [claims.test.ts](../../tests/claims.test.ts) | From a signature to the directory and claims: claims is down, refuses, hears things twice or late, or has something wrong. The public address, too |
| [problem-pages.test.ts](../../tests/problem-pages.test.ts) | What the Problems page and a failed line show, and to whom |
| [lessons.test.ts](../../tests/lessons.test.ts) | Teaching the AI: what a note may say, who approves it, and which pages it goes along with |
| [monthly.test.ts](../../tests/monthly.test.ts) | The monthly check: what it notices, and what it does not bring back |
| [reviews.test.ts](../../tests/reviews.test.ts) | The full review: when it opens, what gets signed, all the way to three more years, and the end of one that nobody finishes |
| [review-form.test.ts](../../tests/review-form.test.ts) | Its form in a browser: what it counts, when it stops, and what it sends |
| [cost.test.ts](../../tests/cost.test.ts) | That the costs page shows what the calculation gives |
| [docs.test.ts](../../tests/docs.test.ts) | These pages: links, diagrams, and that every command, table and setting is written down |

GitHub runs types, lint, tests and a production build on every pull request, and [walks through the site](#walking-through-it) in a browser. It also breaks every safeguard on the list below, shared out over sixteen machines. For the slow ones, [a list](../../scripts/break-seen.json) says which test file noticed them the last time, and that one runs first.

## Breaking things on purpose

A passing test proves something only if it can fail.

```bash
npm run break
npm run break -- ground
```

The first line breaks each safeguard on a list, one at a time, in a copy, and runs the tests. The second does it for one part. A break might let "Inactive" pass as active, or remove the trigger that protects evidence. At least one test has to go red. Any safeguard whose loss nobody notices is listed at the end, and the script fails.

It runs several copies at once, and each stops at the first red test. There are more than 1,100 safeguards on the list, so it takes the better part of an hour on one computer. It stops with an error if a safeguard's code has moved, so the list cannot go stale quietly.

> "All of them were caught" says that the listed breaks were noticed. It says nothing about safeguards nobody listed. A separate reviewer once found 17 of those. [That story](agent-log.md#a-third-one-a-separate-reviewer-found-what-85-passing-tests-did-not).

## Years by chance

A story tests what somebody thought of. [walks.test.ts](../../tests/walks.test.ts) also plays what nobody did. A doctor or a hospital applies, signs, sells, buys back and changes an answer. Sources go wrong and get better. A coordinator settles what they like, and somebody decides too early. The numbers behind it come from a seed, so a walk goes the same way every time and on every computer.

The walk keeps its own notes, and after each step it compares them with what the app says:

- what was typed on the form
- which answers were yes on a form since the last approval, and are a no now
- which sales somebody has seen proof of since the newest signature
- whether an excluded owner still holds the file

Then everybody becomes honest and every source answers. Now the provider has to get in, and claims has to hear of it. If not, there is a dead end somewhere.

It also counts how often it gets to each of these cases, and fails if it hardly does. Otherwise it could be green because nothing ever happened.

Every run plays 24 walks. This plays 200 others of each kind:

```bash
WALK_FROM=100 WALK_MANY=200 npx vitest run tests/walks.test.ts
```

## Walking through it

```bash
npm run build
npm run walk
```

The other tests ask whether the rules are right. This one asks whether somebody can get there. It opens the finished site in Chrome, once as wide as a screen and once as narrow as a phone, and goes six ways:

- every page, for staff and for visitors
- a doctor who applies, sends one paper with a mistake and good copies of the rest, and then the plan, which asks every source
- a hospital, the same way
- a file that ends with a no, and the same person applying again
- a hospital that is turned down, and applies again with a new owner
- a full review, from the monthly check that opens it to three more years

A walk fails if it does not get to the end, if a page is wider than the screen, or if the browser reports an error. [The script](../../scripts/walk.ts) uses the Chrome that is installed and needs nothing else. No real AI is asked in this run. [A stand-in](../../scripts/stand-in.ts) answers in its place, so a walk costs nothing and goes the same way every time.

## Scoring the AI

```bash
npm run eval
```

Every sample document has a list of its true values. The script compares them with the recorded run and sorts the differences into four groups:

| Group | What it means |
|---|---|
| Left out | The document has it and the model did not say |
| Wrong, stopped | The quote check refused it. A person reads it |
| Wrong, got past | The dangerous one. A test fails if there are any |
| Right, refused | Costs a person a look |

For the scans, `npm run record` asks both AIs again, live, and prints each answer next to the true one. [The last result](../architecture/reading.md#what-two-readers-are-worth). `npm run lessons` measures [what a note from a person is worth](../architecture/learning.md#what-it-is-worth).

## Rules for new tests

1. **Write the test first and watch it fail** on the old code. A test that never failed might be testing nothing.
2. **Test the kind of mistake, not the one example.** The answers file builds its cases from every requirement, so a new requirement is covered the day it is added.
3. **Go around the app** when testing a database guard. Otherwise the app's own check hides whether the guard works.
4. **Add the break** to [break.ts](../../scripts/break.ts) in the same change as the safeguard.

## Checked by hand

- **What it looks like**, for every role, at desktop and phone width, before each release.
- **The application the way people use a browser:** two quick taps in the same place, the back button, no JavaScript, a job half typed when the other button is pressed, and a session that ends in the middle.
- **Two people at once**, and two senders for one email, on the hosted database. The test database takes one connection at a time and cannot show it.

