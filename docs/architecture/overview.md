# System overview

One Next.js app and one Postgres database. In the middle is an ordinary function, `evaluate`, that turns evidence into a status. AI and outside sources sit at the edge and can only add evidence.

## The parts

```mermaid
%% Changes from the browser, readings from the model and answers from sources all pass through commands into Postgres. Evaluate reads the evidence and the policy. The pages show what it says, and the directory and claims are told what follows from it.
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
  E --> F[Directory and claims]
```

Everything above the database adds evidence. Everything below it reads. Commands also run `evaluate` before each change, so they act on the file as it is and not as the page showed it.

| Part | Job | Code |
|---|---|---|
| Pages | Load a file, evaluate it, show it | [src/app](../../src/app) |
| Server actions | The only way in from a browser. Check the shape of the form, find out who is asking | [actions.ts](../../src/app/actions.ts), and files like it for accounts and applications |
| Accounts | Sign up, sign in, limits and their log | [accounts.ts](../../src/server/accounts.ts), [explained](accounts.md) |
| Application | One question at a time, then a signature that turns the answers into a file | [applications.ts](../../src/server/applications.ts), [explained](../product/applying.md) |
| Commands | Everything a person can do. One transaction each, with its log line | [commands.ts](../../src/server/commands.ts) |
| Notices | Who has to know about a change, and the email that goes with it | [notices.ts](../../src/domain/notices.ts), [outbox.ts](../../src/server/outbox.ts), [explained](notifications.md) |
| Evaluate | Evidence and a date in, lines, problems and next steps out | [evaluate.ts](../../src/domain/evaluate.ts) |
| Policy | What the plan requires, with the regulation behind each rule | [policy.ts](../../src/domain/policy.ts) |
| Quote check | Is the value really in the document? | [ground.ts](../../src/domain/ground.ts) |
| Sources | One function that asks the outside world. Simulated here, apart from [the NPI registry](../../src/sources/registry.ts) | [sources](../../src/sources/index.ts) |
| Directory and claims | What follows from a decision, sent until there is a receipt | [feed.ts](../../src/domain/feed.ts), [explained](feed.md) |
| Database | Keeps evidence, and refuses changes that break a rule | [001_init.sql](../../db/migrations/001_init.sql) |

## Four properties the design protects

**1. The rules have no outside dependencies.** `src/domain` imports no database, no framework, no AI and no clock. The same file and the same date always give the same answer, which is why the rules can be tested in milliseconds and argued about without running the app.

**2. Status is worked out, never saved.** There is no "verified" column to fall out of date. [Rules engine](rules-engine.md).

**3. Evidence only grows.** Rows are added, never edited. A correction sits next to what it corrects. [Data model](data-model.md).

**4. The rules about who signs and what may change are held twice.** The app explains them and the database enforces them, so a bug in the app cannot take a signature from someone who worked on the file, or rewrite history. [Security](security.md#where-each-rule-is-enforced).

## What is replaceable

| Piece | Today | Could become | What changes |
|---|---|---|---|
| Who is asking | A menu, in the demo | [Accounts](accounts.md), or the plan's sign-in | [session.ts](../../src/server/session.ts) |
| Reading | A recorded run for the sample files. Live for [scans](reading.md#scans-and-handwriting), and for papers on a file that somebody opened here | Live for every document, with other models | One line for each model in [readers.ts](../../src/extraction/readers.ts) |
| A source | Simulated answers | An API, a monthly file, a vendor, or a person | One adapter behind [ask](../../src/sources/index.ts) |
| Claims | A stand-in with tables of its own | The plan's claims system | [claims.ts](../../src/payer/claims.ts) |
| Database | Neon | Any hosted Postgres | A connection string |

A vendor, an API and a person on the phone all produce the same kind of record: who was asked, what they said, when, and how. The plan can move from one to another without touching the rules or the screens.

## Where it runs

```mermaid
%% A visitor reaches Vercel, which serves the docs as static files and runs the app in one region next to Neon Postgres
flowchart LR
  V[Visitor] --> E[Vercel network]
  E -- docs --> S[Static files]
  E -- app --> F[Functions<br/>Washington, D.C.]
  F --> N[(Neon Postgres<br/>same region)]
```

Vercel can also call the app once an hour, for [deadlines](notifications.md#deadlines-and-silence), and for emails and messages to claims that wait. On the demo that is off.

These docs are built ahead of time, so they load even if the database is down. The one exception is [Deployments](/docs/deployments), which reads the database and says so if it cannot.

## Size

The rules, commands and pages are small on purpose. One person can read them in an afternoon. There is no workflow engine and no second service, and the only queues are two tables: emails, and what claims has to hear. [The decision to leave the rest out](../decisions.md#10-one-nextjs-app-and-one-postgres) names what it costs.
