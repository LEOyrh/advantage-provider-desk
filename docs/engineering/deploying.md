# Deploying

This page describes how a change gets to the live site, and how to undo a release.

## Release process

```mermaid
%% A branch becomes a pull request, passes the checks and is merged. A person starts the release. The build runs first, then the migrations. The deployment is recorded, the version goes live, and a person checks the live site.
flowchart TD
  A[Branch] --> B[Pull request]
  B --> C{Types, lint, tests,<br/>build, browser<br/>test}
  C -- failed --> A
  C -- passed --> D[Merge]
  D --> R[A person starts<br/>the release]
  R --> E[Build on Vercel]
  E --> F[Update the database]
  F --> G[Record the deployment]
  G --> H[Goes live]
  H --> I[Check the live site]
```

## Before a release

1. Set the new version in `package.json`.
2. Add it to the top of the [changelog](../changelog.md), with what changed, why, and how it was checked. A test fails if the two versions differ.
3. Update the pages that the change made incorrect.

## Releasing

```bash
vercel deploy --prod
```

The command uploads the folder you run it from, so run it from an up-to-date `main`.

Vercel runs [release.ts](../../scripts/release.ts) instead of a plain build. The script does three things in order:

1. **Builds.** If the build fails, the script stops.
2. **Runs new migrations**, each in a transaction.
3. **Records the deployment** with its id, version, commit and message, which appear on the Deployments page. The row is written moments before the version goes live. In the rare case that Vercel fails after that, the page shows a release that was never live.

If any step fails, the last version stays live. Previews only build and never change the live database.

## Migrations and old code

Between step 2 and going live, the old version runs on the new tables for a few seconds. After a rollback to an older version, it does so for longer. For this reason a migration only adds. Removing a column takes two releases, one that stops using it and a later one that drops it.

## Rolling back

```bash
vercel rollback <address of the last good deployment>
```

This restores that deployment in seconds. The database keeps its newer tables, which the older code ignores.

Versions from before migration 018 cannot save the second review of a decline. If you go back to one of them, the database refuses new declines, and it refuses to approve a file while a decline is waiting. Nothing is saved in either case, and all other decisions work.

The same versions do not support the letters that can replace a facility's license or policy. A facility that was approved with one would have an open item again, so look at those files before you go back.

A password change still writes its email to the database, and that email is sent once the newer version is back. A rollback does not run a build, so it adds no row to the Deployments page. Record it in the changelog.

## Where things are hosted

| What | Where |
|---|---|
| App and docs | Vercel, Northern Virginia. Vercel calls this region Washington, D.C. (iad1) |
| Database | Neon Postgres, same region |
| Secrets | Vercel's environment settings. None are in the repository, and GitGuardian scans every pull request for them |
| Logs | Vercel's runtime logs |
| Hourly run | Off on the demo |

## The hourly run

The [hourly run](../architecture/notifications.md#deadline-reminders) is safe to repeat. To switch it on:

1. Set `CRON_SECRET` in Vercel to 16 random characters or more.
2. Add `"crons": [{ "path": "/api/sweep", "schedule": "7 * * * *" }]` to [vercel.json](../../vercel.json).
3. Deploy. Vercel calls the live site only.

On Vercel's free plan [a job can run once a day at most](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), and a deployment with an hourly one fails. The same page says that Schedules will replace cron jobs.

## Troubleshooting

| Problem | What to check | What to do |
|---|---|---|
| The demo shows an error, but the docs load | Neon's status page, then the runtime logs | If the database is fine, go back one version |
| The build failed | The build log | Fix it. Nothing changed for visitors |
| The demo reports that too many people are opening it | The limits in [workspace.ts](../../src/server/workspace.ts) | Wait a minute, or up to a day for one address. You can also raise the limits |
| A visitor gets a 403 page | Where they are. A rule in Vercel's firewall, called “Only Texas and Oklahoma”, blocks every other state and country. A VPN or a phone network can make someone look as if they are somewhere else | Change the rule or turn it off in Vercel. This takes effect without a new deployment |
| Emails are not delivered | The spam folder, then `failed_because` in the `outbox` table | Fix the cause. Any email first tried less than 20 hours ago is sent with a change after its wait, which is four hours at most |
| The hourly run returns 401 | `CRON_SECRET` in Vercel's settings | Set it and deploy again |
| A decided file reports that its evidence no longer matches | That file's log | Treat it as an incident. Someone changed the decision or its evidence without using the app |
