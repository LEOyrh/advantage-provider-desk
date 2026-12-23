# How a file moves

A file is one review of one provider: a first application, the three-year review, or something found between two reviews.

## From application to decision

```mermaid
%% An application is completed, checked with each source, reviewed by a person, and then decided by the medical director or the committee
flowchart TD
  A[Application arrives] --> B{Complete?}
  B -- no --> B1[Ask for what is missing<br/>within 10 days]
  B1 --> B
  B -- yes --> C[Ask each source<br/>start within 7 days]
  C --> D{Did it answer?}
  D -- no --> D1[Try again. Then two people<br/>check it by hand]
  D1 --> D
  D -- yes --> E[A person reviews<br/>each answer]
  E --> F{Any problem?}
  F -- no --> G[Medical director signs]
  F -- yes --> H[A person settles it]
  H -- still clean --> G
  H -- needs judgment --> K[Committee votes]
  G --> N[In the network. Checked<br/>every month, full review<br/>within 36 months]
  K -- approved --> N
  K -- declined --> X[Written reason and<br/>a check for bias]
  X -. they apply again .-> A
```

The day limits come from Oklahoma law, which the prototype treats as the plan's own target. [Why](../reference/rules.md#oklahomas-clock). If the monthly check finds something new, it goes back to a person for review, on a file that is open or a new one. After a no, [they can apply again](applying.md#applying-again).

## The state of one line

A file is a list of lines. Each line is one requirement for the person, for one of their locations, or for one of a facility's owners or staff. A doctor with two clinics has two license lines.

```mermaid
%% The states a line can be in, and what moves it from one to the next
stateDiagram-v2
  [*] --> Ask: paper missing
  Ask --> Waiting: asked
  Waiting --> Check: it arrives
  [*] --> Read: AI could not read it
  Read --> Check: a person read it
  [*] --> Check: paper in order
  Check --> Settle: problem found
  Check --> Confirm: checked by hand
  Confirm --> Review: a second person agrees
  Check --> Review: answer is fine
  Settle --> Colleague: question sent
  Colleague --> Settle: answered
  Settle --> Done: settled
  Settle --> Barred: cannot be approved
  Review --> Done: reviewed
  Done --> Check: check too old
```

| State | Whose turn | What it means |
|---|---|---|
| Ask the applicant | Coordinator | A paper is missing or no longer good |
| With the applicant | Applicant | They were asked and have not answered |
| Read | Coordinator | The AI could not read a value, or its quote does not show it |
| Check | Coordinator | The source has not been asked, did not answer, or answered badly |
| Confirm | Another coordinator | One person checked by hand, and a second has to do the same. Or both did, and they differ |
| Settle | Coordinator | Something is wrong and a person has to say what it means |
| With a colleague | Whoever was asked | A question about this line has no answer yet. Work that is still missing can go on |
| Review | Coordinator | The answer is fine and nobody has signed for it yet |
| Done | Nobody | All marks are there |
| Barred | Committee chair | A confirmed exclusion, or a license not in effect. The file can only be declined. If the board gives the license back before that, ask it again and the committee can weigh both answers |

A new paper stops at Read first if the AI could not read all of it. A line with no source, such as work history, skips Check.

None of these states is saved while a file is open. They are worked out from the evidence each time a page loads. [How](../architecture/rules-engine.md).

## Individuals and facilities

| | Practitioner | Facility, such as a hospital | Medical group |
|---|---|---|---|
| The question | Is this person qualified and in good standing? | Is this organization licensed, certified and inspected? | Is each of its people? |
| Core proof | License for each place they work, training, board certification, discipline, claims history | State license, Medicare agreement, accreditation or a recent survey, liability cover | One file for each doctor and nurse practitioner |
| Who else is checked | Nobody | Every owner on the form or in the profile, and staff without a file of their own | The same |
| Who decides | The medical director if clean, otherwise the committee | Always the committee | Nobody decides on the group as a whole. The committee gets anything found about it |
| Its own rule | A license is checked against each location, because a tribal health program can employ someone licensed in another state | If accreditation lapsed, a government survey from the last 36 months can stand in | Being on its list lets nobody see members |

[More about hospitals and medical groups](organizations.md).

## When things go wrong

| What happens | What the system does | What a person does |
|---|---|---|
| The application is incomplete | Lists what is missing and starts a 10-day clock | Asks the applicant for each one. Every request has a due date |
| Two records disagree | Raises a problem with both sides quoted | Explains it, or leaves it for the committee. The policy lists which problems allow which answer |
| A source does not answer | Counts it as no answer, never as a pass | Tries again. For a license or certificate, two people can check by hand, one after the other. [The steps](../architecture/failures.md#from-failed-to-passed) |
| Nobody on the file knows what to make of it | The line waits, and nothing can be signed | Asks a colleague by name. They have three days |
| A name is on an exclusion list | Calls it a possible match | Compares the Social Security number and records how. The number itself is refused |
| The evidence changes after a review | Reopens the line | Reviews it again |
| A check gets too old before the decision | Reopens the line | Asks the source again |

## After approval

- **At once** the provider is in the member directory, and claims pays them from that day. [What follows from what](../architecture/feed.md#what-follows-from-what).
- **Every month** someone presses one button, and the lists and boards are asked again about everyone in the network. The answers go through the same rules as a file. The prototype does not start it by itself.
- Something new goes onto the provider's open file, or opens one. A file opened this way goes to the committee, unless a source was only down and now answers cleanly. The provider has no page for such a file, so the app does not send them a question. The coordinator phones or writes, and puts what they said into the reason.
- What people already settled does not come back. A name that turned out to be someone else stays settled until the record changes.
- **Every 36 months**, or 12 if the signer chose a closer look, a full review is due. The monthly check opens it six months before, and the provider signs again. Training and work history are skipped, because they do not change. The plan's own quality and complaint record is added. [How the full review goes](reviews.md).
