# System overview

The system is one Next.js app and one Postgres database. A plain function called `evaluate` turns the evidence on a file into a status. AI and outside sources can only add evidence, so they cannot set a status themselves.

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
  C --> D[(Postgres<br/>evidence and guards)]
  D --> E[evaluate<br/>evidence in, status out]
  Y[Policy<br/>rules as data] --> E
  E --> P[Pages]
  E --> F[Directory and<br/>claims system]
```

Commands run `evaluate` before each change, so they use the current state of the file even if the page is out of date.

| Component | Job | Code |
|---|---|---|
| Pages | Load a file, evaluate it and show it | [src/app](../../src/app) |
| Server actions | Receive every form that changes something, check that it is valid and identify the user | [actions.ts](../../src/app/actions.ts), and similar files for accounts and applications |
| Accounts | Sign-up, sign-in, limits and the account log | [accounts.ts](../../src/server/accounts.ts), [explained](accounts.md) |
| Application | Asks for one part at a time. When the applicant signs, the answers become a file | [applications.ts](../../src/server/applications.ts), [explained](../product/applying.md) |
| Commands | Every change to a file, whether it comes from a person, an AI reading or a source. Each command is one transaction and includes its log entry | [commands.ts](../../src/server/commands.ts) |
| Notices | Decide who needs to know about a change, and send the matching email | [notices.ts](../../src/domain/notices.ts), [outbox.ts](../../src/server/outbox.ts), [explained](notifications.md) |
| Evaluate | Applies the policy to the evidence on a given date, and returns items, issues and next steps | [evaluate.ts](../../src/domain/evaluate.ts) |
| Policy | What the plan requires. Each rule names its source, which is a regulation, an NCQA standard or the plan's own choice | [policy.ts](../../src/domain/policy.ts) |
| Quote check | Confirms that the value is in the document | [ground.ts](../../src/domain/ground.ts) |
| Sources | One function that checks outside sources. The sources are simulated here, apart from [the NPI registry](../../src/sources/registry.ts) | [sources](../../src/sources/index.ts) |
| Directory and claims | Sends the updates that follow from a decision. The latest update about a provider is shown as not received until the claims system returns a receipt | [feed.ts](../../src/domain/feed.ts), [explained](feed.md) |
| Database | Stores evidence, and refuses changes that break a rule | [001_init.sql](../../db/migrations/001_init.sql) |

## Four design rules

**1. The rules have no outside dependencies.** `src/domain` does not import a database, a framework, AI or a clock. The same file and the same date always give the same result, and the tests can run the rules without a database or the rest of the app.

**2. The app calculates the status and does not save it.** There is no stored "verified" column that could become out of date. See [Rules engine](rules-engine.md).

**3. Evidence is added and never edited.** When someone corrects a value, the correction is stored next to the original. See [Data model](data-model.md).

**4. The rules about who may sign and what may change are enforced twice.** The app refuses the action and explains why. If a bug lets the action through, the database still blocks any change to past records and any decision signed by someone who worked on the file. See [Security](security.md#where-each-rule-is-enforced).

## What is replaceable

| Piece | Today | Could become | What changes |
|---|---|---|---|
| User identity | [Accounts](accounts.md) for applicants, and a menu for staff in the demo | The plan's sign-in for staff | [session.ts](../../src/server/session.ts) |
| Reading | Recorded for the sample files. Live for [scans](reading.md#scans-and-handwriting) and for sample documents in a file that you open yourself | Live reading for every document, with other models if needed | One line for each model in [readers.ts](../../src/extraction/readers.ts) |
| A source | Simulated results, apart from the NPI registry | An API, a monthly file, a vendor or a person | One adapter behind [ask](../../src/sources/index.ts) |
| Claims system | A simulated system with its own tables | The plan's claims system | [claims.ts](../../src/payer/claims.ts) |
| Database | Neon | Any hosted Postgres | A connection string |

A vendor, an API or a phone call would each produce the same kind of record, with the source, the result, the date and the method. The plan could switch between them without changing the rules or the screens.

## Where it runs

```mermaid
%% A visitor reaches Vercel, which serves the docs as static files and runs the app in one region next to Neon Postgres
flowchart LR
  V[Visitor] --> E[Vercel network]
  E -- docs --> S[Static files]
  E -- app --> F[Functions<br/>Washington, D.C.]
  F --> N[(Neon Postgres<br/>same region)]
```

Vercel can also call the app once an hour to process [deadlines](notifications.md#deadline-reminders), waiting emails and waiting updates for the claims system. The hourly call is turned off in the demo, where waiting emails and updates are sent with the next change.

These docs are built ahead of time, so they load even if the database is unavailable. The one exception is [Deployments](/docs/deployments), which shows a message when it cannot reach the database.

## Size

The rules, commands and pages are about 14,000 lines of code, with no workflow engine and no second service. The only message queues are two tables, one for emails and one for updates to the claims system. [Our decision about this](../decisions.md#10-one-nextjs-app-and-one-postgres) explains why, and what the drawbacks are.
