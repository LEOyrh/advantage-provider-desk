// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { auditRow, insert, type AuditEntry } from "@/db/rows";

/**
 * Writes one or more lines about a change into the log. Call it in the transaction that makes the change, so there is
 * never one without the other. Lines about who opened or was refused something are written by `logAccess` in access.ts.
 */
export const writeLog = (tx: Db, ws: string, now: Date, ...lines: Omit<AuditEntry, "at">[]): Promise<void> =>
  insert(tx, "audit_event", lines.map((line) => auditRow(ws, { ...line, at: now.toISOString() })));
