# Setup

The only requirement is Node 24. The [license](reference/license.md) lets you run an unmodified copy to evaluate it.

```bash
git clone https://github.com/LEOyrh/advantage-provider-desk
cd advantage-provider-desk
npm install
npm run dev
```

Open http://localhost:3000. Without a `DATABASE_URL`, the app runs a real Postgres inside its own process ([PGlite](https://pglite.dev)). The data is deleted when you stop the app.

## Commands

| Command | What it does | Takes about |
|---|---|---|
| `npm run dev` | Starts the app on your computer | |
| `npm test` | Tests the rules, commands, accounts, database guards and these docs, against a real Postgres | 2 to 8 minutes |
| `npm run typecheck` | Checks types | 10 seconds |
| `npm run lint` | Checks style and common mistakes | 10 seconds |
| `npm run break` | Breaks each safeguard on a list, in a copy, and expects a test to fail. See [why](engineering/testing.md#testing-the-safeguards) | most of an hour |
| `npm run walk` | Tests the finished site in Chrome, at desktop and phone size. Needs `npm run build` first. [What it does](engineering/testing.md#browser-tests) | 3 minutes |
| `npm run eval` | Scores the recorded AI readings against the known answers | 1 second |
| `npm run record` | Has both AI models read the seven scans again, and scores them. Needs access to both, as described below. Costs about a cent | 1 minute |
| `npm run lessons` | Reads two pages with and without a note from a person, and counts the correct values. Needs a Claude key. Costs about five cents | 1 minute |
| `npm run vectors` | Converts the words of each scan into numbers again, to compare pages. Needs access to the second AI. Only needed after `npm run words` | A few seconds |
| `npm run words` | Saves the words on each scan again, with Tesseract. The site uses them only when Tesseract can't run. Only needed after a scan has changed | A few seconds |
| `npm run extract` | Runs the model again on the sample documents whose prompt has changed. Add `-- all` for every document. Needs the Claude command line tool, signed in | |
| `npm run count` | Counts Oklahoma's Medicare providers again, from CMS. The [costs](version-2/costs.md) start from this count | 10 seconds |
| `npm run map` | Draws the county map again from the Census Bureau's borders. Only needed if the map has to look different | 1 second |
| `npm run files` | Prints every sample file and its result under the rules | 1 second |
| `npm run migrate` | Brings a hosted database up to date. Needs `DATABASE_URL` | |

## Settings

| Variable | Needed | What it does |
|---|---|---|
| `DATABASE_URL` | Only when hosted | The address of the Postgres database. `POSTGRES_URL` works too |
| `AUTH_SECRET` | Only when hosted | Signs cookies and links. Any 32 random characters or more. Changing it signs everyone out and resets the count of attempts |
| `RESEND_API_KEY` | Only when hosted | Sends the emails. A key that can only send, for one domain, is enough |
| `CRON_SECRET` | Only for the hourly run, which is off on the demo | Allows only the host to start [the hourly run](architecture/notifications.md#deadline-reminders). Any 16 random characters or more. Without it, that address refuses every request |
| `ANTHROPIC_API_KEY` | No | Lets the first AI read [a scan](architecture/reading.md#scans-and-handwriting) live. Without it, the page shows recorded answers and says so |
| `VERCEL_OIDC_TOKEN` | No | Does the same for the second AI. Vercel adds one to every request, so the hosted site needs no setting. On your computer, `vercel env pull` gets one for twelve hours |
| `SITE_URL` | No | The address used for links in emails on your own computer. If it is not set, the app uses `http://localhost:3000` |

Without the secret or the email key, a hosted site shows that accounts are not open yet. On your own computer, emails are printed in the terminal.

Vercel adds a few variables of its own, such as `VERCEL_ENV` and `VERCEL_DEPLOYMENT_ID`. The [release script](engineering/deploying.md) uses them to record each deployment. The NPI registry needs no key.

## Folder structure

```text
src/domain       The rules. No AI, no database, no clock. Start with evaluate/index.ts
src/extraction   What the AI is asked, how its answer is checked, what it said
src/server       Everything a person can do, each in one transaction with its log entry
src/sources      Simulated boards and federal lists, and the real NPI registry
src/payer        The simulated claims system
src/db, db       Loading and saving, and the tables with their guards
src/seed         The fictional people and documents
src/app          Pages
src/components   The parts of the pages
src/guide        The guided tour and the explanations of terms
src/geo          The counties and towns for the map of Oklahoma
src/motion       The animations
src/docs, docs   This documentation, and the pages it is made from
```

## Suggested reading order for the code

1. [types.ts](../src/domain/types.ts) defines the terms the system uses.
2. [policy.ts](../src/domain/policy.ts) lists what the plan requires, as data.
3. [evaluate](../src/domain/evaluate/index.ts) takes the evidence and returns the status and issues.
4. [commands.ts](../src/server/commands.ts) contains the actions people can take. [unit-of-work.ts](../src/server/unit-of-work.ts) contains what they have in common: the role check, the transaction and the log entry. The locks it takes are in [locks.ts](../src/server/locks.ts).
5. [001_init.sql](../db/migrations/001_init.sql) contains the rules the database enforces.
