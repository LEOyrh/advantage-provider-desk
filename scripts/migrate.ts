// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { getDb, migrate } from "../src/db/client";

/** Brings the hosted database up to date. Needs DATABASE_URL. */

async function main() {
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) throw new Error("Set DATABASE_URL first.");
  const ran = await migrate(await getDb());
  console.log(ran.length ? `Ran ${ran.join(", ")}` : "Already up to date.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
