// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { ROLE_NAMES } from "@/domain/labels";
import type { Person, Role } from "@/domain/types";
import type { Context } from "./context";
import { LIMITS } from "./workspace";

/**
 * The access log: who opened a file, was refused, acted as someone else, or downloaded a spreadsheet. Changes are logged
 * separately, together with the change itself.
 */

export const LOOKS = {
  opened: "Opened a file",
  refused: "Was refused",
  acted_as: "Acted as someone else",
  downloaded: "Downloaded a spreadsheet",
} as const;
export type Look = keyof typeof LOOKS;

/** Only compliance may read the access log, because it shows what individual colleagues do. */
export const mayReadLooks = (role: Role) => role === "compliance";

/**
 * Writes one entry. Opening the same page or being refused the same action again within ten minutes adds no new entry,
 * so reloads don't crowd out the rest. The file is left empty if it doesn't exist, because its id is only what the
 * visitor typed.
 */
export async function logAccess({ db, workspaceId, person, now }: Context, what: Look, caseId: string | null, summary: string): Promise<void> {
  await db.query(
    `insert into credentialing.access_event (workspace_id, at, person_id, role, what, case_id, summary)
     select $1::uuid, $2::timestamptz, $3::text, $4::text, $5::text, (select id from credentialing.credential_case where workspace_id = $1 and id = $6), $7::text
     where not exists (
       select from credentialing.access_event where workspace_id = $1 and person_id = $3 and what = $5 and summary = $7
         and case_id is not distinct from (select id from credentialing.credential_case where workspace_id = $1 and id = $6)
         and recorded_at > now() - interval '10 minutes' and what in ('opened', 'refused')
     ) and not exists (select from credentialing.access_event where workspace_id = $1 offset $8)`,
    [workspaceId, now.toISOString(), person.id, person.role, what, caseId, summary, LIMITS.looks - 1],
  );
}

/**
 * True if this demo workspace has reached its limit of access entries. The log is incomplete from then on, and the page
 * has to say so.
 */
export const looksAreFull = async ({ db, workspaceId }: Context): Promise<boolean> =>
  (await db.query("select 1 from credentialing.access_event where workspace_id = $1 offset $2 limit 1", [workspaceId, LIMITS.looks - 1])).length > 0;

export const LOOKS_FULL = `Newer views are not listed. The demo records up to ${LIMITS.looks.toLocaleString("en-US")} views in each workspace, and this one has reached that number. The record of changes is still complete.`;

/** The filters. Null means no filter. */
export interface Wanted {
  who: string | null;
  file: string | null;
  kind: "changes" | Look | null;
}

export interface LogLine {
  key: string;
  at: string;
  /** The real time the row was written. `at` uses the demo's own date. */
  writtenAt: string;
  actor: string;
  /** The person's role at the time of an access entry. Null for a change, where the current role is shown. */
  role: Role | null;
  what: string;
  caseId: string | null;
  summary: string;
}

const utc = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

/**
 * Changes and access entries in one list, newest first. A person who may not read the access log gets the changes only.
 */
export async function loadLog({ db, workspaceId, person }: Context, { who, file, kind }: Wanted, limit: number): Promise<LogLine[]> {
  const looks = mayReadLooks(person.role) && kind !== "changes";
  const changes = kind === null || kind === "changes" || !mayReadLooks(person.role);
  return db.query<LogLine>(
    `select key, ${utc("at")} as at, ${utc("recorded_at")} as "writtenAt", actor, role, what, case_id as "caseId", summary from (
       select 'c' || seq as key, seq, at, recorded_at, actor, null as role, action as what, case_id, summary from credentialing.audit_event where workspace_id = $1 and $2::boolean
       union all
       select 'l' || seq, seq, at, recorded_at, person_id, role, what, case_id, summary from credentialing.access_event where workspace_id = $1 and $3::boolean and ($4::text is null or what = $4)
     ) line
     where ($5::text is null or actor = $5) and ($6::text is null or case_id = $6)
     order by at desc, recorded_at desc, seq desc limit $7::int`,
    [workspaceId, changes, looks, kind === "changes" ? null : kind, who, file, limit],
  );
}

/**
 * Spreadsheets run a cell that starts with one of these characters as a formula. Some also accept the full-width
 * versions from Asian keyboards.
 */
export const cell = (text: string) => `"${(/^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;

export function asCsv(lines: LogLine[], people: Person[], files: Map<string, string>): string {
  const rows = lines.map((line) => {
    const person = people.find((p) => p.id === line.actor);
    const role = line.role ?? person?.role;
    return [
      line.at,
      line.writtenAt,
      line.actor === "system" ? "System" : (person?.name ?? line.actor),
      role ? ROLE_NAMES[role] : "",
      line.what,
      line.caseId ? (files.get(line.caseId) ?? line.caseId) : "",
      line.summary,
    ];
  });
  return [["Time (UTC)", "Recorded (UTC)", "Who", "Role", "What", "File", "Details"], ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
