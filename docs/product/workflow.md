# Credentialing workflow

Each time the plan reviews a provider, the app opens a file. That happens when someone applies, when recredentialing is due, or when something has to be reviewed in between.

## From application to decision

```mermaid
%% An application is completed, verified with each source, reviewed by a person, and then decided by the medical director or the committee
flowchart TD
  A[Application received] --> B{Complete?}
  B -- no --> B1[Request what is missing<br/>within 10 days]
  B1 --> B
  B -- yes --> C[Check each source<br/>start within 7 days]
  C --> D{Did it respond?}
  D -- no --> D1[Try again. Then two people<br/>verify manually]
  D1 --> D
  D -- yes --> E[A person reviews<br/>each result]
  E --> F{Any issue?}
  F -- no --> G[Medical director signs]
  F -- yes --> H[A person resolves it]
  H -- nothing for<br/>the committee --> G
  H -- needs the<br/>committee --> K[Committee votes]
  G --> N[In the network. Monitored<br/>every month, recredentialed<br/>within 36 months]
  K -- approved --> N
  K -- declined --> S{A second reviewer checks<br/>for discrimination}
  S -- sent back --> K
  S -- confirmed --> X[Final. The provider gets<br/>a written reason and<br/>can apply again]
```

The limits of 10 and 7 days come from an Oklahoma law. It may not apply to a Medicare Advantage plan, so we use them as targets that the plan sets for itself ([why](../reference/rules.md#oklahoma-deadlines)). After a decline, the provider can [apply again](applying.md#applying-again).

## The status of each item

A file is a list of items that have to be checked, such as the license, the training and the insurance. Some items appear more than once. For example, a doctor with two clinics has a license item for each clinic, and a hospital has an item for each of its owners.

```mermaid
%% The states an item can be in, and what moves it from one state to the next
stateDiagram-v2
  state "Ask the applicant" as Ask
  state "With the applicant" as Waiting
  state "Read manually" as Read
  state "Check the source" as Check
  state "Second manual check" as Confirm
  state "Resolve" as Settle
  state "With a colleague" as Colleague
  state "Complete" as Done
  state "Cannot be approved" as Barred
  [*] --> Ask: document missing
  Ask --> Waiting: requested
  Waiting --> Check: document received
  [*] --> Read: AI could not read it
  Read --> Check: a person read it
  [*] --> Check: document in order
  Check --> Settle: issue found
  Check --> Confirm: verified manually
  Confirm --> Review: a second person agrees
  Check --> Review: result is fine
  Settle --> Colleague: question sent
  Colleague --> Settle: answered
  Settle --> Done: resolved
  Settle --> Barred: cannot be approved
  Review --> Done: reviewed
  Done --> Check: check too old
```

| Status | Who acts next | What it means |
|---|---|---|
| Ask the applicant | Coordinator | A document is missing or no longer valid |
| With the applicant | Applicant | The plan asked for something, and the applicant hasn't sent it yet |
| Read manually | Coordinator | The AI couldn't read a value, or it copied a line that doesn't show the value. If a question is missing from a form, the coordinator asks for a complete form instead |
| Check the source | Coordinator | The source hasn't been checked yet, didn't respond, or returned a result with a problem |
| Second manual check | Another coordinator | One person verified the item manually, and a second person has to do the same check. If their results differ, one of them checks again |
| Resolve | Coordinator | There is an issue, and a person has to decide what it means |
| With a colleague | The colleague who was asked | A coordinator asked a question about this item. Nobody can sign the item until the question is answered, but work on the rest of the file can continue |
| Review | Coordinator | The result is fine, and a person still has to look at it and sign |
| Complete | No one | All steps are done |
| Cannot be approved | Committee chair | Someone confirmed that the provider is on an exclusion list, or a license or Medicare agreement isn't in effect. The committee can only decline, unless that changes before the decision |

There are two ways out of "Cannot be approved". If the board reinstates the license, a coordinator checks the board again, and the committee can approve the provider after looking at both results. If the problem is an excluded person at an organization, the committee can approve it after that person has left.

If the AI couldn't read all of a new document, the item starts at "Read manually". An item without an outside source, such as work history, skips "Check the source".

Until a file is decided, the app doesn't store the status. It looks at the evidence each time a page loads and works it out. See [how this works](../architecture/rules-engine.md).

## Individuals and facilities

| | Doctor or nurse practitioner | Facility, such as a hospital | Medical group |
|---|---|---|---|
| The question | Is this person qualified and in good standing? | Is this organization licensed, certified and inspected? | Is each of its people qualified and in good standing? |
| What is checked | License for each place they work, training, board certification, discipline, malpractice claims | State license, Medicare agreement, accreditation or a recent survey, liability insurance | One file for each doctor and nurse practitioner |
| Who else is checked against the federal exclusion list | No one | Every owner named in the application or already in the plan's records, and staff without a file of their own | The group's owners, and staff without a file of their own |
| Who decides | The medical director, or the committee if there is an issue that needs it | Always the committee | The group itself needs no approval. If a check finds a problem with the group, the committee decides whether it can stay in the network |
| Special rule | If a tribal health program employs them, a license from any state can be enough for that job. For any other job, the app asks for a license from the state where they work. That's why it checks the license for each place | If the accreditation has expired, a government survey from the last 36 months can replace it. If the Indian Health Service, a tribe or an urban Indian organization runs the facility, [a letter can replace the state license](../reference/rules.md#tribal-health-programs) | Being on the group's roster doesn't by itself allow a person to see members |

See [more about hospitals and medical groups](organizations.md).

## Handling problems

| What happens | What the app does | What a person does |
|---|---|---|
| The application is incomplete | Lists what is missing. The plan has 10 days to tell the applicant | A coordinator asks for each document. The app gives the applicant 14 days to send it |
| Two records disagree | Shows an issue with both records | A coordinator explains the difference or leaves it to the committee. The plan's policy says which issues a coordinator can explain |
| A source doesn't respond | Records that there was no response, and keeps the item open | A coordinator tries again. Two people can also verify licenses, certificates, training, drug registrations and the Medicare agreement manually, one after the other. See [the steps](../architecture/failures.md#resolving-a-failed-item) |
| A coordinator isn't sure what something means | Keeps the item open until the question is answered | The coordinator asks one colleague by name, who has three days to answer |
| A name is on an exclusion list | Shows a possible match | A coordinator compares the Social Security numbers outside the app and records how they did it. The app has no field for the number |
| The evidence changes after a review | Opens the item again | A coordinator reviews it again |
| A check expires before the decision | Opens the item again | A coordinator checks the source again |

## When the committee declines

A decline takes two signatures.

1. **The committee chair signs** the vote, the reason and its category, and names a second reviewer. This has to be another medical director or committee chair who didn't work on the file.
2. **The second reviewer** gets a notice and finds the file at the top of their queue. They read the reason and check that it isn't discrimination. Then they confirm the decline, or send it back with a reason.

The decline is final on the day the second reviewer confirms it. A provider who was in the network leaves it that day, and the directory and the claims system are updated. The plan then has 10 days to send the written notice. Until the decline is final, the applicant and the person who invited them only see that the application is still being reviewed.

While the second review is open:

- Nobody can approve the file or sign another decline.
- The deadlines still apply, and the file stays in the list with its due date.
- The chair can withdraw the decline.
- If the evidence changes, the app cancels the decline and notifies the chair and the second reviewer. The file then needs a new decision. The evidence changes when someone adds a document, a check expires or monthly monitoring finds something. It also changes when someone confirms on another file that the same person is on a federal list.

Once the committee chair has signed a decline, only the committee can approve or decline the provider on that file. If the second reviewer sends the decline back, the chair withdraws it, or the app cancels it because the evidence changed, the committee has to vote again. Otherwise, a medical director could approve someone the committee has just voted to decline.

## After approval

- **Right after approval,** members can find the provider in the directory, and the claims system pays them from that day. See [what each decision changes](../architecture/feed.md#effects-of-each-event).
- **Every month,** someone at the plan opens **Monthly monitoring** and presses **Run now**. The app then checks the lists and boards again for everyone in the network. The prototype doesn't start this by itself.
- **If monitoring finds a problem,** the app adds it to the provider's open file. If there is no open file, the app opens a new one, and the committee decides on it. The app also opens a file when a source doesn't respond. If that source later reports no problem, the medical director can approve the file, unless it is about a facility.
- **If monitoring opened a file because of a problem, the app can't send the provider a request.** Providers see requests on the page for their application or recredentialing, and they answer them there. This file has no such page, so nobody would see the request. If the coordinator needs an explanation, they call or write to the provider and record the answer when they resolve the issue.
- **Monthly monitoring doesn't raise the same issue twice** if a coordinator has recorded that a name on a list belongs to someone else, or if the plan approved the provider knowing about the issue. For example, the exclusion list has a James Calloway who was born in 1961. A coordinator compares the Social Security numbers and records that he isn't the James Calloway in the plan's network, who was born in 1978. The same entry is still on the list next month, but the app doesn't ask about it again. If another James Calloway is added to the list, a coordinator has to compare that one too.
- **Every 36 months,** the provider goes through recredentialing. The person who approves can also choose 12 months to watch someone more closely. Monthly monitoring opens the file six months before, and the provider signs again. Training and work history aren't checked again, because they don't change. The plan adds its own record of quality and complaints. See [how recredentialing works](reviews.md).
