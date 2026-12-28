# Coverage

This page shows what the app does, where you can see it in the demo, and what is still missing. When you open the demo from the home page, you get your own copy, so you can change anything. Use the menu at the top right to switch between people.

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

The app keeps everything that is added to a file, with the date and the person or source it came from. Nothing is overwritten, so you can always look up what the plan knew at the time.

## What the app must do

| Goal | Where to see it | Read more |
|---|---|---|
| Doctors and nurse practitioners can apply online | Apply from the home page. The application has eleven short parts, and the app points out mistakes while you fill it in | [Applying](product/applying.md) |
| Hospitals and clinics can apply online, and staff can update their rosters | Apply as an organization on the same page. To update a roster, which is the list of people who work there, switch to Nora Pell and open the page of a medical group in the network | [Hospitals and medical groups](product/organizations.md) |
| Staff check facts with the source, and the app keeps the evidence | Open a doctor's file and choose the license. You see the document next to the licensing board's result and its date. The board results are simulated | [Credentialing workflow](product/workflow.md) |
| AI reads documents, and the app shows what doesn't match | Open **Read a scan**, or the file of Renata Kessler-Boyd in the work queue | [Reading documents](architecture/reading.md) |
| AI, sources and people each do a different step | Open any file. Each item has the steps Read, Verified and Reviewed, and you can see which ones are done | [Use of AI](product/ai.md) |
| Individuals and facilities are reviewed differently | Compare the files of Renata Kessler-Boyd and Persimmon Creek Hospital | [The comparison](product/workflow.md#individuals-and-facilities) |
| Staff can see where each file stands, ask each other questions, and decide | Open **Work queue** and **Issues** in the menu at the top. Inside a file, a coordinator can ask a colleague about an item | [Roles and permissions](product/roles.md) |
| Providers are checked again after approval | Switch to Ruth Adair, who works in compliance, open **Monthly monitoring** and choose **Run now** | [After approval](product/workflow.md#after-approval) |
| Other systems are updated when a provider's status changes | Open **Directory and claims** | [Directory and claims](architecture/feed.md) |
| A tribal program that pays for outside care can see whom it may not pay | On the same page, choose **Open PRC claims**. The claims are samples, and there's no connection to a real program | [PRC claims](architecture/prc.md) |

## What is built and what is missing

| Part | Built | Still missing |
|---|---|---|
| A page and a work queue for each role | Six roles. Each one sees its own work and can only do what its job allows | Staff sign-in. For now, you pick a staff member from a menu |
| Profiles of people, organizations and places | The network page, which has a map by county. Select a name to open the profile | A login for organizations in the network. Today a coordinator enters the roster they send |
| Applications and checks | The whole process from the first question to the decision. You can also apply as a sample doctor or hospital and follow your own file | Real connections to boards and federal lists. Only the NPI registry is connected |
| Reading documents and finding differences | AI reads the documents, and the app compares the values with the sources. **Read a scan** shows how it handles poor scans and handwriting. Staff can also write [notes that help the AI with similar pages](architecture/learning.md) | Uploading real documents. The site is public, so you can only use sample pages |
| Approval and later reviews | The medical director or the committee decides. After that, monthly monitoring looks for new problems. It also starts a provider's [recredentialing](product/reviews.md) six months before it is due | Decision letters. The applicant only gets a notice and an email saying that a decision was made |
| Updates to other systems | The member directory and a simulated claims system are updated after a decision or a new roster. If a source reports something serious, such as a suspended license, payments are put on hold and the provider is removed from the directory | A connection to the claims system that the plan already uses. This app wouldn't replace it |
| Evidence and the log | Each decision keeps a copy of its evidence. A [fingerprint](reference/glossary.md) of that copy shows whether anything was changed later. The log shows who changed something and who opened a file | Keeping the records for ten years, as Medicare requires |

## Handling problems

| Problem | Where to see it | What happens |
|---|---|---|
| The application is incomplete | Joel Marsh, or your own application | A coordinator asks for the missing document, and the applicant sends it. Then the coordinator continues with that item |
| Two records disagree | Renata Kessler-Boyd | Depending on the issue, a coordinator explains the difference, or the committee looks at both records |
| A source doesn't respond | Owen Tillery | A coordinator checks the source again. If the licensing board still doesn't respond, two people verify the license manually, one after the other, and their results must match |
| A page is hard to read | **Read a scan**, with the blurred copy | Text recognition software looks for each value that the AI copied. If the software can't find a value on the page, a second AI model reads that value too. A coordinator then looks at the page and confirms or corrects the value |
| The application is declined | Your own application | The provider can [apply again](product/applying.md#applying-again). Every source is then checked again, and a coordinator reviews every item again |
| A license is suspended after approval | Lena Hartwell | Monthly monitoring finds the suspension. The app tells the claims system right away to hold payments, and a new review appears in the work queue. The committee then decides whether the provider stays in the network |
| The claims system doesn't receive an update | **Directory and claims**, after you turn the claims system off | The app keeps the update and sends it later. In the demo, that happens when someone saves a change or presses **Send again** |

See [everything that can fail and how to recover](architecture/failures.md).

## Design and reasoning

| Question | Page |
|---|---|
| How is it built, and why is it a single app? | [System overview](architecture/overview.md) |
| What does the app store, and how does it fit together? | [Data model](architecture/data-model.md) |
| Which choices did we make, and what are their downsides? | [Decisions](decisions.md), with the assumptions and what was left out |
| What should a plan build, and what should it buy? | [Build or buy](product/build-or-buy.md) |
| What does it cost to run? | [Running costs](version-2/costs.md) |
| Which rules does it follow, and how is that tested? | [Rule safeguards](reference/proof.md) |
| How was it developed? | [Changelog](changelog.md), and [the mistakes we made while building it](engineering/agent-log.md) |
