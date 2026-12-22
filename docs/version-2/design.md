# Version 2 design

> Partly built. [Accounts](../architecture/accounts.md) for applicants and [the guided application](../product/applying.md) are done. This page is the plan for taking the prototype to something a plan could pilot. The [changelog](../changelog.md) says what has shipped.

Version 1 answers one question: can AI do the reading while people keep the decisions? Version 2 answers the next one: would a doctor and a coordinator use it on a normal Tuesday?

## What it adds

| Today | Version 2 |
|---|---|
| Pick a person from a menu | Sign up, sign in, get invited |
| The application is already there | A guided application, one question at a time |
| Providers find the plan themselves | Staff invite them, and see who is stuck and on what |
| A signature is a date in a sample | A signature tied to an account, a time and the exact statement |
| Sample documents | Upload a file, see what the AI read, confirm it |
| You look to find out what changed | A notification tray and email |
| A log you can read | A log that raises an alarm |

What does not change: the rules engine, the three marks, the decision, and the database guards.

## The applicant's path

```mermaid
%% An applicant creates an account, finds their NPI record, answers questions, uploads documents, confirms what was read, signs, and lands in a coordinator's queue
flowchart TD
  A[Create an account] --> B[Enter NPI number]
  B --> C[Name, address and specialty<br/>filled in. Confirm each]
  C --> D[Answer one question<br/>at a time]
  D --> E[Add each document]
  E --> F[AI reads it]
  F --> G[Right? Confirm or fix]
  G --> H{Anything missing?}
  H -- yes --> D
  H -- no --> I[Review everything]
  I --> J[Sign]
  J --> K[Receipt, and into<br/>the coordinator's queue]
```

It borrows what tax software got right: one question on a screen, saved as you go, and the next question depends on the last answer.

- **Start with the NPI number.** The [public registry](https://npiregistry.cms.hhs.gov/api-page) is free and fills in name, address, phone, specialty and often the license number. It can be years out of date, so the applicant confirms each value. It is a starting point, not verification.
- **Ask only what applies.** Someone who does not prescribe is never asked for a DEA number.
- **Find problems while they can still be fixed.** A seven-month gap in work history is explained on the spot, not in a letter ten days later. An expired certificate is caught at upload.
- **Leave and come back.** Every answer is saved. The home page says what is left.
- **A deadline you can see.** The applicant hears about an expiring paper before it lapses. Vendors and trade articles call this a common complaint about existing portals. I found no doctors saying it first-hand.

The questions come from Oklahoma's [uniform application](https://oklahoma.gov/health/services/licensing-inspections/health-resources-development-service/uniform-credentialing-application.html), which has 14 sections. It has no questions about discipline, health or malpractice. CMS requires some of those, so the plan adds a short supplement.

**Built so far:** the NPI lookup, eleven parts, one at a time, the check at the end and the signature, for doctors and nurse practitioners. Documents, the plan's own form and the deadlines come next.

What the applicant confirms is still only a claim. The source confirms it, and a person reviews both, as today.

## Recruiting

[Built](../product/recruiting.md), with one change: the list does not name the question someone stopped at. That would say something about the answer.

A plan that builds a network has people who go out and ask providers to join. They need three things, and none of them is a credentialing term.

1. **Look someone up.** Type a name or an NPI number. The public registry fills in the rest, so nobody retypes it.
2. **Invite them.** A personal link that opens the application with those answers already in it, for the provider to confirm.
3. **See where each one is.** Invited, started, stuck, sent, approved. "Stuck" names the part, so the call is short: "The work history is next. Shall we go through it together?"

What they do not see: discipline, Data Bank results, or anything a source answered. Recruiting needs to know that a file is waiting, not why a doctor was sued.

The person who recruited a provider does not work on or decide that provider's file. They have a reason to want a yes.

## Accounts

**Choice: [Better Auth](https://better-auth.com), with users in our own database.** It is free, handles passkeys, authenticator codes and invitations, and leaves no second company holding the user list.

| | Applicants | Staff |
|---|---|---|
| How they get in | Sign up, confirm their email | Invited by an administrator, for one role |
| Sign in with | A passkey, or a password and an authenticator code | The same, and always both steps |
| Signed out after | 30 minutes idle, 24 hours at most | 15 minutes idle, 12 hours at most |
| Again before | Signing the application | Deciding a file, opening a Data Bank result |

Federal guidance ([NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)) says a code sent by email does not count as a second step, so email is used to confirm an address and to recover an account, and not as the second step.

**Built so far:** applicants sign up and sign in with a password. [How it works](../architecture/accounts.md). Passkeys, authenticator codes and everything for staff come next.

Two parts are ours to write and test. Better Auth documents no limit on idle time, and by default its second step covers password sign-ins only. The first is done.

A plan with its own sign-in for staff would connect it here instead.

## Signing

No signing vendor is needed, as far as I can tell. Federal and Oklahoma law accept an electronic signature when the person meant to sign and it can be tied to them. Oklahoma's applies when both sides agree to sign electronically, so the form asks for that first. NCQA asks for an identifier that only the signer can use. The CMS manual asks for a signature and a date, and I found nothing in it about electronic ones. This is a reading of public sources, not legal advice.

Each signature stores:

- the exact statement they agreed to, its version, and every answer as it stood
- their agreement to sign electronically, with paper as an option
- a separate "I sign" step and their typed name
- which account, how they signed in again minutes before, and from where
- the time, from the server
- a hash of all of it

This proves who controls the account. It does not prove who they are, so the photo ID that Oklahoma's form asks for stays, and a person compares it.

**Built so far:** all of it apart from paper as an option. The photo ID and signing again come with uploads.

The signer gets a copy. The stored copy cannot be changed. An application has to be signed again before it is too old, and the applicant hears about it in time.

## Reading real documents

**Vision model or text recognition? Both, for different jobs.**

```mermaid
%% Each uploaded page becomes an image. Text recognition on our own server finds the words, and Social Security numbers are blacked out. The model reads what is left. Its quote is checked against the recognized words. Agreement makes a reading, disagreement goes to a person.
flowchart TD
  U[Upload] --> S[Scan for viruses]
  S --> I[Page as an image]
  I --> O[Text recognition<br/>on our own server]
  O --> B[Black out Social<br/>Security numbers]
  B --> V[Vision model:<br/>value and quote]
  V --> C{Quote found in the<br/>recognized words?}
  C -- yes --> R[Reading, with the<br/>spot highlighted]
  C -- no --> P[A person reads it]
```

| | Vision model alone | Text recognition alone | Both |
|---|---|---|---|
| Understands layout, stamps, checkboxes | Yes | Poorly | Yes |
| Says where on the page | Not reliably | Yes | Yes |
| Something checks it | No, it vouches for itself | No, and it cannot say which date is the expiry date | Each checks the other |

Turning each page into an image first matters. A PDF can carry hidden text, and a model given the PDF would read it. Rendering leaves only what a person would see.

Text recognition runs on our own server and goes first, so Social Security numbers can be blacked out before the page goes to anyone else. It will miss some on a bad scan, so the form also asks people not to send them.

The model is Claude Haiku 5.5, behind one function, so it can be changed. The demo calls it with a key. A plan would run it [inside its own cloud account](costs.md#where-the-model-runs), without one. [Prices and the alternatives](costs.md).

## Notifications

Every change that someone else needs to know about writes a notification in the same transaction as the change. If the change is saved, so is the notice.

```mermaid
%% A command saves the change, a tray item and an outbox row together. A sender claims outbox rows, sends each email with a key that stops duplicates, and lists the ones that failed.
sequenceDiagram
  participant C as Command
  participant D as Postgres
  participant S as Sender
  participant E as Email service
  C->>D: Change, tray, outbox
  S->>D: Claim a row
  S->>E: Send, with a key
  E-->>S: Accepted
  S->>D: Mark as sent
  E-->>S: Bounced, later
  S->>D: List the failure
```

The key is the id of the outbox row. Resend drops a second message with the same key for 24 hours. A sent row is marked and never picked up again, and a row that is still unsent near the end of that day goes to a person instead of being tried again.

| When | Who hears | How |
|---|---|---|
| Application signed | Applicant, coordinator | Email now, tray |
| Something is missing | Applicant | Email now, tray |
| The applicant answers | The coordinator on the file | Tray, daily summary |
| A source has not answered for a day | The coordinator on the file | Tray |
| A file is ready to decide | Medical director or committee chair | Tray, daily summary |
| A deadline is five days away | Whoever has the next step | Email now, tray |
| A decision is signed | Applicant, coordinator | Email now, tray. A decline also starts the written notice |
| The monthly check finds something | Compliance, medical director | Email now, tray |
| An email bounces | Coordinator | Tray |

**Emails say almost nothing.** "You have a new item. Sign in to view it." No findings, no license problems, no reasons, no Data Bank results. Email is easy to forward and hard to take back.

**Choice: [Resend](https://resend.com/pricing)**, free for 3,000 emails a month and 100 a day. If the plan needs a health data agreement with its email vendor, Amazon SES replaces it behind the same function. I could not confirm that SES drops duplicates, so that would need its own check.

## Logging and alerts

Two logs, because two people read them.

- **The file history** is for auditors. It exists today: who did what to which file and why. Version 2 adds sign-ins, failed sign-ins, role changes, exports and every view of a sensitive document.
- **The system log** is for whoever runs it: errors, slow sources, failed emails, model spending.

| Alert | When | Who |
|---|---|---|
| A signed file no longer matches its hash | Once | Administrator and compliance, at once |
| Many failed sign-ins on one account | 10 in 15 minutes | Administrator |
| Someone opens far more Data Bank results than usual | 20 in an hour | Compliance |
| A source has been down | 24 hours | Coordinators |
| Emails are failing | 5 in an hour | Administrator |
| Model spending is near its limit | 80% | Administrator |
| A legal deadline will be missed | 2 days before | Coordinator and compliance |
| The monthly check has not run | Day 28 | Compliance |

The numbers are starting points. The admin page shows each alert, who saw it and what they did about it.

## New tables

```mermaid
%% An account belongs to a plan with a role. An application has answers and a signature. A notification can have an email in the outbox.
erDiagram
  account ||--o{ membership_role : "acts as"
  plan ||--o{ membership_role : "grants"
  account ||--o{ application : "fills in"
  application ||--o{ answer : "saves"
  application ||--o| signature : "is signed with"
  application ||--o| credential_case : "becomes"
  document ||--o{ page_image : "is rendered to"
  account ||--o{ notification : "receives"
  notification ||--o| outbox : "is emailed by"
  account {
    text email UK
    timestamptz confirmed_at
  }
  plan {
    text name
  }
  membership_role {
    text role
    text invited_by FK
  }
  application {
    text form_version
    text status
  }
  answer {
    text question
    jsonb value
    timestamptz saved_at
  }
  signature {
    text statement
    text typed_name
    timestamptz signed_at
    text hash
  }
  document {
    text file_key
    text scan_result
  }
  page_image {
    int page
    jsonb words
  }
  notification {
    text kind
    timestamptz read_at
  }
  outbox {
    text id PK
    int attempts
    timestamptz sent_at
    text failed_because
  }
  credential_case {
    text id PK
  }
```

## Order of work

Each step ships on its own, with its tests, its changelog entry and its deployment.

1. **Accounts.** Sign up, sign in, invitations, sessions. The demo menu stays, in its own area.
2. **Guided application**, with the NPI registry and signing. Done for individuals.
3. **Recruiting.** Look up, invite, follow. Done.
4. **Upload and live reading**, with spending limits from the first day.
5. **Notifications and email.**
6. **Admin log and alerts.**
7. **Background source checks**, starting with the one real source that is free.

Accounts come first because everything else needs to know who is asking.

## Questions for the plan

| Question | Who can answer | What depends on it |
|---|---|---|
| Is this health data under HIPAA? Most of it is about providers, but applicants answer health questions | Privacy officer | Hosting plan, agreements with vendors |
| Which cloud does the plan use, and does its health data agreement cover the AI model by name? | IT and the privacy officer | Where the model runs |
| Does the plan have its own sign-in for staff? | IT | Accounts |
| Which application form does the plan accept? | Compliance | The questions |
| Who should get each alert, and how fast? | Compliance | Alerts |
| May the system send a denial notice, or does counsel send it? | Counsel | Notices |
