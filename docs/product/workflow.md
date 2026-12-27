# Credentialing workflow

A file is one review of one provider. It can be a first application, a recredentialing, or a review of something found between two reviews.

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

The day limits come from an Oklahoma law. We do not know whether it applies to this plan, so the prototype uses the limits as the plan's own targets. See [the reason](../reference/rules.md#oklahoma-deadlines). If monthly monitoring finds something new, it goes back to a person for review, either on a file that is already open or on a new one. After a decline, [the provider can apply again](applying.md#applying-again).

## States of an item

A file is a list of items. Each item is one requirement for the person, for one of their locations, or for one of a facility's owners or staff. For example, a doctor with two clinics has two license items.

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

| State | Who acts next | What it means |
|---|---|---|
| Ask the applicant | Coordinator | A document is missing or no longer valid |
| With the applicant | Applicant | They were asked and have not responded |
| Read manually | Coordinator | The AI could not read a value, or its quote does not show it. If a question is missing from a form, the coordinator asks for a complete form instead |
| Check the source | Coordinator | The source has not been checked, did not respond, or returned a result with a problem |
| Second manual check | Another coordinator | One person verified the item manually, and a second person has to do the same. This state also applies when both did and their results differ |
| Resolve | Coordinator | There is an issue, and a person has to decide what it means |
| With a colleague | The colleague who was asked | A question about this item has not been answered yet. The item cannot be signed until then, but work on the rest of the file can continue |
| Review | Coordinator | The result is fine, but a person has not signed for it yet |
| Complete | No one | All steps are complete |
| Cannot be approved | Committee chair | A confirmed exclusion, or a license not in effect. The file can only be declined, unless this changes before the decision. If the board reinstates the license, a coordinator checks the board again. The committee then considers the old and the new result, and can approve the provider. An organization can also be approved after the excluded person has left it |

A new document stops at Read manually first if the AI could not read all of it. An item with no source, such as work history, skips Check the source.

Until a file is decided, the app does not store these states. It works them out from the evidence each time a page loads. See [how this works](../architecture/rules-engine.md).

## Individuals and facilities

| | Practitioner | Facility, such as a hospital | Medical group |
|---|---|---|---|
| The question | Is this person qualified and in good standing? | Is this organization licensed, certified and inspected? | Is each of its people qualified and in good standing? |
| Core evidence | License for each place they work, training, board certification, discipline, claims history | State license, Medicare agreement, accreditation or a recent survey, liability coverage | One file for each doctor and nurse practitioner |
| Who else is checked | No one | Every owner named in the application or already in the plan's records, and staff without a file of their own | The same |
| Who decides | The medical director, or the committee if there is an issue that needs it | Always the committee | The group itself needs no approval. If a check finds a problem with the group, the committee decides whether it can stay in the network |
| Special rule | A license is checked against each location, because a tribal health program can employ someone licensed in another state | If accreditation lapsed, a government survey from the last 36 months can replace it. If the Indian Health Service, a tribe or an urban Indian organization operates it, [a letter can replace the state license](../reference/rules.md#tribal-health-programs) | Being on the group's roster does not by itself allow a person to see members |

See [more about hospitals and medical groups](organizations.md).

## Handling problems

| What happens | What the system does | What a person does |
|---|---|---|
| The application is incomplete | Lists what is missing and starts a 10-day clock | Asks the applicant for each document. Every request has a due date |
| Two records disagree | Raises an issue that quotes both records | Explains the difference, or leaves it for the committee. The plan's policy says which kinds of issues a coordinator may explain |
| A source does not respond | Records that there was no response, and does not count it as a pass | Tries again. Two people can verify licenses, certificates, training, drug registrations and the Medicare agreement manually, one after the other. See [the steps](../architecture/failures.md#resolving-a-failed-item) |
| The people working on the file do not know how to interpret something | Keeps the item open, and it cannot be signed | Asks a colleague by name, who has three days to answer |
| A name is on an exclusion list | Reports a possible match | Compares the Social Security numbers outside the app and records how they did it. The app has no field for the number |
| The evidence changes after a review | Reopens the item | Reviews it again |
| A check expires before the decision | Reopens the item | Checks the source again |

## When the committee declines

A decline takes two signatures.

1. **The committee chair signs** the vote, the reason and its category, and names a second reviewer. This has to be another medical director or committee chair who did not work on the file.
2. **The second reviewer** gets a notice and finds the file at the top of their queue. They read what the chair signed and check it for discrimination. Then they confirm it, or send it back with a reason.

The decline is final on the day the second reviewer confirms it. A provider who was in the network leaves it that day, and the directory and the claims system are updated. The plan then has 10 days to send the written notice. Before the decline is final, the applicant and the person who invited them see only that the application is still being reviewed.

While the second review is open:

- Nobody can approve the file or sign another decline.
- The deadlines still apply, and the file stays in the list with its due date.
- The chair can withdraw the decline.
- If the evidence changes, the app cancels the decline and the file needs a new decision. The change can be a new document, a finding from monthly monitoring, or a check that has expired. It can also come from another file, for example when someone confirms there that the same person is on a federal list. The chair and the second reviewer both get a notice.

Once the chair has signed a decline, only the committee can approve or decline that provider. This is also true after the decline was sent back, withdrawn or canceled, so that a medical director cannot undo the committee's vote alone.

Declines from before version 0.20.0 have no signature from the second reviewer, because the app did not ask for one yet. Their page names the reviewer the chair chose, and says that a signature was not required at the time.

## After approval

- **Immediately after approval,** the provider is in the member directory, and the claims system pays them from that day. See [what each decision changes](../architecture/feed.md#effects-of-each-event).
- **Every month,** a person presses one button, and the lists and boards are checked again for everyone in the network. The results go through the same rules as a file. The prototype does not start this automatically.
- A new finding is added to the provider's open file, or opens a new one. The committee decides on a file opened this way. Monitoring also opens a file when a source does not respond. If that source later reports no problem, the medical director can approve the file, unless it is about a facility.
- The provider cannot see a file that monitoring opened, so the app does not send them any questions. The coordinator calls or writes instead, and adds the provider's answer to the explanation when resolving the issue.
- Issues that were already resolved are not raised again. For example, a name that turned out to be someone else stays resolved until the record changes.
- **Every 36 months**, or every 12 if the signer chose closer monitoring, recredentialing is due. Monthly monitoring opens the file six months before, and the provider signs again. Training and work history are skipped because they do not change. The plan's own quality and complaint record is added. See [how recredentialing works](reviews.md).
