# Data model

Most of these tables hold what is on a desk. Six hold accounts, and one lists [deployments](../engineering/deploying.md). They live in a private `credentialing` schema that no public API exposes.

## Profiles

```mermaid
%% A provider is a practitioner or an organization. It works at locations, may have owners, and has a membership once approved.
erDiagram
  provider ||--o{ provider_location : "works at"
  location ||--o{ provider_location : "hosts"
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

Practitioners and organizations share the `provider` table, and a constraint says what each kind must have. A practitioner has a birth date, a profession and a specialty. An organization has a facility type. One table means a file, a membership and a monthly check each point to one place.

`provider_location` records whether the person is employed there. The tribal license exemption depends on it.

An `owner` with a share of 0 has said that they sold, and nobody has seen proof. They stay, so that the monthly check goes on asking about them.

## A file and its evidence

```mermaid
%% A case holds documents, readings of them, source checks, reviews, resolutions, requests and at most one decision
erDiagram
  credential_case ||--o{ document : "holds"
  document ||--o{ reading : "is read into"
  credential_case ||--o{ source_check : "asks"
  credential_case ||--o{ line_review : "is reviewed in"
  credential_case ||--o{ resolution : "settles"
  credential_case ||--o{ applicant_request : "requests"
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
  decision {
    text outcome
    text decided_by FK
    text reason
    text evidence_hash
    jsonb evidence
  }
```

The diagrams show the columns that matter most. The [SQL](../../db/migrations/001_init.sql) has all of them.

| Table | One row is | Worth knowing |
|---|---|---|
| `credential_case` | One review of one provider | First application, three-year review, or a monthly finding. When somebody applies again, `follows` names the file before it. A full review keeps the day it is `due_on` |
| `document` | A paper the applicant sent | Points to the request it answers |
| `reading` | One value from one document | Value, quote, who read it, whether the quote held up |
| `source_check` | One question to one source | Answered or down. A check by hand needs a name and a method. When somebody applies again, what was wrong is copied, and `copy_of` names the answer it comes from. A report of the Data Bank is never copied |
| `line_review` | A person signed for a line | Carries the fingerprint of what they saw |
| `resolution` | A person settled a problem | Carries a fingerprint, a reason, and an identity check for name matches. Also which name or action it was, so that nobody is asked about the same one twice |
| `applicant_request` | One thing asked of the applicant | With a due date, and the problems it was `about`. It counts for no other |
| `request_end` | The day a request was over without a paper | Because all of that was settled or is gone, or a newer request took its place. A problem that is only hidden, as when an answer is too old, keeps it open. Once it is over it stays over, so a problem that comes later needs a new request with a new date |
| `escalation` | One question to one colleague | About one line, with a due date |
| `escalation_reply` | Their answer, or that the question was taken back | One for each question |
| `decision` | The end of a file | One for each file, with the full evidence and its hash. They are numbered too, because a day can have more than one about the same person |

No table stores whether a line is checked, reviewed or done while a file is open. [Why](../decisions.md#1-status-is-worked-out-never-stored). The copy of the evidence inside a decision keeps each line's state as it was that day, and `membership` says whether a provider is in the network.

## Everything else

| Table | One row is |
|---|---|
| `workspace` | One desk: a visitor's private copy of the demo, or the desk of an account. It counts its questions to the real registry, and keeps the times at which it and the copies before it were opened |
| `person` | Someone who can act on that desk |
| `membership` | A provider's place in the network, and when their next review is due |
| `roster_line` | One person at one place of a hospital or medical group, from one day to another, and the day the plan heard of it. A line can be ended once, and nothing else about it changes |
| `staff_answer` | What the exclusion list said about one person on a roster, on one day and under one name. Also when it did not answer. Never edited |
| `place_contact` | The street, ZIP code and phone number of one place, for everybody who works there |
| `listing` | What members ask about a provider: new patients, languages, sex. Also which part of the name is the last name, once somebody has said it |
| `network_change` | One thing the [directory and claims](feed.md) were told about one provider at one place, all of it, with how far claims is and its receipt. The last one is what both go by, so the database gives out the number. It also says whether members could see a difference, because the directory dates each provider by that |
| `feed` | The address of a desk's public directory. Whoever works out what is new holds this row, so two at once take turns |
| `monitoring_run` | One monthly check, with what was asked and what came back |
| `invitation` | Someone the plan invited, and a hash of their link |
| `invitation_progress` | Which part of the application comes next for them, and on which day they moved on. [Never an answer](../product/recruiting.md#what-you-do-not-see). It belongs to their account and goes with it |
| `notice` | One thing one person was told, when, and when they opened it. Points to the email that went with it |
| `audit_event` | Who did what, when and why |
| `access_event` | Who looked: a file or profile opened, a refusal, acting as someone else, a download of the log |
| `page_answer` | What one reader said about one [scan](reading.md#scans-and-handwriting): the first AI, the second, or a person. Never edited |
| `lesson` | One [note to the AI](learning.md), with the page it was written for as numbers. Never edited |
| `lesson_step` | Someone approved a note, or stopped it |
| `model_call` | One call to an AI, counted before it is made. It stays when the desk goes, without its number |
| `deployment` | One production release. Belongs to the site, not to a visitor |

## The stand-in for claims

These three belong to the other system. The app reaches them only through [claims.ts](../../src/payer/claims.ts), as it would reach a real one through its interface.

| Table | One row is |
|---|---|
| `claims_system` | Whether it answers, and how many receipts it gave |
| `claims_record` | What it pays by: one provider at one place |
| `claims_message` | A message it took, so that the same one a second time brings the same receipt |

## Accounts

| Table | One row is |
|---|---|
| `account` | Someone who signed up, or who looks around for a day |
| `credential` | How they prove it is them. Today that is the hash of a password |
| `account_session` | One place where they are signed in |
| `one_time_code` | A link for a new password that was not used yet. Links that confirm an email are signed, and need no row |
| `account_event` | A try, a request for an email, or what came of one, with a pointer from the second to the first. It outlives the account |
| `outbox` | An email that has to go out, or did: for whom, which of three, and how often it was tried. [No address, no text](notifications.md#what-is-kept) |
| `application_draft` | The answers so far, one row for each account. Gone once it is signed |
| `signed_application` | What was signed: the form, the statement, the answers, the typed name, the time and a hash of them all. A full review that took the plan too long has two |

[How they work together](accounts.md), and [what signing does](../product/applying.md#signing). A desk points to the account it belongs to. A copy of the demo points to none.

## Keys

In a file's tables every key starts with `workspace_id`, and every link carries it too. A row on one desk cannot point at a row on another, even if the code has a bug. A real version would use the same column for the plan.

## What the database refuses

**Editing or deleting evidence.** A trigger on sixteen tables, signed applications and the list of who looked included, raises an error on update and delete, and another refuses to empty them. The only way rows go away is with their whole desk: a demo copy nobody uses, or an account that is deleted. The log of sign-ins has the same guard and no such exception.

**Changing what a file is about.** Somebody else can take a file over. Whom it is about, why it was opened and when can never change.

**Changing what someone was told.** A notice can be opened once, and linked to its email. Nothing else about it can change, and it goes only with its desk.

**Changing what the directory and claims were told.** What was sent stays, and so does its receipt. Nobody whom the plan may not pay can be in the directory.

**Ending a place in the network in silence.** When everything of one change is in, a trigger looks at the last thing both systems were told about this provider. If it still says that they are in the network, nothing is saved.

**Approving your own note to the AI.** A trigger compares the two names.

**Adding to a decided file.** A second trigger closes the six evidence tables once a decision exists.

**A decision by the wrong person.** A trigger checks the signer's role, the second reviewer's role, and that neither of them worked on the file.

**An incomplete decision.** Constraints require grounds and a second reviewer for a decline, a review date for an approval, and at least three votes that match the outcome for the committee.

**A decision its evidence does not support.** A trigger reads the copy of the evidence inside the decision. With a line open, or a problem that needs the committee, it refuses a signature that ignores it. Nobody confirmed on an exclusion list can be approved, whatever the copy says. If it was confirmed on another file, the list has to be clear on a later day, or somebody has to have compared the number again since.

**Ending a full review that the provider has finished.** The day has to have come, and something they were asked for in time has to be missing still. The trigger looks at the request, at the papers and at the line in the evidence.

**A name match settled without saying how the numbers were compared.** A check by hand without a name or a method is refused too.

**A decision that rests on one person's check by hand.** A trigger looks for a second person's check of the same thing. It also refuses any decision while a colleague has an open question, and a signature by someone who answered one.

Tests talk to the database directly, around the app, to prove each of these.

## Changing the tables

Migrations are plain SQL files in [db/migrations](../../db/migrations), run once each and in order. The SQL in a file that has run is never changed. A new file is added. Each runs in a transaction, so half a migration is not possible.

## Growing

| When | What to do |
|---|---|
| Hundreds of providers | Nothing. The queue loads every open file and evaluates it |
| Thousands of open files | Save each file's evaluation next to it, and replace it whenever evidence is added |
| Ten years of records | Split evidence by year. Federal rules require keeping it that long |
| Several plans | The workspace column becomes the plan, with row-level security as a second fence |
