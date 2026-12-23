# Run it yourself

You need Node 24 and nothing else. The [license](reference/license.md) lets you run an unmodified copy to evaluate it.

```bash
git clone https://github.com/LEOyrh/advantage-provider-desk
cd advantage-provider-desk
npm install
npm run dev
```

Open http://localhost:3000. Without a `DATABASE_URL`, the app runs a real Postgres inside its own process ([PGlite](https://pglite.dev)). The data is gone when you stop it.

## Commands

| Command | What it does | Takes about |
|---|---|---|
| `npm run dev` | Starts the app on your computer | |
| `npm test` | Rules, commands, accounts, database guards and these docs, against a real Postgres | 30 seconds |
| `npm run typecheck` | Checks types | 10 seconds |
| `npm run lint` | Checks style and common mistakes | 10 seconds |
| `npm run break` | Breaks each safeguard on a list, in a copy, and expects a test to go red. [Why](engineering/testing.md#breaking-things-on-purpose) | 20 minutes |
| `npm run eval` | Scores the recorded AI readings against the known answers | 1 second |
| `npm run extract` | Runs the model on every sample document again. Needs the Claude command line tool, signed in | |
| `npm run count` | Counts Oklahoma's Medicare providers again, from CMS. The [costs](version-2/costs.md) start from it | 10 seconds |
| `npm run files` | Prints every sample file and what the rules say about it | 1 second |
| `npm run migrate` | Brings a hosted database up to date. Needs `DATABASE_URL` | |

## Settings

| Variable | Needed | What it does |
|---|---|---|
| `DATABASE_URL` | Only when hosted | Where Postgres is. `POSTGRES_URL` works too |
| `AUTH_SECRET` | Only when hosted | Signs cookies and links. Any 32 random characters or more. Changing it signs everyone out and resets the count of tries |
| `RESEND_API_KEY` | Only when hosted | Sends the emails. A key that can only send, for one domain, is enough |
| `CRON_SECRET` | Only for the hourly run, which is off on the demo | Lets the host, and nobody else, start [the hourly run](architecture/notifications.md#deadlines-and-silence). Any 16 random characters or more. Without it, that address answers nobody |
| `SITE_URL` | No | Where links in emails point on your own computer. `http://localhost:3000` if not set |

Without the secret or the email key, a hosted site says that accounts are not open yet. On your own computer, emails are printed in the terminal.

Vercel adds a few of its own, such as `VERCEL_ENV` and `VERCEL_DEPLOYMENT_ID`. The [release script](engineering/deploying.md) uses them to record each deployment. There is no key for an AI model, because the public site makes no AI calls, and none for the NPI registry, which needs no key.

## Where things are

```text
src/domain       The rules. No AI, no database, no clock. Start with evaluate.ts
src/extraction   What the AI is asked, how its answer is checked, what it said
src/server       Everything a person can do, each in one transaction with its log line
src/sources      Simulated boards and federal lists, and the real NPI registry
src/db, db       Loading and saving, and the tables with their guards
src/seed         The made-up people and documents
src/app          Pages
src/docs, docs   This documentation, and the pages it is made from
```

## Read the code in this order

1. [types.ts](../src/domain/types.ts): the words the system uses.
2. [policy.ts](../src/domain/policy.ts): what the plan requires, as data.
3. [evaluate.ts](../src/domain/evaluate.ts): evidence in, status and problems out.
4. [commands.ts](../src/server/commands.ts): what people can do.
5. [001_init.sql](../db/migrations/001_init.sql): what the database refuses.
