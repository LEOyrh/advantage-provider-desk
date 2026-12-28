# Version 2 design

> Partly built. [Accounts](../architecture/accounts.md) for applicants, [the guided application](../product/applying.md), [recruiting](../product/recruiting.md) and [notifications](../architecture/notifications.md) are done. This page is the plan for turning the prototype into something a plan could pilot. The [changelog](../changelog.md) lists what has shipped.

Version 1 tests whether AI can do the reading while people keep the decisions. Version 2 tests whether doctors and coordinators would use the system in their normal work.

## What it adds

| Today | Version 2 |
|---|---|
| Pick a person from a menu | Sign up, sign in, get invited |
| The application is already there | A guided application, one question at a time |
| Providers find the plan themselves | Staff invite them, and see who is stuck and on what |
| A signature is a date in a sample | A signature tied to an account, a time and the exact statement |
| Sample documents | Upload a file, see what the AI read, confirm it |
| You look to find out what changed | A notification tray and email |
| A log you can read | A log that sends alerts |

The rules engine, the three steps, the decision and the database guards do not change.

## The applicant's path

```mermaid
%% An applicant creates an account, finds their NPI record, answers questions, uploads documents, confirms what was read and signs. The application then goes to a coordinator's queue
flowchart TD
  A[Create an account] --> B[Enter NPI number]
  B --> C[Name, address and specialty<br/>filled in. Confirm each]
  C --> D[Answer one question<br/>at a time]
  D --> E[Add each document]
  E --> F[AI reads it]
  F --> G[Confirm or correct<br/>each value]
  G --> H{Anything missing?}
  H -- yes --> D
  H -- no --> I[Review everything]
  I --> J[Sign]
  J --> K[Receipt, then<br/>the coordinator's queue]
```

The design follows tax software: one question on a screen, answers saved as you go, and a next question that depends on the last answer.

- **Start with the NPI number.** The [public registry](https://npiregistry.cms.hhs.gov/api-page) is free and fills in name, address, phone, specialty and often the license number. It can be years out of date, so the applicant confirms each value. It is a starting point and does not count as verification.
- **Ask only what applies.** For example, someone who does not prescribe is not asked for a DEA number.
- **Find problems while they can still be fixed.** The applicant explains a seven-month gap in work history while filling in the form, instead of in reply to a letter ten days later. An expired certificate is found at upload.
- **Leave and come back.** Every answer is saved. The home page says what is left.
- **Visible deadlines.** The applicant is notified about an expiring document before it lapses. Vendors and trade articles say that a lack of such notice is a common complaint about existing portals. We did not find a doctor who says so first-hand.

The questions come from Oklahoma's [uniform application](https://oklahoma.gov/health/services/licensing-inspections/health-resources-development-service/uniform-credentialing-application.html), which has 14 sections. It has no questions about discipline, health or malpractice. CMS requires some of those, so the plan adds a short supplement.

**Built so far:** the NPI lookup, the questions one at a time, the check at the end, the signature, the documents and applying again. All of this works for doctors, nurse practitioners and organizations.

What the applicant confirms is still unverified. The source confirms it, and a person reviews both, as today.

## Recruiting

[Recruiting is built](../product/recruiting.md), with two changes from this plan. The list does not name the question someone stopped at, because that would reveal something about the answer. It also does not show whether a provider was approved.

A plan that builds a network has staff who ask providers to join. They need three things, and none of them requires credentialing knowledge.

1. **Look someone up.** Type a name or an NPI number. The public registry fills in the rest, so staff do not retype it.
2. **Invite them.** A personal link opens the application with those answers already in it, for the provider to confirm.
3. **See where each one is.** The statuses are invited, started, stuck, sent and approved. "Stuck" names the part, so the call can be short: "The work history is next. Shall we go through it together?"

Recruiters do not see discipline, Data Bank results, or any result from a source. They need to know that a file is waiting, but not the reason, such as a lawsuit against a doctor.

The person who recruited a provider does not work on that provider's file, and does not approve or decline the provider, because they have an interest in seeing it approved.

## Accounts

**Choice: [Better Auth](https://better-auth.com), with users in our own database.** It is free, handles passkeys, authenticator codes and invitations, and does not require a second company to hold the user list.

| | Applicants | Staff |
|---|---|---|
| How they get in | Sign up, confirm their email | Invited by an administrator, for one role |
| Sign in with | A passkey, or a password and an authenticator code | The same, and always both steps |
| Signed out after | 30 minutes idle, 24 hours at most | 15 minutes idle, 12 hours at most |
| Sign in again before | Signing the application | Approving or declining a provider, opening a Data Bank result |

Federal guidance ([NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)) says a code sent by email does not count as a second step. Email is therefore used only to confirm an address and to recover an account.

**Built so far:** applicants sign up and sign in with a password. See [how it works](../architecture/accounts.md). Passkeys, authenticator codes and everything for staff come next.

We have to write and test two parts ourselves. Better Auth documents no limit on idle time, and by default its second step covers password sign-ins only. The limit on idle time is done.

A plan with its own sign-in for staff would connect it here instead.

## Signing

As far as we can tell, no signing vendor is needed. Federal and Oklahoma law accept an electronic signature when the person meant to sign and it can be tied to them. Oklahoma's applies when both sides agree to sign electronically, so the form asks for that first. NCQA asks for an identifier that only the signer can use. The CMS manual asks for a signature and a date, and we found nothing in it about electronic ones. This is a reading of public sources, not legal advice.

Each signature stores:

- the exact statement they agreed to, its version, and every answer as it stood
- their agreement to sign electronically, with paper as an option
- a separate "I sign" step and their typed name
- which account, how they signed in again minutes before, and from where
- the time, from the server
- a hash of all of it

This proves who controls the account but not who they are, so the photo ID that Oklahoma's form asks for is still required, and a person compares it.

**Built so far:** all of it apart from paper as an option. The photo ID comes with uploads. Providers can sign again when they apply again and for recredentialing.

The signer gets a copy. The stored copy cannot be changed. An application has to be signed again before it is too old, and the applicant is notified in time.

## Reading real documents

> Partly built. The page for reading scans does the reading and the checking [live, on seven pages](../architecture/reading.md#scans-and-handwriting), and adds a second AI model. Uploads, the scan for viruses and the blacking out of Social Security numbers are not built.

**The design uses both a vision model and text recognition, for different jobs.**

```mermaid
%% Each uploaded page is converted to an image. Text recognition on our own server finds the words, and Social Security numbers are blacked out. The model reads what is left. The line it copied is checked against the recognized words. If they match, the reading is accepted. If they do not, a person reads the page.
flowchart TD
  U[Upload] --> S[Scan for viruses]
  S --> I[Page as an image]
  I --> O[Text recognition<br/>on our own server]
  O --> B[Black out Social<br/>Security numbers]
  B --> V[Vision model:<br/>value and copied line]
  V --> C{Line found in the<br/>recognized words?}
  C -- yes --> R[Reading, with its<br/>location highlighted]
  C -- no --> P[A person reads it]
```

| | Vision model alone | Text recognition alone | Both |
|---|---|---|---|
| Understands layout, stamps, checkboxes | Yes | Poorly | Yes |
| Says where on the page | Not reliably | Yes | Yes |
| Has an independent check | No, there is only its own answer | No, and it cannot say which date is the expiry date | Each checks the other |

It is important to turn each page into an image first, because a PDF can carry hidden text, and a model given the PDF would read it. The image contains only what a person would see.

Text recognition runs first, on our own server, so Social Security numbers can be blacked out before the page goes to anyone else. It will miss some on a bad scan, so the form also asks people not to send them.

The first model is Claude Haiku 5.5, and the second is [an open model from another company](../decisions.md#13-the-second-ai-is-an-open-model). Each is behind one function, so it can be changed. The demo calls the first with a key. A plan would run it [inside its own cloud account](costs.md#where-the-model-runs), without one. See [prices and the alternatives](costs.md).

## Notifications

**Built.** See [how it works](../architecture/notifications.md), including who is notified of what.

Three things are still open:

- **A daily summary for staff**, instead of an email for each file. It needs staff accounts.
- **Emails that bounce.** The email service finds out later and can report it. The report has to be checked, so that a stranger cannot send one.
- **The email vendor.** [Resend](https://resend.com/pricing) is free for 3,000 emails a month and 100 a day. If the plan needs a health data agreement with its email vendor, Amazon SES replaces it behind the same function. We could not confirm that SES drops duplicates, so that would need its own check.

## Logging and alerts

> Alerts are a mock-up for now. A page in the top bar, labeled as a mock-up, shows fictional alerts, and the app does not monitor for them yet. The log works.

There are two logs, because they have different users.

- **The file history** is for auditors. It has every change, and since 0.9.0 also who opened a file, who was refused, who acted as someone else, and who downloaded the log. Sign-ins have [their own log](../architecture/accounts.md#what-is-kept). Role changes come with staff accounts.
- **The system log** is for whoever runs the system. It covers errors, slow sources, failed emails and model spending. It is not built.

| Alert | When | Who |
|---|---|---|
| A signed file no longer matches its hash | Once | Administrator and compliance, immediately |
| Many failed sign-ins on one account | 10 in 15 minutes | Administrator |
| Someone opens far more Data Bank results than usual | 20 in an hour | Compliance |
| A source has been unavailable | 24 hours | Coordinators |
| Emails are failing | 5 in an hour | Administrator |
| Model spending is near its limit | 80% | Administrator |
| A legal deadline will be missed | 2 days before | Coordinator and compliance |
| Monthly monitoring has not run | Day 28 | Compliance |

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

Each step ships separately, with its tests, its changelog entry and its deployment.

1. **Accounts.** Sign up, sign in, invitations, sessions. The demo menu stays, in its own area.
2. **Guided application**, with the NPI registry and signing. Done for individuals and organizations.
3. **Recruiting.** Look up, invite, follow. Done.
4. **Upload and live reading**, with spending limits from the first day.
5. **Notifications and email.** Done for applicants.
6. **Admin log and alerts.**
7. **Background source checks**, starting with the one real source that is free.

Accounts come first because every other step needs to know who the user is.

## Questions for the plan

| Question | Who can answer | What depends on it |
|---|---|---|
| Is this health data under HIPAA? Most of it is about providers, but applicants answer health questions | Privacy officer | Hosting plan, agreements with vendors |
| Which cloud does the plan use, and does its health data agreement cover the AI model by name? | IT and the privacy officer | Where the model runs |
| Does the plan have its own sign-in for staff? | IT | Accounts |
| Which application form does the plan accept? | Compliance | The questions |
| Who should get each alert, and how fast? | Compliance | Alerts |
| May the system send a denial notice, or does counsel send it? | Counsel | Notices |
