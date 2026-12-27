// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadLastChanges, type LastChange } from "@/db/load";
import { directoryOf, type DirectoryRecord } from "@/domain/directory";

/**
 * The public directory of a workspace. Federal rules require that anyone can read it, so it contains only what members
 * may see.
 */

export const directoryFrom = (changes: LastChange[]) => directoryOf(changes.map(({ entry, shownOn, madeOn }) => ({ entry, on: shownOn ?? madeOn })));

/**
 * Returns null for an account's workspace. Its owner is a real person who tried the form, so it has no public
 * directory.
 */
export async function findDirectory(db: Db, id: string): Promise<{ records: DirectoryRecord[]; changedAt: Date } | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const [found] = await db.query<{ ws: string; at: string }>(
    `select w.id as ws, to_char(coalesce((select max(told_at) from credentialing.network_change c where c.workspace_id = w.id), w.created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at
     from credentialing.feed f join credentialing.workspace w on w.id = f.workspace_id where f.directory_id = $1::uuid and w.account_id is null`,
    [id],
  );
  return found ? { records: directoryFrom(await loadLastChanges(db, found.ws)), changedAt: new Date(found.at) } : null;
}

export const directoryId = async (db: Db, ws: string): Promise<string> => (await db.query<{ id: string }>("select directory_id as id from credentialing.feed where workspace_id = $1", [ws]))[0].id;
