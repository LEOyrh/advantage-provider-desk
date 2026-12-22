// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { spawnSync } from "node:child_process";
import { getDb, migrate } from "../src/db/client";
import { recordDeployment } from "../src/db/deployments";
import pkg from "../package.json";

/**
 * What Vercel runs instead of `next build`. A preview only builds. A production build then updates the database and
 * writes down that this version went live. The build comes first, so a broken one changes nothing.
 */

async function main() {
  const built = spawnSync("npx", ["next", "build"], { stdio: "inherit", shell: true });
  if (built.status !== 0) process.exit(built.status ?? 1);
  if (process.env.VERCEL_ENV !== "production") return;

  const db = await getDb();
  const ran = await migrate(db);
  console.log(ran.length ? `Database: ran ${ran.join(", ")}` : "Database: already up to date");
  await recordDeployment(db, {
    id: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_URL!,
    version: pkg.version,
    commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
    message: process.env.VERCEL_GIT_COMMIT_MESSAGE || null,
  });
  console.log(`Recorded version ${pkg.version}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
