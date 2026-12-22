# Deploying

How a change gets to the live site, and how to take it back.

## The path

```mermaid
%% A branch becomes a pull request, passes the checks, is merged, and is deployed. The build runs first, then migrations, then the deployment is recorded, then it goes live.
flowchart TD
  A[Branch] --> B[Pull request]
  B --> C{Types, lint, tests,<br/>build}
  C -- red --> A
  C -- green --> D[Merge]
  D --> E[Build on Vercel]
  E --> F[Update the database]
  F --> G[Record the deployment]
  G --> H[Goes live]
  H --> I[Walk through it<br/>in a browser]
```

## Before a release

1. Set the new version in `package.json`.
2. Add it to the top of the [changelog](../changelog.md): what changed, why, and how it was checked. A test fails if the two versions differ.
3. Update the pages the change made untrue.

## Releasing

```bash
vercel deploy --prod
```

Vercel runs [release.ts](../../scripts/release.ts) instead of a plain build. It does three things in order:

1. **Builds.** If that fails, nothing else happens.
2. **Runs new migrations**, each in a transaction.
3. **Records the deployment**: its id, version, commit and message. They appear on the Deployments page.

If any step fails, the last version stays live. Previews only build. They never touch the live database.

## Migrations and old code

Between step 2 and going live, the old version runs on the new tables for a few seconds. After going back to an older version, it does so for longer. So a migration only adds. Removing a column takes two releases: one that stops using it, and a later one that drops it.

## Going back

```bash
vercel rollback <address of the last good deployment>
```

This puts that deployment back in seconds. The database keeps its newer tables, which the older code ignores. Going back builds nothing, so it adds no row to the Deployments page. Write it in the changelog.

## Where things live

| What | Where |
|---|---|
| App and docs | Vercel, Washington, D.C. (iad1) |
| Database | Neon Postgres, same region |
| Secrets | Vercel's environment settings. None are in the repository, and GitGuardian scans every pull request for them |
| Logs | Vercel's runtime logs |

## If something is wrong

| You see | Look at | Then |
|---|---|---|
| The demo shows an error, the docs load | Neon's status page, then the runtime logs | If the database is fine, go back one version |
| The build failed | The build log | Fix it. Nothing changed for visitors |
| "Too many people are opening it" | The limits in [workspace.ts](../../src/server/workspace.ts) | Wait a minute, or raise them |
| A decided file says its evidence no longer matches | That file's log | Treat it as an incident. Somebody changed stored evidence around the app |
