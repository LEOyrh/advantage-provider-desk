# Coverage

You can try the features on this page in the demo, apart from the ones listed as still missing. When you open the demo from the home page, you get your own copy, so you can change anything. Use the menu at the top right to switch between people.

## How information moves

```mermaid
%% Doctors, nurse practitioners, hospitals and clinics send an application, documents and a signature. Hospitals and medical groups send a roster of their staff. AI copies values from the documents. Boards, registries and lists return dated results. Coordinators review items and resolve issues. The medical director or the committee decides. The directory and the claims system receive the network status and start date of each provider, and the applicant is notified of requests and of the decision.
flowchart LR
  P[Doctors, nurse practitioners,<br/>hospitals and clinics] -- application,<br/>documents, signature --> F[(Provider files)]
  G[Hospitals and<br/>medical groups] -- roster of<br/>their staff --> F
  A[AI] -- values with their<br/>exact words --> F
  S[Boards, registries<br/>and lists] -- dated results --> F
  T[Coordinators] -- reviews<br/>and reasons --> F
  F -- evidence --> C[Medical director<br/>or committee]
  C -- decision<br/>and reason --> F
  F -- network status<br/>and start date --> M[Member directory<br/>and claims system]
  F -- requests<br/>and notices --> P
```

Everything that enters a file is stored as a new row, with its date and the person or source it came from, and existing rows aren't overwritten.

## What the app must do

| Goal | Where to see it | Read more |
|---|---|---|
| Practitioners can apply online | Apply from the home page. The application has eleven short parts, and the app points out mistakes while you fill it in | [Applying](product/applying.md) |
| Hospitals and clinics can apply online, and staff can update their rosters | Apply as an organization on the same page. For a medical group in the network, open its page as Nora Pell, a coordinator, and update its roster | [Hospitals and medical groups](product/organizations.md) |
| Staff verify facts with the source, and the app keeps the evidence | Open the license in a doctor's file to see the document next to the licensing board's result and its date. The board results are simulated | [Credentialing workflow](product/workflow.md) |
| AI reads documents, and the app shows what doesn't match | The **Read a scan** page, and the file of Renata Kessler-Boyd in the queue | [Reading documents](architecture/reading.md) |
| AI, sources and people do separate steps | Any file. Each item shows which of the steps Read, Verified and Reviewed are done | [Use of AI](product/ai.md) |
| Individuals and facilities are reviewed differently | The files of Renata Kessler-Boyd and Persimmon Creek Hospital | [The comparison](product/workflow.md#individuals-and-facilities) |
| Staff can see the status of a file, ask each other questions, and decide | The queue, the **Issues** page, and the option to ask a colleague about an item | [Roles and permissions](product/roles.md) |
| Providers are monitored after approval | Switch to Ruth Adair, who works in compliance, and open **Monthly monitoring** | [After approval](product/workflow.md#after-approval) |
| Other systems are updated when a provider's status changes | The **Directory and claims** page | [Directory and claims](architecture/feed.md) |

## What is built and what is missing

| Part | Built | Still missing |
|---|---|---|
| A page and a queue for each role | Six roles, each with its own work and its own limits | Staff sign-in. For now, you pick a staff member from a menu |
| Profiles of people, organizations and places | The network page, which has a map by county. Select a name to open the profile | A login for organizations in the network. For now, a coordinator enters the roster they send |
| Applications and checks | The whole process from the first question to the decision. You can also apply as a sample doctor or hospital and follow that file | Real connections to boards and federal lists. Only the NPI registry is connected |
| Reading, matching and flagging | AI reads the documents, and the app compares the values with the sources. The **Read a scan** page shows how it handles poor scans and handwriting. Staff can write [notes that the AI receives with similar pages](architecture/learning.md) | Uploading real documents. The site is public, so you can only use sample pages |
| Approval and later reviews | Approval by the medical director or the committee, and monthly monitoring, which also starts a provider's [recredentialing](product/reviews.md) six months before it is due | Decision letters. For now, the applicant gets a notice and an email saying that a decision was made |
| Updates to other systems | The member directory and a simulated claims system are updated after a decision or a new roster. They are also updated when a source reports something serious, such as a suspended license, and payments are then put on hold | A connection to the claims system that the plan already uses. This app would not replace it |
| Evidence and the log | Each decision keeps a copy of its evidence, with a [fingerprint](reference/glossary.md) that shows whether the copy has changed. The log shows who changed something and who opened a file | Keeping the records for ten years, as Medicare requires |

## Handling problems

| Problem | Example | How it is resolved |
|---|---|---|
| The application is incomplete | Joel Marsh, or the file from your own application | A coordinator requests the document, the applicant sends it, and the coordinator continues with the item |
| Two records disagree | Renata Kessler-Boyd | Depending on the issue, a coordinator explains the difference or the committee considers both records |
| A source doesn't respond | Owen Tillery | A coordinator checks the source again. If the licensing board still doesn't respond, two people verify the license manually, one after the other, and their results must match |
| A page is hard to read | The **Read a scan** page, with the blurred copy | Text recognition checks the page for each value that the AI copied. If a value can't be found, a second AI model reads the page. A coordinator then looks at the page and confirms or corrects the value |
| The application is declined | The file from your own application | The provider can [apply again](product/applying.md#applying-again). Every source is then checked again, and a coordinator reviews every item again |
| A license is suspended after approval | Lena Hartwell | Monthly monitoring finds the suspension and opens a new review of the provider, which appears in the work queue. The app immediately tells the claims system to hold payments. The committee then decides whether the provider stays in the network |
| The claims system doesn't receive an update | The **Directory and claims** page, with the claims system turned off | The app saves the update and sends it again later. In the demo, that happens when someone saves a change or presses **Send again** |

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
