# Recredentialing

Recredentialing is the full review of a provider who is already in the network. Medicare requires a plan to review every provider again [at least every three years](https://www.ecfr.gov/current/title-42/section-422.204), with updated information, a new signature and every check repeated. Between these reviews, [monthly monitoring](workflow.md#after-approval) looks for new problems.

```mermaid
%% Monthly monitoring opens a review six months before the last one expires. The provider signs, the sources are checked again, and the plan decides. If the provider does not finish, only the committee can end their place in the network
flowchart TD
  A[Monthly monitoring: the last review<br/>expires within six months] --> B[A file opens, with the documents<br/>from last time if there are any]
  B --> C[The provider reads what we have,<br/>answers the questions and signs]
  C --> D[Missing documents are received, and<br/>every source is checked again]
  D --> E{Any issue?}
  E -- no --> F[Medical director signs]
  E -- yes --> G[Committee votes]
  F --> H[Three more years]
  G -- approved --> H
  G -- declined --> X[Their place ends]
  B -. "the due date passes, and something<br/>we requested is late" .-> U[The chair is notified]
  U -. they still finish .-> C
  U -- the committee ends it --> X
```

The provider stays in the network and is paid during the review.

## When it opens

| What | When | Why |
|---|---|---|
| The file opens | At the first monthly monitoring run in the 180 days before the last review expires | This leaves time for documents, sources and a committee |
| The provider has to sign | 90 days before the last review expires. If that is less than two weeks away, they get two weeks | The other three months are for the plan. A signature is valid for [120 days, or 180 from an organization](../reference/rules.md) |
| It has to be decided | By the day the last review expires | The rule allows no more than three years |

Other plans start at about the same time. One writes to its providers [six months before, and again three months before](https://sunshinehealth.com/newsroom/caqh.html).

If a provider has another file open, recredentialing waits. It starts at the first monthly monitoring run after that file is closed. The **Monthly monitoring** page lists who is due soon, and what each of them is waiting for.

## What the provider does

The provider completes one page:

1. **Read what the plan has:** name, number, profession, specialty and places, or the places and owners of an organization. The provider does not type this again, but if something is out of date, they write what has changed. An organization also corrects the share of each owner there, and adds new ones.
2. **Answer the questions again.** There are seven for a doctor or nurse practitioner and two for an organization, plus the name of the officer who signs. The old answers are not reused, because a "no" from three years ago may no longer be true. If an answer was yes on any form since the last approval and is now no, the committee reads both.
3. **Sign,** as on [the first application](applying.md#signing). While an answer is missing, the button does not send anything and goes to the first missing answer instead.

The form does not ask about school or earlier jobs again, because they do not change.

[Applying again](applying.md#applying-again) after a decline uses the same form.

If the provider applied on this site, their documents from last time are already on the file. The ones that have expired are requested again.

## What the plan does

The file works like any other, with three differences:

- **A result from a source counts immediately.** On a first application, the app waits for a readable copy of the license before it looks at the board's result. In recredentialing the plan is already paying this person. If the board has suspended them, that is shown first on the file, whether or not it is signed, and the committee can act on it the same day.
- **Reported changes need a response.** Whatever the provider wrote is shown as an issue on the first item. A coordinator records what was done about it, or leaves it for the committee. An owner who has sold [stays on the file](applying.md#applying-again) until someone has seen proof.
- **New findings from monthly monitoring are added to this file** while it is open, instead of opening another.

## Unfinished reviews

Some plans end a contract automatically on the due date. For example, [one manual says](https://www.ambetterhealth.com/content/dam/centene/ambetter-of-oklahoma/pdf/2027-ok-provider-manual.pdf) that a provider whose review is not complete by the due date is no longer in the network. This app does not do that. Ending a provider's place because a form is late takes doctors away from their patients, so a person should make that decision.

When the due date has passed, and something the provider was asked for in time is still missing:

- The committee chair is notified once.
- The chair can remove the provider from the network, with a vote and a written reason. As for every decline, [a second reviewer has to confirm it](workflow.md#when-the-committee-declines). The chair cannot approve the provider at this point, and the only reason they can give for the removal is that the review was not finished.
- If the chair takes no action, nothing changes. The provider can still sign, and the file continues. This is also possible while the second review is open, and the app then cancels the decline.

**Signing once more.** If the signature expires before the plan decides, the page asks the provider to sign again. The new form also shows what the provider signed before, so the committee can read both, and both are kept. A yes on either one goes to the committee. The provider gets at least two weeks to sign. If they have not signed by then and the review is past its due date, the chair can end their place in the network, just as when a document is missing.

**Delays by the plan.** If the provider has sent everything and the plan is late, the chair cannot end their place. The chair also cannot do this if the plan never asked for the missing item, or if the provider still has time to send it. The database rejects such a decision even if the app would allow it.

**When a review is unfinished, a provider can only lose their place over something the plan asked them to send.** This can be a document or a new signature. If the plan only asked why the name on a license is different, they cannot lose their place because another document is missing. A request for a clearer copy or a complete form counts as a request for a document, so a coordinator should try to read what was sent before asking for a clearer copy. The app does not check whether they did.

**A request for an explanation covers every open question the provider can explain about that item.** For example, a provider may have to explain several gaps in a work history, or both a new address and a yes to a disclosure question. The provider sees the request until they answer it or all of these questions are resolved. One letter counts as the answer to the whole request, so the coordinator should list every question that needs an answer. Sometimes the app cannot tell whether an issue is resolved, for example because the last result from a source has expired. In that case, a request without an answer stays open until there is a new result.

## Not built yet

- **A letter 60 days before.** Medicare requires [60 days of written notice](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/mc86c06.pdf) before a plan ends a contract without cause. The app shows its own notice and does not send a letter.
- **Changing a name, a place or who operates a facility from the form.** The provider writes what has changed, and a person at the plan has to act on it. Until then, the app uses the operator from the first application to decide whether it can accept [a letter instead of a license](../reference/rules.md#tribal-health-programs). Only the owners are updated automatically, when the committee approves the file.
- **The review of a medical group's contract.** A group has no file here. The app shows when the contract is due for review.
- **An automatic schedule.** Someone presses the button once a month, and the reviews open with it.
- **Closing a first application that is never finished.** The process above applies only to a provider who is already in the network.
