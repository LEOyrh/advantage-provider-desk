# What it covers

Each job of a credentialing platform, where you can watch it here, and what is still missing.

Everything below works in the sample files, which you open from the home page. The menu at the top right switches who you are.

## Who hands what to whom

```mermaid
%% Practitioners and organizations send applications, papers and lists to the file. The file asks boards, registries and lists, and gets dated answers. Coordinators review and settle. The medical director or the committee decides. The directory and claims hear what follows, and the applicant hears what is needed and what was decided.
flowchart LR
  P[Doctor or nurse<br/>practitioner] -- application,<br/>papers, signature --> F[(The file)]
  O[Hospital, clinic or<br/>medical group] -- application, owners,<br/>list of its doctors --> F
  S[Boards, registries<br/>and lists] -- dated answers --> F
  T[Coordinators] -- reviews<br/>and reasons --> F
  F -- evidence --> C[Medical director<br/>or committee]
  C -- decision<br/>and reason --> F
  F -- who is in,<br/>and since when --> M[Member directory<br/>and claims]
  F -- requests<br/>and news --> P
```

Every arrow into the file is a new row with a day, and with the person or the source it came from. Nothing in the file is ever written over.

## The goals

| Goal | Watch it | How it works |
|---|---|---|
| A practitioner gets in faster | **Apply to join**. Eleven short parts, and each box is checked while you type | [Applying](product/applying.md) |
| So does a hospital or a clinic | The same page, as an organization. For a group that is in already, **Network**, then **Update the roster** | [Hospitals and medical groups](product/organizations.md) |
| Facts come from the source, and the proof stays | Any line of any file: the paper, the answer of the source and its day, side by side | [How a file moves](product/workflow.md) |
| AI reads, and shows what does not fit | **Read a scan**, and Renata Kessler-Boyd in the queue | [Reading documents](architecture/reading.md) |
| People see where a file stands, ask each other, and decide | The queue, **Problems**, and **Ask a colleague** on a line | [Roles and permissions](product/roles.md) |
| Somebody keeps looking after the approval | The monthly check, as Ruth Adair | [After approval](product/workflow.md#after-approval) |
| Other systems hear what was decided | **Directory and claims** | [Directory and claims](architecture/feed.md) |

## The parts

| Part | Here | Not here yet |
|---|---|---|
| A page and a queue for each role | Six roles, each with its own work and its own limits | Staff pick a name from a menu. They do not sign in |
| Profiles of people, organizations and places | **Network**, then a name | |
| Applications and checks | From the first question to the decision, also on a desk of your own | Boards and federal lists are simulated. The NPI registry is real |
| Reading, matching and flagging | Two AIs from two companies, handwriting included. A person's correction [teaches the first one](architecture/learning.md) | Your own uploads |
| Approval, later reviews and status | The medical director or the committee, the monthly check, and a [full review](product/reviews.md) that opens by itself every three years | Letters to providers |
| Proof, connections and the record | Each decision keeps its evidence, with a fingerprint. The log shows who did what and who looked | The claims system is a stand-in |

## Who may say what

- **AI may** copy a value out of a document, with the words that show it.
- **A source has to** confirm the license, the training, the certificates and the lists.
- **A person has to** say whether two records are the same person, what a problem means, and yes or no.

[The full table, and what holds the line](product/ai.md).

## People and institutions

A person is asked about training, work and discipline. An institution is asked about its license, its inspections and its owners. The committee decides about every facility, and a medical group is reviewed through its doctors. [Side by side](product/workflow.md#individuals-and-facilities).

## When something is not right

| What | Try it with | How it ends well |
|---|---|---|
| The application is incomplete | Joel Marsh, or your own file | The plan asks, the paper comes, and the line goes on |
| Two records disagree | Renata Kessler-Boyd | Somebody explains it, or the committee weighs both |
| A source does not answer | Owen Tillery | It is asked again. Then two people check by hand, one after the other, and have to find the same |
| The AI cannot read a page | **Read a scan**, with the bad copy | A second AI tries, then a person reads it. Their note helps with the next page |
| The answer was no | Your own file | They [apply again](product/applying.md#applying-again), and every check starts over |
| Something changes after a yes | Lena Hartwell | A file opens, claims holds the bills, and the committee decides |
| Claims does not hear of it | **Directory and claims**, with claims turned off | It is sent again until there is a receipt |

[Everything that can fail, and the way back](architecture/failures.md).

## Where the thinking is

| Question | Page |
|---|---|
| How is it built, and why so small? | [System overview](architecture/overview.md) |
| How do the data belong together? | [Data model](architecture/data-model.md) |
| What was chosen, and what did it cost? | [Decisions](decisions.md), with the assumptions and what was left out |
| What should a plan build, and what should it buy? | [Build or buy](product/build-or-buy.md) |
| What does it cost to run? | [What it costs to run](version-2/costs.md) |
| Which rules does it follow, and does it really? | [Proof for each rule](reference/proof.md) |
| How did it come about? | [Changelog](changelog.md), and [the mistakes on the way](engineering/agent-log.md) |
