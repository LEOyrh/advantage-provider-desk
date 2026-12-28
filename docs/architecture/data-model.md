# Data model

Most of these tables hold the data of a workspace. Six hold accounts, and one lists [deployments](../engineering/deploying.md). They are in a private `credentialing` schema that no public API exposes.

## Profiles

```mermaid
%% A provider is a practitioner or an organization. It works at locations, may have owners, and has a membership once approved.
erDiagram
  provider ||--o{ provider_location : "works at"
  location ||--o{ provider_location : "has"
  provider ||--o{ owner : "discloses"
  provider ||--o| membership : "in network"
  provider ||--o{ credential_case : "is reviewed in"
  provider {
    text id PK
    text kind
    text name
    text npi UK
    date birth_date
    text profession
    text facility_type
    text operated_by
  }
  location {
    text id PK
    text name
    text state
    boolean tribal_program
  }
  provider_location {
    text provider_id FK
    text location_id FK
    boolean employed
  }
  owner {
    text id PK
    text name
    numeric share
  }
  membership {
    text provider_id PK
    text status
    date since
    date next_review_on
  }
  credential_case {
    text id PK
    text reason
    date received_on
  }
```

Practitioners and organizations share the `provider` table, and a constraint defines what each kind must have. A practitioner has a birth date, a profession and a specialty. An organization has a facility type, and `operated_by` if the Indian Health Service, a tribe or an urban Indian organization operates it. Because they share it, files, memberships and monthly checks refer to a person and an organization in the same way.

`provider_location` records whether the person is employed there. The tribal license exemption depends on it.

An `owner` with a share of 0 has reported a sale that no one has seen proof of. The owner stays in the table so that monthly monitoring continues to check them.

## A file and its evidence

```mermaid
%% A case holds documents, readings of them, source checks, reviews, resolutions, requests, declines that wait for a second review, and at most one decision
erDiagram
  credential_case ||--o{ document : "holds"
  document ||--o{ reading : "is read into"
  credential_case ||--o{ source_check : "includes"
  credential_case ||--o{ line_review : "is reviewed in"
  credential_case ||--o{ resolution : "includes"
  credential_case ||--o{ applicant_request : "requests"
  credential_case ||--o{ proposed_decline : "may be declined in"
  proposed_decline ||--o| proposed_decline_end : "ends in"
  credential_case ||--o| decision : "ends in"
  credential_case {
    text id PK
    text reason
  }
  document {
    text id PK
    text kind
    text body
    text request_id FK
  }
  reading {
    text field
    text value
    text quote
    text read_by
    boolean grounded
  }
  source_check {
    text source
    text outcome
    jsonb answer
    date checked_on
    text method
  }
  line_review {
    text line_id
    text fingerprint
    text reviewed_by FK
  }
  resolution {
    text finding_id
    text outcome
    text reason
    text identity_check
  }
  applicant_request {
    text requirement_id
    text message
    date due_on
  }
  proposed_decline {
    uuid id PK
    text proposed_by FK
    text reviewer FK
    text reason
    text evidence_hash
  }
  proposed_decline_end {
    uuid proposal_id PK
    text kind
    text reason
    text ended_by FK
    date ended_on
  }
  decision {
    text outcome
    text decided_by FK
    text reason
    text evidence_hash
    jsonb evidence
  }
```

The diagrams show the most important columns. The [SQL](../../db/migrations/001_init.sql) has all of them.

| Table | One row is | Details |
|---|---|---|
| `credential_case` | One review of one provider | A first application, a recredentialing or a monthly finding. When someone applies again, `follows` names the previous file. A recredentialing file stores the day it is `due_on` |
| `document` | A document the applicant sent | Points to the request it answers |
| `reading` | One value from one document | The value, the line it was copied from (`quote`), who read it, and whether the app found the value in that line |
| `source_check` | One check of one source | Records whether the source responded or was unavailable. A manual check needs a name and a method. When someone applies again, any problem a source reported is copied, and `copy_of` names the original result. A Data Bank report is never copied |
| `line_review` | A person's signature for an item | Stores the fingerprint of the evidence they saw |
| `resolution` | A person's resolution of an issue | Stores a fingerprint, a reason, and an identity check for name matches. It also stores which name or action it was, so the same one does not have to be resolved twice |
| `applicant_request` | One thing requested from the applicant | Has a due date and lists the issues it was `about`. It does not count for any other issue |
| `request_end` | The day a request ended without a document | A request ends when all of its issues are resolved or no longer exist, or when a newer request replaces it. It stays open if an issue is only hidden, for example because a source's result is too old. An ended request does not reopen, so a later issue needs a new request with a new date |
| `escalation` | One question to one colleague | About one item, with a due date |
| `escalation_reply` | Their answer, or a record that the question was withdrawn | One for each question |
| `proposed_decline` | A decline that the committee chair has signed | The vote, the reason, the second reviewer and the hash of the evidence. It is not a decision yet |
| `proposed_decline_end` | How that decline ended | The second reviewer confirmed it or sent it back, the chair withdrew it, or the app canceled it because the evidence changed (`lapsed`). A proposed decline without a row here is still waiting |
| `decision` | The final decision on a file | One for each file, with the full evidence and its hash. Decisions are also numbered, because there can be more than one about the same person on the same day |

While a file is open, no table stores whether an item is verified, reviewed or done. The [decision record](../decisions.md#1-status-is-calculated-from-the-evidence) explains why. The copy of the evidence inside a decision keeps the state of each item on that day, and `membership` records whether a provider is in the network.

## Other tables

| Table | One row is |
|---|---|
| `workspace` | One workspace, which is either a visitor's private copy of the demo or the workspace of an account. It counts its requests to the real registry, and stores the times at which it and the copies before it were opened |
| `person` | Someone who can act in that workspace |
| `membership` | A provider's place in the network, and when their next review is due |
| `roster_line` | One person at one location of a hospital or medical group, with a start date, an end date and the day the plan was notified. A row can be ended once, and nothing else about it changes |
| `staff_answer` | The exclusion list result for one person on a roster, on one day and under one name. Also recorded when the list did not respond. Never edited |
| `place_contact` | The street, ZIP code and phone number of one location, for everyone who works there |
| `listing` | Details that members ask about a provider, such as new patients, languages and sex. Also which part of the name is the last name, once someone has entered it |
| `network_change` | One complete update sent to the [directory and claims system](feed.md) about one provider at one location, with its progress in the claims system and its receipt. Both systems use the latest update, so the database assigns the number. The row also records whether members could see a difference, because the directory's date for each provider depends on it |
| `feed` | The address of a workspace's public directory. The process that works out new changes locks this row, so only one process can do this at a time |
| `monitoring_run` | One monthly monitoring run, with what was checked and the results |
| `invitation` | Someone the plan invited, and a hash of their link |
| `invitation_progress` | The next part of the application for an invited person, and the day they moved on to it. It [does not contain answers](../product/recruiting.md#what-you-do-not-see). It belongs to their account and is deleted with it |
| `notice` | One notice to one person, when it was sent, and when they opened it. Points to the email that went with it |
| `audit_event` | Who did what, when and why |
| `access_event` | An access record, such as a file or profile opened, a refusal, acting as someone else, or a download of the log |
| `page_answer` | The result of one reading of one [scan](reading.md#scans-and-handwriting), by the first AI, text recognition, the second AI or a person. Never edited |
| `lesson` | One [note to the AI](learning.md), with the page it was written for stored as numbers. Never edited |
| `lesson_step` | A record that someone approved or stopped a note |
| `model_call` | One call to an AI or to text recognition, counted before it is made. The row stays when the workspace is deleted, without the workspace's number |
| `deployment` | One production release. Belongs to the site, not to a visitor |

## The simulated claims system

These three tables belong to the simulated claims system. The app accesses them only through [claims.ts](../../src/payer/claims.ts), in the same way it would use the interface of a real one.

| Table | One row is |
|---|---|
| `claims_system` | Whether the system responds, and how many receipts it has issued |
| `claims_record` | The record used for payment, for one provider at one location |
| `claims_message` | A message it accepted, so that a repeat of the same message returns the same receipt |

## Accounts

| Table | One row is |
|---|---|
| `account` | Someone who signed up, or who is looking around for a day |
| `credential` | How they prove their identity. Today that is the hash of a password |
| `account_session` | One place where they are signed in |
| `one_time_code` | An unused link for setting a new password. Links that confirm an email are signed, and need no row |
| `account_event` | An attempt, a request for an email, or the result of one, with a pointer from the result to the request. It is kept after the account is deleted |
| `outbox` | An email that is waiting or was sent, with the recipient, which of three types it is, and the number of attempts. It holds [no address and no text](notifications.md#what-is-kept) |
| `application_draft` | The answers so far, one row for each account. Deleted once the application is signed |
| `signed_application` | What was signed: the form, the statement, the answers, the typed name, the time and a hash of them all. If the plan took so long that the first signature expired, a recredentialing has two |

See [how accounts work](accounts.md) and [what signing does](../product/applying.md#signing). A workspace points to the account it belongs to, but a copy of the demo does not point to an account.

## Keys

In a file's tables, every key starts with `workspace_id`, and every link includes it. A row in one workspace therefore cannot point to a row in another, even if the code has a bug. A real version would use the same column for the plan.

## What the database refuses

**Editing or deleting evidence.** A trigger on twenty tables, including signed applications and the access log, raises an error on update and delete. Another trigger prevents the tables from being emptied. Rows are removed only when their whole workspace is removed, either because a demo copy is no longer used or because an account is deleted. The sign-in log has the same guard without that exception.

**Changing what a file is about.** A file can be reassigned to someone else. Its provider, the reason it was opened and the date it was opened cannot change.

**Changing a notice.** A notice can be marked as opened once, and linked to its email. Nothing else about it can change, and it is removed only with its workspace.

**Changing an update to the directory and claims system.** The update and its receipt are both kept. A provider whom the plan may not pay cannot be in the directory.

**Ending network membership without updating other systems.** At the end of a change, a trigger checks the last update sent to both systems about the provider. If that update still lists the provider as in the network, nothing is saved.

**Approving your own note to the AI.** A trigger compares the two names.

**Adding to a decided file.** A second trigger closes the six evidence tables once a decision exists. It also closes the tables for questions to colleagues, for proposed declines and for how a request to the provider ended.

**A decision by the wrong person.** A trigger checks the signer's role, the second reviewer's role, and that neither of them worked on the file.

**A decline that the second reviewer has not confirmed.** The database saves a decline as a decision only if the person named by the chair has confirmed the newest proposed decline on the file. The decision must have the date of that confirmation and repeat the evidence hash, the vote and the reason from the proposed decline. While a decline is waiting, a trigger refuses an approval and a second proposed decline. Only the named person can confirm it or send it back, and only the chair who signed it can withdraw it. Declines that were saved before this trigger existed were not changed.

**An incomplete decision.** Constraints require grounds and a second reviewer for a decline, and a review date for an approval. A committee decision requires at least three votes that match the outcome.

**A decision its evidence does not support.** A trigger reads the copy of the evidence inside the decision. It refuses a signature that ignores an open item or an issue that needs the committee. A provider confirmed on an exclusion list cannot be approved, even if the copy shows otherwise. If the match was confirmed on another file, either the list has to be clear on a later day, or someone has to have compared the number again since.

**Ending a recredentialing that the provider has completed.** The due date must have passed, and something that was requested in time must still be missing. The trigger looks at the request, the documents and the item in the evidence.

**A name match resolved without recording how the numbers were compared.** A manual check without a name or a method is also refused.

**A decision that relies on one person's manual check.** A trigger looks for a second person's check of the same thing. It also refuses any decision while a colleague has an open question, and a signature by someone who answered one.

Tests connect to the database directly, without going through the app, to prove each of these.

## Changing the tables

Migrations are plain SQL files in [db/migrations](../../db/migrations). Each one runs once, in order. The SQL in a file that has run is never changed, and a new file is added instead. Each file runs in a transaction, so a migration cannot be applied in part.

## Scaling

| When | What to do |
|---|---|
| Hundreds of providers | Nothing. The queue loads every open file and evaluates it |
| Thousands of open files | Save each file's evaluation next to it, and replace it whenever evidence is added |
| Ten years of records | Split evidence by year. Federal rules require keeping it that long |
| Several plans | The workspace column becomes the plan, with row-level security as a second layer of protection |
