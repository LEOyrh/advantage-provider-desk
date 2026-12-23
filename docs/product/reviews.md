# The full review

A place in the network is not for life. Medicare wants a plan to look at everybody again [at least every three years](https://www.ecfr.gov/current/title-42/section-422.204), with updated information, a new signature and every check done again. The [monthly check](workflow.md#after-approval) watches for bad news in between. This is the other half.

```mermaid
%% The monthly check opens a review six months before the last one runs out. The provider signs, the sources are asked again, and somebody decides. If the provider never finishes, only the committee can end their place
flowchart TD
  A[Monthly check: the last review<br/>runs out within six months] --> B[A file opens, with the papers<br/>from last time if there are any]
  B --> C[The provider reads what we have,<br/>answers the questions and signs]
  C --> D[Missing papers come in, and<br/>every source is asked again]
  D --> E{Any problem?}
  E -- no --> F[Medical director signs]
  E -- yes --> G[Committee votes]
  F --> H[Three more years]
  G -- approved --> H
  G -- declined --> X[Their place ends]
  B -. "the day comes, and something<br/>we asked for is late" .-> U[The chair is told]
  U -. they still finish .-> C
  U -- the committee ends it --> X
```

They stay in the network and get paid all the while.

## When it opens

| What | When | Why |
|---|---|---|
| The file opens | With the first monthly check in the last 180 days | That leaves time for papers, sources and a committee |
| They are asked to sign | By 90 days before the last day, and never less than two weeks from now | The other three months are for the plan. A signature is good for [120 days, or 180 from an organization](../reference/rules.md) |
| It has to be decided | By the day the last one runs out | The rule says three years, not three years and a bit |

Other plans start at about the same time. One writes to its providers [six months before, and again at three](https://sunshinehealth.com/newsroom/caqh.html).

Whoever has another file open waits. The next monthly check after that one is closed opens theirs. The **Monthly check** page lists who is coming up, and what each of them waits for.

## What the provider does

One page:

1. **Read what the plan has:** name, number, profession, specialty and places. For an organization, its places and owners. Nobody types it again. If something is out of date, they write what has changed. An organization also corrects the share of each owner there, and adds new ones.
2. **Answer the questions again.** Seven for a doctor or nurse practitioner, two for an organization, plus the name of the officer who signs. These are asked fresh, because an old "no" is worth nothing three years later. If an answer was yes on any form since the last approval and is a no now, the committee reads both.
3. **Sign,** as on [the first application](applying.md#signing). The button does not send anything while an answer is missing. It goes to the first one instead.

Nobody asks about school or earlier jobs a second time. They do not change.

[Applying again](applying.md#applying-again) after a no uses the same form.

If they applied on this site, their papers from last time are already on the file. The ones that have run out are asked for again.

## What the plan does

It is a file like any other, with three differences:

- **What a source says counts at once.** On a first application, the app waits for a readable copy of the license before it looks at the board's answer. Here the plan is already paying this person. If the board has suspended them, that is the first thing on the file, signed or not, and the committee can act on it the same day.
- **What has changed needs an answer.** Whatever they wrote shows up as a problem on the first line. A coordinator says what was done about it, or leaves it for the committee. An owner who has sold [stays on the file](applying.md#applying-again) until somebody has seen proof.
- **What the monthly check finds goes onto this file** while it is open, instead of opening another.

## If they never finish

Some plans end a contract by themselves when the day comes. [One manual says so](https://www.ambetterhealth.com/content/dam/centene/ambetter-of-oklahoma/pdf/2027-ok-provider-manual.pdf): not complete by the due date, no longer in the network. This app does not. A program that takes doctors away from their patients because a form is late should have a person in front of it.

So when the day has come, and something they were asked for in time is still missing:

- The committee chair is told, once.
- The chair can end their place, with a vote, a written reason and a second reviewer, like every decline. "The full review was not finished" is the only reason that can be given, and approving is not possible.
- Nothing happens if nobody does anything. The provider can still sign, and the file goes on.

**Signing once more.** If the plan takes so long that a decision can no longer rest on the signature, the page asks for another one. What they signed before is printed under it, so the committee can read both, and both stay. A yes on either one goes to the committee. They get at least two weeks to sign. If those have passed, and the last day of the review too, the missing signature counts like anything else they never sent.

**A slow plan is not their fault.** If they have sent everything and the plan is late, the chair cannot end anything. That holds too when the plan never asked, or when the day it gave them has not passed yet. The database refuses such a decision even if the app would let it through.

**A question counts only for what it was about.** Nobody loses their place over a paper because they were asked about a name. One question can be about two things, such as a move and a yes on the form. Then they see it until both are settled, even if its words are only about the first. All gaps in a work history are one question. If a source leaves something out, the question stays until there is a full answer. Asking for a clear copy counts as asking for a paper, so a coordinator should try to read the first one before. The app does not check that.

## What is missing

- **A letter 60 days before.** Medicare wants [60 days of written notice](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/mc86c06.pdf) before a plan ends a contract without cause. The app shows its own notice and sends no letter.
- **Changing a name or a place from the form.** They write what has changed, and a person takes care of it. Only the owners change with the approval.
- **The review of a medical group's contract.** A group has no file here. The app shows when the contract is due for a look.
- **Its own clock.** Somebody presses the button once a month, and the reviews open with it.
- **Closing a first application that nobody finishes.** This is only for somebody who has a place to lose.
