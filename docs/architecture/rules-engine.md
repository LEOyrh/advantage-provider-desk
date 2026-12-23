# Rules engine

`evaluate(file, date)` reads the evidence on a file and says what is true about it on that date. It has no AI, no database and no clock of its own.

```ts
const state = evaluate(file, "2026-12-28");

state.lines;        // one for each requirement, with its three marks
state.findings;     // every problem, and the ways a person may settle it
state.stage;        // "with_applicant", "working", "ready" or "decided"
state.route;        // "medical_director" or "committee"
state.routeReasons; // why it goes to the committee
state.barred;       // why nobody can approve it
state.clock;        // the next deadline
```

## A requirement is data

Each of the 25 requirements is one entry in [policy.ts](../../src/domain/policy.ts). The Rules page in the app prints the same list, so what Compliance reads is what the system does.

| Field | What it says | For a state license |
|---|---|---|
| `track` | Practitioner or facility | Practitioner |
| `per` | Once, or for each location or owner | Each location |
| `documents` | What the applicant can send | A license |
| `fields` | What to read from it | Number, state, expiry date |
| `source` | Who confirms it | The board for that state and profession |
| `maxAgeDays` | How old the check may be at the decision | 120 |
| `monthly` | Ask again every month after approval | Yes |
| `restricted` | Keep the answer away from the model and the applicant | No |
| `rules` | The regulation behind it | 42 CFR 422.204(b)(2)(i) |

## From evidence to state

```mermaid
%% For each line the engine finds the documents, checks the readings, checks what the document says, checks the source's answer, and then works out the state
flowchart TD
  A[Find the documents<br/>for this line] --> B{Every value read<br/>and usable?}
  B -- no --> R[A person reads it]
  B -- yes --> C[Check what<br/>the document says]
  C --> D{Document good?}
  D -- no --> S[Ask the applicant]
  D -- yes --> E[Check everything<br/>in the source's answer]
  E --> F{Problems?}
  F -- yes --> G[A person settles<br/>each one]
  F -- no --> H[A person reviews]
  G --> Z[Done]
  H --> Z
```

A source is not asked until the document side is in order. Asking a board about the wrong license number wastes a day.

## An answer has to be complete

Early versions looked for bad answers. That let an answer through if it was bad in a way nobody had listed. Now an answer has to say everything the rule needs, and a missing or unclear one stops the line.

- Only "Active" passes, or "Accredited" from an accrediting body. "Inactive", "Pending" and a word nobody has seen before all go to a person.
- No status, no name, no number, or an end date that is not a date: each stops the line.
- No end date is allowed only while the copy on file is still in date.
- No answer is not a pass.
- What one person wrote down by hand is not an answer yet. A second person has to write down the same.
- A source that is silent takes nothing back. What it said last holds until it is too old.
- A name on a list, or an action of a board, stays a problem until a person has settled it. A later answer without it does not.
- What a source said on an [earlier file](../product/applying.md#applying-again) can raise a problem, and never passes a line.
- A "no" on a form takes a line away, unless a source has said that something is wrong there. If a drug registration was revoked, saying "I do without one" does not make that go away. What does go away is a name or a number on the old certificate that differs from the source, because nobody goes by that paper any more.

## Every problem is raised

A line can have several problems, and each is settled on its own. Clearing a spelling difference must not hide an expired license behind it.

| Problem | How a person may settle it |
|---|---|
| Names or numbers differ | Explained, or for the committee |
| Gap in work history | Explained, or for the committee |
| Name on an exclusion list | Same person or not the same person, after comparing the number |
| License not in effect | For the committee, which can only decline |
| Board action, or discipline left off the form | For the committee |
| Report in the Data Bank | For the committee |
| Malpractice cover below the plan's minimum | For the committee |
| Licensed elsewhere, working at a tribal program | Accepted, or for the committee. The file goes to the committee either way |
| Federal tort cover instead of a policy | Accepted, or for the committee. The file goes to the committee either way |
| Accreditation lapsed, recent survey on file | Accepted, or for the committee. The file goes to the committee either way |
| Something has changed since last time | Explained, or for the committee |
| An answer was yes on an earlier form, and is a no now | For the committee, which reads both |
| An owner who says they have sold | Explained once somebody has seen proof, or for the committee |
| Missing, unreadable, too old, source down | Only new evidence settles it |

The list is `SETTLED_BY` in the policy. A command refuses any answer that is not on it.

## Who decides

A file is clean when nothing on it needed judgment. A medical director may sign a clean practitioner file. The committee gets everything else: every facility, every file the monthly check opened that still shows a problem, and any problem a coordinator would rather not settle alone.

## Time

- The date is passed in. Tests use any day they like, and an old file can be read as it was.
- A decided file is always evaluated on the day it was signed. An approval does not fall apart as its checks age.
- Every line knows the day its proof becomes too old. The file shows the earliest one.

## Speed

Evaluating a file takes a few milliseconds, and pages do it on every load. A queue of thousands of files would need a cache. For a plan with hundreds of providers it does not. [The tradeoff](../decisions.md#1-status-is-worked-out-never-stored).
