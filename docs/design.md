# Design

Countersign is a prototype credentialing desk for a Medicare Advantage plan. This page was written before the code as the plan for it, and updated to match what was built. The rules it applies, with sources, are in [regulations.md](regulations.md). The choices and what they cost are in [decisions.md](decisions.md).

## The problem

A plan may only put a provider in its network after checking that they hold the licenses they claim and are allowed to be paid by Medicare. The facts arrive as applications, certificates and board web pages. Staff retype them, compare them by eye, and chase what is missing. When an auditor asks two years later why a provider was approved, the answer is spread across inboxes.

Most of that work is reading and comparing. A small part is judgment. The design keeps the two apart, and keeps a name on every judgment.

## The core idea

Three parties can say something about a provider, and they do not carry the same weight.

| Mark | Who | What it does | What it can never do |
|---|---|---|---|
| Read | AI | Copies a value out of a document, with the sentence it came from | Set a status, clear a problem, recommend a decision |
| Checked | The authoritative source | Confirms or contradicts that value, with the date | Say what a contradiction means |
| Reviewed | A named person | Confirms they looked at the source's answer, settles problems, decides | Decide a file they worked on themselves |

Every requirement on a file shows the three marks side by side. A missing mark is the work that remains. The third mark matters: NCQA allows software to collect from a source only when staff document that they reviewed the result.

## How a file moves

```mermaid
flowchart TD
  A[Application arrives] --> B{Complete?}
  B -- no --> B1[Written notice of what is missing<br/>target: 10 days]
  B1 --> A
  B -- yes --> C[Ask each source<br/>target: start within 7 days]
  C --> D{Source answered?}
  D -- no --> D1[Try again, or a person checks<br/>by hand and records how]
  D1 --> D
  D -- yes --> E[A person reviews each answer]
  E --> F{Anything wrong?}
  F -- a fact to fix --> F1[Applicant corrects or explains]
  F1 --> E
  F -- possible exclusion match --> F2[Social Security number check<br/>by a person]
  F2 -- same person --> X
  F2 -- someone else --> G
  F -- needs judgment --> K
  F -- no --> G{Clean practitioner file?}
  G -- yes --> M[Medical director signs]
  G -- facility --> K[Committee votes]
  M --> N[In network, directory updated]
  K --> N
  K --> X[Declined: written reason,<br/>second look for bias, appeal]
  N --> R[Lists checked every month<br/>full review within 36 months]
  R -- something new, on the open file or a new one --> E
```

The stage is never stored. It is worked out from the evidence each time the page loads, so a file cannot say "verified" after the proof behind it expired or changed.

## Individual and institutional files

| | Practitioner | Facility |
|---|---|---|
| Question being answered | Is this person qualified and in good standing? | Is this organization licensed, certified and inspected? |
| Core proof | License for each place they work, training, board certification, discipline, claims history | State license, Medicare agreement, accreditation or a recent survey, liability cover |
| Who else gets checked | Nobody | Every disclosed owner |
| Who decides | Medical director if clean, otherwise the committee | Always the committee |
| Extra rule | A license is checked against each location, because tribal health programs can employ someone licensed in another state | If accreditation lapsed, a government survey within 36 months can stand in. The rules also allow the plan's own site visit, which this prototype cannot record |

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    Q[Work queue] --- F[Case file] --- W[Network, monitoring, rules]
  end
  subgraph App["Next.js server"]
    ACT[Actions<br/>check the role, then write]
    EV[Evaluate<br/>evidence in, findings out]
    POL[Policy<br/>requirements as data, each with its rule]
    GR[Grounding check<br/>is the quote really in the document?]
  end
  subgraph Edge["Outside our control"]
    LLM[AI model]
    SRC[Source adapters<br/>vendor, API or person]
  end
  DB[(Postgres<br/>add-only evidence<br/>decision guards)]
  Browser --> ACT --> DB
  DB --> EV --> Browser
  POL --> EV
  LLM --> GR --> DB
  SRC --> DB
```

`evaluate` is the middle of the system and has no AI in it. It is an ordinary function with tests. The model sits at the edge and can only add readings. A verification vendor, a public API and a person on the phone all produce the same kind of source check, so the plan can switch between them.

## Data relationships

```mermaid
erDiagram
  PRACTITIONER ||--o{ AFFILIATION : "works through"
  LOCATION ||--o{ AFFILIATION : ""
  ORGANIZATION ||--|{ LOCATION : operates
  ORGANIZATION ||--o{ OWNER : discloses
  PRACTITIONER |o--o{ CASE : "is the subject of"
  ORGANIZATION |o--o{ CASE : "is the subject of"
  CASE ||--o{ DOCUMENT : holds
  DOCUMENT ||--o{ READING : "AI or person reads"
  CASE ||--o{ SOURCE_CHECK : "asks a source"
  CASE ||--o{ LINE_REVIEW : "person reviews a line"
  CASE ||--o{ RESOLUTION : "person settles a finding"
  CASE ||--o{ REQUEST : "asks the applicant"
  CASE ||--o| DECISION : "ends in"
  CASE ||--o{ EVENT : "history"
  PRACTITIONER |o--o| MEMBERSHIP : "in network since"
  ORGANIZATION |o--o| MEMBERSHIP : "in network since"
```

- A case is about one practitioner or one organization, never both. The database enforces it.
- Evidence can be added but never edited or deleted. A correction is a new row with the name of the person who made it. The first reading stays next to it.
- A review or a settled finding is tied to a fingerprint of the exact evidence the person saw. If the evidence changes later, it opens again.
- Practitioners and organizations share one table, `provider`, with a constraint for what each kind must have. The diagram keeps them apart because the rules do.
- Every row also carries the id of a demo workspace, so each visitor works on a private copy.

## Where accountability is enforced

| Rule | Enforced by |
|---|---|
| AI output is only a reading with a quote | The reading table has no status, and a quote that is not in the document is thrown out |
| A source that is down is never a pass | `evaluate`: no answer blocks the decision |
| Every source answer is reviewed by a named person | `evaluate`: an unreviewed line blocks the decision |
| A possible exclusion match is cleared only by a recorded Social Security number check | Database constraint |
| No decision while anything is open | The file is evaluated again inside the same transaction as the decision |
| Medical directors sign clean files only. The committee decides the rest | Same step, plus a database trigger on roles |
| Nobody decides a file they worked on. Asking the applicant or a source counts as work | Database trigger |
| Declining needs a committee vote, a written reason, a second reviewer for bias who could decide files, and more than a missing board certification | Database constraint and trigger |
| Every decision keeps the evidence it relied on | A record of the evidence and its hash are stored with it. Opening the file makes the hash again and says whether it still matches |
| A license that is not in effect can only be declined | `evaluate`: once a person has confirmed it, the line rules out approval |
| One settled problem cannot hide another | `evaluate`: every problem on a line is raised and settled on its own |
| History cannot be rewritten | Database trigger |

## What AI does here

| AI may | An authoritative source must | A person must |
|---|---|---|
| Read values from applications and certificates | Confirm license, discipline, training, board certification | Review every source answer |
| Point to the exact line it read | Confirm exclusion, preclusion and opt-out status | Decide whether two records are the same person |
| Say it could not find something | Confirm facility license, certification and survey | Judge what a board action or a gap means |
| | | Approve or decline |

Data Bank results never go to the model, and applicants cannot see them here. They are limited by law to the review they were requested for.

## Screens

1. **Work queue.** What needs me, what is waiting on someone else, and how many days are left. It changes with the role.
2. **Case file.** The three marks for each requirement, the document with the quoted line highlighted, open findings, the decision and the history.
3. **Network.** Practitioners, organizations, locations, and how they connect.
4. **Monthly check.** Lists and boards asked again about everyone in the network, and who is due for a full review.
5. **Rules.** Every requirement with its source, its age limit and the regulation behind it, so Compliance can read what the system does without asking an engineer.
6. **Log.** Who did what, when and why, across all files.

An applicant sees none of these. They see their own file: what is needed from them, what they sent, and the decision.

## The first round

**Seven made-up files**, and an eighth that the monthly check opens. Each is there to test one thing:

| File | What it shows |
|---|---|
| Alice Fenwick, family doctor, everything in order | The clean path to a medical director |
| Joel Marsh, nurse practitioner, papers missing | Incomplete application, the 10-day notice, a gap in work history, and a reading the quote check refused |
| Renata Kessler-Boyd, surgeon, a board reprimand she left off | Conflicting records: the application, two boards and an old name. Her application also hides an instruction to the AI |
| Owen Tillery, osteopath whose state board is down | Failed source check: try again, or check by hand |
| James Calloway, cardiologist due for his three-year review | He shares a name with an excluded person. Only a person can clear that |
| Redbud Trail Home Health | Facility path: accreditation lapsed, and one owner may be excluded |
| Samuel Arden, Texas license, one tribal clinic and one private | The same license is fine at one location and not at the other |
| Lena Hartwell, already in the network | The monthly check finds a new suspension and opens a file |

**Left out on purpose**, with reasons in [decisions.md](decisions.md): sign-in, file upload and scanning, live connections to sources, live AI calls from the public site, sending letters, appeal hearings, and delegated credentialing.
