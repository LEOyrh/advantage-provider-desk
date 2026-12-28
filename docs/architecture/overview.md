# System overview

Advantage Provider Desk is one Next.js app with one Postgres database. AI and outside sources add evidence to a provider's file. The credentialing rules, which are ordinary code, then work out the status from that evidence. An AI or a source can't set a status itself.

## Components

```mermaid
%% Input from the browser, readings from the AI model and results from sources all go through commands into Postgres. The evaluate function reads the evidence and the policy. The pages show its result, and the directory and the claims system are updated from it.
flowchart TB
  B[Browser] --> A[Server actions<br/>check the form]
  M[AI model] --> G[Value check]
  S[Boards, registries<br/>and lists] --> Q[Source adapters]
  A --> C[Commands<br/>role, lock, change, log]
  G --> C
  Q --> C
  C --> D[(Postgres<br/>evidence and constraints)]
  D --> E[evaluate<br/>evidence in, status out]
  Y[Policy<br/>rules as data] --> E
  E --> P[Pages]
  E --> F[Directory and<br/>claims system]
```

The diagram shows how evidence moves through the app. The table below also lists accounts, applications and notices. Before the app saves a change, it runs the rules again. So even if your page is out of date, the app works with what is in the file now.

| Part | What it does | Code |
|---|---|---|
| Pages | Load a file, run the rules and show the result | [src/app](../../src/app) |
| Server actions | Receive every form that changes something, check that it is filled in correctly and find out who sent it | [actions.ts](../../src/app/actions.ts), and similar files for accounts and applications |
| Accounts | Handle sign-up and sign-in, limit the number of attempts and emails, and keep a log of sign-ins | [accounts.ts](../../src/server/accounts.ts), [explained](accounts.md) |
| Application | Asks for one part at a time. When the applicant signs, the answers become a file | [applications.ts](../../src/server/applications.ts), [explained](../product/applying.md) |
| Commands | Make every change to a file, whether it comes from a person, an AI reading or a source. A change and its log entry are saved together or not at all | [commands.ts](../../src/server/commands.ts), [unit-of-work.ts](../../src/server/unit-of-work.ts) |
| Notices | Decide who needs to know about a change, and send the matching email | [notices.ts](../../src/domain/notices.ts), [outbox.ts](../../src/server/outbox.ts), [explained](notifications.md) |
| Evaluate | Compares the evidence with the policy on a given date, and returns the status of the file, its items and its issues | [evaluate](../../src/domain/evaluate/index.ts) |
| Policy | Lists what the plan requires. Each rule names the law, Medicare guidance or NCQA standard it comes from, or says that it is the plan's own choice | [policy.ts](../../src/domain/policy.ts) |
| Value check | Checks that each value the AI gives is really in the document | [ground.ts](../../src/domain/ground.ts), [fields.ts](../../src/domain/fields.ts), [explained](../product/ai.md#how-a-reading-is-checked) |
| Sources | One function that looks up a provider in any outside source | [sources](../../src/sources/index.ts), [NPI registry](../../src/sources/registry.ts) |
| Directory and claims | Use the decisions, the rosters (who works where) and the status of each file to work out what the directory and the claims system need to know. Then send it to them. The app shows an update as not received until the claims system returns a receipt | [rules](../../src/domain/feed.ts), [sending](../../src/server/feed.ts), [explained](feed.md) |
| Database | Stores the evidence, and enforces most of the rules about who may sign and what may change | [001_init.sql](../../db/migrations/001_init.sql) |

## Four design rules

**1. The credentialing rules work on their own.** The code in `src/domain` doesn't use a database, a framework, AI or the computer's clock. The same file and the same date always give the same result, so we can test the rules without starting the rest of the app.

**2. The app works out the status and doesn't save it.** A saved "verified" could become out of date, for example when a check expires. See [Rules engine](rules-engine.md).

**3. Evidence is added and never edited.** When someone corrects a value, the app stores the correction next to the original. See [Data model](data-model.md).

**4. Most rules about who may sign and what may change are checked twice.** The app refuses the action and explains why. If a bug in the app lets it through, the database refuses it. See [Security](security.md#where-each-rule-is-enforced).

## What can be replaced

| Part | Today | Could become | What changes in the code |
|---|---|---|---|
| Sign-in | [Accounts](accounts.md) for applicants, and a menu for staff in the demo | The plan's own sign-in for staff | [session.ts](../../src/server/session.ts) |
| Reading documents | Saved answers for the sample files. Live for [scans](reading.md#scans-and-handwriting) and for the sample documents you send when you apply yourself | Live reading for every document, with other models if needed | One line for each model in [readers.ts](../../src/extraction/readers.ts) |
| A source | Simulated results, apart from the NPI registry | An API, a monthly file, a vendor or a person | One adapter behind [ask](../../src/sources/index.ts), and the commands that call it. A real source has to respond before the database transaction starts |
| Claims system | A simulated system with its own tables | The plan's claims system | [claims.ts](../../src/payer/claims.ts) |
| Database | Neon | Any hosted Postgres with the pgvector extension, which finds the notes that staff wrote for the AI about similar pages | A connection string |

The app saves every source result in the same form, whether it came from a vendor, an API or a phone call: the source, the result, the date and the method. So the plan could switch between them without changing the rules or the screens.

## Where it runs

```mermaid
%% A visitor reaches Vercel, which serves the docs as static files and runs the app in one region next to Neon Postgres
flowchart LR
  V[Visitor] --> E[Vercel network]
  E -- docs --> S[Static files]
  E -- app --> F[Functions<br/>Northern Virginia]
  F --> N[(Neon Postgres<br/>same region)]
```

The app and the database run in Northern Virginia. Vercel calls this region Washington, D.C. (iad1).

Vercel can start a job in the app once an hour. It creates [reminders about deadlines](notifications.md#deadline-reminders) and sends the emails and claims updates that are still waiting. We turned this job off in the demo. Instead, the app checks the deadlines the first time someone opens a copy of the demo that day, and it sends what is waiting the next time someone saves a change. For the claims system, a coordinator can also press **Send again**.

The demo sends real emails only to people who sign up with an email address. They get a link when they sign up or reset their password. They also get a short email when their password changes, or when there is news about their own application. The staff in the demo are fictional, so the app shows them notices but sends them no emails. See [Notifications](notifications.md).

These docs are built ahead of time, so they load even if the database is down. Only the [Deployments](https://advantage-provider-desk.leoyrh.com/docs/deployments) page needs the database, and it shows a message if it can't read its list.

## Size

The app is about 28,000 lines of code without the tests. The prototype doesn't need a workflow engine or a second service, because emails and claims updates wait in two database tables until they are sent. A real version would need background jobs, because real sources can take longer to respond. See [our decision about this](../decisions.md#10-one-app-and-one-database).
