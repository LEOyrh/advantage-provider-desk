// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";

/** The locks that a change takes before it reads anything. The whole order, and the reason for it, is in unit-of-work.ts. */

/**
 * Takes the account, then its desk, before anything on that desk, because that is the order in which they are deleted. The
 * other way round, the two could wait for each other, and the database would stop one of them.
 */
export async function holdOwner(tx: Db, ws: string): Promise<void> {
  await tx.query("select 1 from credentialing.account where id = (select account_id from credentialing.workspace where id = $1) for key share", [ws]);
  await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ws]);
}

/** For a change that can reach any file of a desk. The desk first, then its files, always in this order. */
export async function holdFiles(tx: Db, ws: string): Promise<void> {
  await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ws]);
  await tx.query("select id from credentialing.credential_case where workspace_id = $1 order by id for no key update", [ws]);
}
