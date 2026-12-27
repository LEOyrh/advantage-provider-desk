// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";

/** The locks a change takes before it reads anything. The full order and the reason for it are in unit-of-work.ts. */

/**
 * Locks the account, then its workspace. Deleting an account locks them in the same order, so the two can't deadlock.
 */
export async function lockOwner(tx: Db, ws: string): Promise<void> {
  await tx.query("select 1 from credentialing.account where id = (select account_id from credentialing.workspace where id = $1) for key share", [ws]);
  await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ws]);
}

/** Locks the workspace, then all of its files. For changes that can affect more than one file. */
export async function lockFiles(tx: Db, ws: string): Promise<void> {
  await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ws]);
  await tx.query("select id from credentialing.credential_case where workspace_id = $1 order by id for no key update", [ws]);
}
