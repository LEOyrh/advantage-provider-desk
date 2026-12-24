# Coverage

You can try everything on this page in the sample files, unless a row says otherwise. Open them from the home page, and use the menu at the top right to switch between people.

## How information moves

```mermaid
%% Practitioners and organizations send applications, documents and rosters to the file. AI copies values from the documents. The app checks boards, registries and lists, and records dated results. Coordinators review items and resolve issues. The medical director or the committee decides. The directory and the claims system are updated after a decision, and the applicant is notified of requests and of the decision.
flowchart LR
  P[Doctor or nurse<br/>practitioner] -- application,<br/>documents, signature --> F[(Provider file)]
  O[Hospital, clinic or<br/>medical group] -- application, owners,<br/>roster of doctors --> F
  A[AI] -- values with their<br/>exact words --> F
  S[Boards, registries<br/>and lists] -- dated results --> F
  T[Coordinators] -- reviews<br/>and reasons --> F
  F -- evidence --> C[Medical director<br/>or committee]
  C -- decision<br/>and reason --> F
  F -- network status<br/>and start date --> M[Member directory<br/>and claims system]
  F -- requests<br/>and notices --> P
```

Organizations receive requests and notices too. Everything that enters the file is stored as a new row with its date and the person or source it came from, and existing rows are not overwritten.

## What the platform must do

| Goal | Where to see it | How it works |
|---|---|---|
| Practitioners can join faster | Apply from the home page. The application has eleven short parts, and each box is checked while you type | [Applying](product/applying.md) |
| Hospitals and clinics can join faster | Use the same page and apply as an organization. For a group that is already in the network, select its name on the network page and update its roster | [Hospitals and medical groups](product/organizations.md) |
| Staff verify facts with the source, and the app keeps the evidence | Open any item in any file to see the document, the result from the source and its date side by side | [Credentialing workflow](product/workflow.md) |
| AI reads documents, and the app shows what does not match | The **Read a scan** page, and the sample file of Renata Kessler-Boyd in the queue | [Reading documents](architecture/reading.md) |
| Staff can see the status of a file, ask each other questions, and decide | The queue, the **Issues** page, and the option to ask a colleague about an item | [Roles and permissions](product/roles.md) |
| Providers are monitored after approval | Switch to Ruth Adair, who works in compliance, and open **Monthly monitoring** | [After approval](product/workflow.md#after-approval) |
| Other systems are updated after a decision | The directory and claims page | [Directory and claims](architecture/feed.md) |

## What is built and what is missing

| Part | Available here | Not available yet |
|---|---|---|
| A page and a queue for each role | Six roles, each with its own work and its own limits | Staff sign-in. For now, staff pick a name from a menu |
| Profiles of people, organizations and places | The network page, which has a map by county. Select a name to open the profile | |
| Applications and checks | The whole process from the first question to the decision. You can also apply yourself and follow your own file | Real connections to boards and federal lists. Only the NPI registry is connected |
| Reading, matching and flagging | AI reads the documents, and the app compares the values with the sources. On the **Read a scan** page, two AI models from two companies read each page, including handwriting, and a text recognition tool reads it as well. When staff correct a value, they can write a note for the AI. After a second person approves it, [Claude Haiku 5.5 receives the note with similar pages](architecture/learning.md) | Uploading real documents. The site is public, so you can only use sample pages |
| Approval, later reviews and status | Approval by the medical director or the committee, monthly monitoring, and [recredentialing](product/reviews.md). The monthly run opens recredentialing six months before the due date | Decision letters. For now, the applicant gets a notice and an email that there is a decision |
| Evidence, connections and the log | Each decision keeps a copy of its evidence, with a hash that shows whether the copy has changed. The log shows who changed something and who opened a file | A connection to a real claims system. The one here is simulated |

## Who is responsible for what

- **AI may** copy a value from a document, with the words that show it.
- **A source must** confirm the license, the training, any board certification and the drug registrations, and whether the provider is on a federal list.
- **A person must** decide whether two records are the same person, what an issue means, and whether to approve or decline.

See [the full table and how the limits are enforced](product/ai.md).

## Individuals and facilities

An individual is asked about training, work and discipline. A facility is asked about its license, its inspections and its owners. The committee decides on every facility, and a medical group is reviewed through its doctors. See [the comparison](product/workflow.md#individuals-and-facilities).

## Handling problems

| Problem | Example | How it is resolved |
|---|---|---|
| The application is incomplete | Joel Marsh, or your own file | The plan requests the document, the applicant sends it, and a coordinator continues with the item |
| Two records disagree | Renata Kessler-Boyd | A person explains the difference, or the committee considers both records |
| A source does not respond | Owen Tillery | The source is checked again. If it still does not respond, two people verify the item manually, one after the other, and their results must match |
| The AI cannot read a page | The **Read a scan** page, with the blurred copy | Two AI models read the page separately. If they cannot confirm a value, a person reads the page and enters the value |
| The application was declined | Your own file | The provider can [apply again](product/applying.md#applying-again), and every check is repeated |
| Something changes after approval | Lena Hartwell | The app opens a new file, the claims system puts payments on hold, and the committee decides whether the provider stays in the network |
| The claims system does not receive an update | The directory and claims page, with the claims system turned off | The update is saved and sent again later. In the demo, that happens when someone saves a change or presses **Send again** |

See [everything that can fail and how to recover](architecture/failures.md).

## Design and reasoning

| Question | Page |
|---|---|
| How is it built, and why is it a single app? | [System overview](architecture/overview.md) |
| How is the data related? | [Data model](architecture/data-model.md) |
| Which choices did we make, and what are their drawbacks? | [Decisions](decisions.md), with the assumptions and what was left out |
| What should a plan build, and what should it buy? | [Build or buy](product/build-or-buy.md) |
| What does it cost to run? | [Running costs](version-2/costs.md) |
| Which rules does it follow, and how is that tested? | [Rule safeguards](reference/proof.md) |
| How was it developed? | [Changelog](changelog.md), and [the mistakes we made while building it](engineering/agent-log.md) |
