// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { auditRow, insert, type AuditEntry } from "@/db/rows";

/**
 * Writes log entries about a change. Call it in the transaction that makes the change, so the two are saved together.
 * Entries about opened files and refusals are written by `logAccess` in access.ts.
 */
export const writeLog = (tx: Db, ws: string, now: Date, ...lines: Omit<AuditEntry, "at">[]): Promise<void> =>
  insert(tx, "audit_event", lines.map((line) => auditRow(ws, { ...line, at: now.toISOString() })));
