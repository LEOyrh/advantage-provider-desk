# Deploying

How a change gets to the live site, and how to take it back.

## The path

```mermaid
%% A branch becomes a pull request, passes the checks and is merged. A person starts the release. The build runs first, then migrations, then the deployment is recorded, then it goes live.
flowchart TD
  A[Branch] --> B[Pull request]
  B --> C{Types, lint, tests,<br/>build, a walk in<br/>a browser}
  C -- red --> A
  C -- green --> D[Merge]
  D --> R[A person starts<br/>the release]
  R --> E[Build on Vercel]
  E --> F[Update the database]
  F --> G[Record the deployment]
  G --> H[Goes live]
  H --> I[Look at it, live]
```

## Before a release

1. Set the new version in `package.json`.
2. Add it to the top of the [changelog](../changelog.md): what changed, why, and how it was checked. A test fails if the two versions differ.
3. Update the pages the change made untrue.

## Releasing

```bash
vercel deploy --prod
```

It uploads the folder you run it from, so run it from an up-to-date `main`.

Vercel runs [release.ts](../../scripts/release.ts) instead of a plain build. It does three things in order:

1. **Builds.** If that fails, nothing else happens.
2. **Runs new migrations**, each in a transaction.
3. **Records the deployment**: its id, version, commit and message. They appear on the Deployments page. The row is written moments before the version goes live, so in the rare case that Vercel fails after that, the page shows a release that never served anyone.

If any step fails, the last version stays live. Previews only build. They never touch the live database.

## Migrations and old code

Between step 2 and going live, the old version runs on the new tables for a few seconds. After going back to an older version, it does so for longer. So a migration only adds. Removing a column takes two releases: one that stops using it, and a later one that drops it.

## Going back

```bash
vercel rollback <address of the last good deployment>
```

This puts that deployment back in seconds. The database keeps its newer tables, which the older code ignores. One thing goes on: a new password still writes its email, and that goes out once the newer version is back. Going back builds nothing, so it adds no row to the Deployments page. Write it in the changelog.

## Where things live

| What | Where |
|---|---|
| App and docs | Vercel, Washington, D.C. (iad1) |
| Database | Neon Postgres, same region |
| Secrets | Vercel's environment settings. None are in the repository, and GitGuardian scans every pull request for them |
| Logs | Vercel's runtime logs |
| Hourly run | Off on the demo |

## The hourly run

[What it does](../architecture/notifications.md#deadlines-and-silence) is safe to repeat. To switch it on:

1. Set `CRON_SECRET` in Vercel to 16 random characters or more.
2. Add `"crons": [{ "path": "/api/sweep", "schedule": "7 * * * *" }]` to [vercel.json](../../vercel.json).
3. Deploy. Vercel calls the live site only.

On Vercel's free plan [a job can run once a day at most](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), and a deployment with an hourly one fails. The same page says that Schedules will replace cron jobs.

## If something is wrong

| You see | Look at | Then |
|---|---|---|
| The demo shows an error, the docs load | Neon's status page, then the runtime logs | If the database is fine, go back one version |
| The build failed | The build log | Fix it. Nothing changed for visitors |
| "Too many people are opening it" | The limits in [workspace.ts](../../src/server/workspace.ts) | Wait a minute, or up to a day for one address. Or raise them |
| Emails do not arrive | The spam folder, then `failed_because` in the `outbox` table | Fix the cause. Whatever was first tried less than 20 hours ago goes out with a change after its wait, which is four hours at most |
| The hourly run answers 401 | `CRON_SECRET` in Vercel's settings | Set it and deploy again |
| A decided file says its evidence no longer matches | That file's log | Treat it as an incident. Somebody changed the decision or its evidence around the app |
