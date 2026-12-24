# Rules engine

`evaluate(file, date)` reads the evidence on a file and returns its status on that date. It does not use AI, a database or a clock of its own.

```ts
const state = evaluate(file, "2026-12-28");

state.lines;        // one item for each requirement, with its three steps
state.findings;     // every issue, and the ways a person may resolve it
state.stage;        // "with_applicant", "working", "ready" or "decided"
state.route;        // "medical_director" or "committee"
state.routeReasons; // why it goes to the committee
state.barred;       // why the file cannot be approved
state.clock;        // the next deadline
```

The code calls an item a `line` and an issue a `finding`. The three steps are Read, Verified and Reviewed.

## Requirements as data

Each of the 25 requirements is one entry in [policy.ts](../../src/domain/policy.ts). The Rules page in the app prints the same list, so Compliance reads the same rules that the system applies.

| Field | What it defines | For a state license |
|---|---|---|
| `track` | Practitioner or facility | Practitioner |
| `per` | Once, or for each location or owner | Each location |
| `documents` | What the applicant can send | A license |
| `fields` | What to read from it | Number, state, expiry date |
| `source` | Who confirms it | The board for that state and profession |
| `maxAgeDays` | How old the check may be at the decision | 120 |
| `monthly` | Check again every month after approval | Yes |
| `restricted` | Hide the result from the model and the applicant | No |
| `rules` | The regulation behind it | 42 CFR 422.204(b)(2)(i) |

## From evidence to state

```mermaid
%% For each item the engine finds the documents, checks the readings, checks what the document contains, checks the source's result, and then determines the state
flowchart TD
  A[Find the documents<br/>for this item] --> B{Every value read<br/>and usable?}
  B -- no --> R[A person reads it]
  B -- yes --> C[Check the content<br/>of the document]
  C --> D{Document good?}
  D -- no --> S[Ask the applicant]
  D -- yes --> E[Check everything<br/>in the source's result]
  E --> F{Issues?}
  F -- yes --> G[A person resolves<br/>each one]
  F -- no --> H[A person reviews]
  G --> Z[Done]
  H --> Z
```

A source is not checked until the document is in order, because asking a board about the wrong license number wastes a day.

## Requirements for a source result

Early versions looked for bad results, so a result could pass if it was bad in a way that was not on the list. A result now has to contain everything the rule needs. If anything is missing or unclear, the item stays open.

- Only "Active" passes, or "Accredited" from an accrediting body. "Inactive", "Pending" and any unknown status go to a person.
- The item stays open if the result has no status, name or number, or if its end date is not a valid date.
- A result without an end date is allowed only while the copy on file is still in date.
- If a source does not respond, the item does not pass.
- "No record" is an issue, except for a facility with [a letter in place of its license](../reference/rules.md#tribal-health-programs). For such a facility, an expired license goes to the committee, and any other status that is not active prevents approval.
- A manual check by one person does not count yet. A second person has to record the same result.
- If a source does not respond to a later check, its last result stays valid until it is too old.
- A name on a list or an action by a board stays an issue until a person has resolved it. A later result that leaves it out does not resolve it.
- A source's result on an [earlier file](../product/applying.md#applying-again) can raise an issue, but it cannot pass an item.
- If the applicant answers "no" to a question on the form, the matching item is removed, unless a source has reported a problem with it. For example, if a drug registration was revoked, the item stays even if the applicant says they practice without one. A name or number on the old certificate that differs from the source is no longer an issue, because the certificate is no longer used.

## Types of issues

An item can have several issues, and each one is resolved separately. This way, clearing a spelling difference cannot hide an expired license.

| Issue | How a person may resolve it |
|---|---|
| Names or numbers differ | Explained, or for the committee |
| Gap in work history | Explained, or for the committee |
| Name on an exclusion list | Same person or not the same person, after comparing the number |
| License not in effect | For the committee, which can only decline |
| Board action, or discipline left off the form | For the committee |
| Data Bank report | For the committee |
| Malpractice coverage below the plan's minimum | For the committee |
| Licensed elsewhere, working at a tribal program | Accepted, or for the committee. The committee decides on the file in both cases |
| Letter instead of a facility's state license | Accepted, or for the committee. The committee decides on the file in both cases |
| Federal tort coverage instead of a policy | Accepted, or for the committee. The committee decides on the file in both cases |
| Accreditation lapsed, recent survey on file | Accepted, or for the committee. The committee decides on the file in both cases |
| Something has changed since last time | Explained, or for the committee |
| An answer was yes on an earlier form and is now no | For the committee, which reads both |
| An owner who reports a sale | Explained once someone has seen proof, or for the committee |
| Missing, unreadable, too old, or source unavailable | Only new evidence resolves it |

The list is `SETTLED_BY` in the policy. A command refuses any resolution that is not on it.

## Who decides

A file is clean when nothing on it needed judgment. A medical director may sign a clean practitioner file. Everything else goes to the committee. That includes every facility, every file opened by monthly monitoring that still shows an issue, and any issue a coordinator prefers not to resolve alone.

## Dates and expiry

- The date is passed in as a value, so tests can use any date and an old file can be shown as it was at the time.
- A decided file is always evaluated on the day it was signed, so its approval does not change as the checks get older.
- Every item has a date on which its proof becomes too old, and the file shows the earliest one.

## Speed

Evaluating a file takes a few milliseconds, and pages do it on every load. This is fast enough for a plan with hundreds of providers. A queue of thousands of files would need a cache. The [decision record](../decisions.md#1-status-is-calculated-from-the-evidence) explains the tradeoff.
