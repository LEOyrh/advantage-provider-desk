# System overview

Advantage Provider Desk is one Next.js app with one Postgres database. A plain function called `evaluate` turns the evidence on a file into a status. AI and outside sources can only add evidence, so they can't set a status themselves.

## Components

```mermaid
%% Input from the browser, readings from the AI model and results from sources all go through commands into Postgres. The evaluate function reads the evidence and the policy. The pages show its result, and the directory and the claims system are updated from it.
flowchart TB
  B[Browser] --> A[Server actions<br/>check the form]
  M[AI model] --> G[Quote check]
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

The diagram covers evidence only, so accounts, applications and notices are listed in the table below. Commands also run `evaluate` before each change, so they use the current state of the file even if the page is out of date.

| Component | Job | Code |
|---|---|---|
| Pages | Load a file, evaluate it and show it | [src/app](../../src/app) |
| Server actions | Receive every form that changes something, check that it is valid and identify the user | [actions.ts](../../src/app/actions.ts), and similar files for accounts and applications |
| Accounts | Handle sign-up and sign-in, limit the number of attempts and emails, and keep the account log | [accounts.ts](../../src/server/accounts.ts), [explained](accounts.md) |
| Application | Asks for one part at a time. When the applicant signs, the answers become a file | [applications.ts](../../src/server/applications.ts), [explained](../product/applying.md) |
| Commands | Make every change to a file, whether it comes from a person, an AI reading or a source. Each command is one transaction and includes its log entry | [commands.ts](../../src/server/commands.ts) |
| Notices | Decide who needs to know about a change, and send the matching email | [notices.ts](../../src/domain/notices.ts), [outbox.ts](../../src/server/outbox.ts), [explained](notifications.md) |
| Evaluate | Applies the policy to the evidence on a given date, and returns the status of the file, its items and its issues | [evaluate](../../src/domain/evaluate/index.ts) |
| Policy | What the plan requires. Each rule cites a law, Medicare guidance or an NCQA standard, or is marked as the plan's own choice | [policy.ts](../../src/domain/policy.ts) |
| Quote check | Confirms that the value is in the document | [ground.ts](../../src/domain/ground.ts) |
| Sources | One function that looks up a provider in any outside source | [sources](../../src/sources/index.ts), [NPI registry](../../src/sources/registry.ts) |
| Directory and claims | Use the decisions, the rosters (who works where) and the status of each file to work out what the directory and the claims system need to know, and send it to them. An update is shown as not received until the claims system returns a receipt | [rules](../../src/domain/feed.ts), [sending](../../src/server/feed.ts), [explained](feed.md) |
| Database | Stores evidence, and enforces most of the rules about who may sign and what may change | [001_init.sql](../../db/migrations/001_init.sql) |

## Four design rules

**1. The credentialing rules have no outside dependencies.** `src/domain` doesn't import a database, a framework, AI or a clock. The same file and the same date always give the same result, and the tests can run the rules without a database or the rest of the app.

**2. The app calculates the status and doesn't save it.** There is no stored "verified" column that could become out of date. See [Rules engine](rules-engine.md).

**3. Evidence is added and never edited.** When someone corrects a value, the correction is stored next to the original. See [Data model](data-model.md).

**4. Most rules about who may sign and what may change are enforced twice.** The app refuses the action and explains why, and the database refuses it too if a bug in the app lets it through. See [Security](security.md#where-each-rule-is-enforced).

## What is replaceable

| Piece | Today | Could become | What changes |
|---|---|---|---|
| User identity | [Accounts](accounts.md) for applicants, and a menu for staff in the demo | The plan's sign-in for staff | [session.ts](../../src/server/session.ts) |
| Reading | Recorded for the sample files. Live for [scans](reading.md#scans-and-handwriting) and for the sample documents you send when you apply yourself | Live reading for every document, with other models if needed | One line for each model in [readers.ts](../../src/extraction/readers.ts) |
| A source | Simulated results, apart from the NPI registry | An API, a monthly file, a vendor or a person | One adapter behind [ask](../../src/sources/index.ts), and the commands that call it. A real source has to be asked before the database transaction starts, as the NPI registry already is |
| Claims system | A simulated system with its own tables | The plan's claims system | [claims.ts](../../src/payer/claims.ts) |
| Database | Neon | Any hosted Postgres with the pgvector extension. The app needs it to find the notes that staff wrote for the AI about similar pages | A connection string |

We store the same kind of record whether a result comes from a vendor, an API or a phone call. It has the source, the result, the date and the method, so the plan could switch between them without changing the rules or the screens.

## Where it runs

```mermaid
%% A visitor reaches Vercel, which serves the docs as static files and runs the app in one region next to Neon Postgres
flowchart LR
  V[Visitor] --> E[Vercel network]
  E -- docs --> S[Static files]
  E -- app --> F[Functions<br/>Washington, D.C.]
  F --> N[(Neon Postgres<br/>same region)]
```

Vercel can call the app once an hour to process [deadlines](notifications.md#deadline-reminders), waiting emails and waiting updates for the claims system. The hourly call is turned off in the demo. Instead, the app checks the deadlines in each copy of the demo the first time someone opens it that day, and sends waiting emails and updates the next time someone saves a change. A coordinator can also press **Send again** for the claims system.

These docs are built ahead of time, so they load even if the database is unavailable. The one exception is the [Deployments](/docs/deployments) page, which reads its list from the database and shows a message if it can't.

## Size

The rules, commands and pages are about 14,000 lines of code. The prototype didn't need a workflow engine or a second service, because emails and updates to the claims system wait in two database tables until they are sent. A real version would need background jobs, because real sources can take longer to respond. See [our decision about this](../decisions.md#10-one-nextjs-app-and-one-postgres).
