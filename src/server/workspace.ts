import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { monthlyQuestions } from "@/domain/monitor";
import type { Subject } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { CASES, DEMO_DATE, MEMBERS, PEOPLE } from "@/seed/world";

/** Each visitor gets a private copy of the sample files, so nobody sees or changes anyone else's. */

const KEEP_DAYS = 14;
const KEEP_AT_MOST = 400;

export async function createWorkspace(db: Db): Promise<string> {
  const ws = randomUUID();
  await db.transaction(async (tx) => {
    await tx.query("insert into credentialing.workspace (id) values ($1)", [ws]);
    await insert(tx, "person", PEOPLE.map((person) => rows.personRow(ws, person)));

    const subjects = [...new Map<string, Subject>([...CASES.map((c) => c.subject), ...MEMBERS.map((m) => m.subject)].map((s) => [s.id, s])).values()];
    const places = new Map(subjects.flatMap((s) => rows.locationRows(ws, s)).map((row) => [row.id, row]));
    await insert(tx, "provider", subjects.map((s) => rows.providerRow(ws, s)));
    await insert(tx, "location", [...places.values()]);
    await insert(tx, "provider_location", subjects.flatMap((s) => rows.providerLocationRows(ws, s)));
    await insert(tx, "owner", subjects.flatMap((s) => rows.ownerRows(ws, s)));

    const built = buildCases();
    await insert(tx, "credential_case", built.map(({ file }) => rows.caseRow(ws, file.record)));
    await insert(tx, "document", built.flatMap(({ file }) => file.documents.map((d) => rows.documentRow(ws, file.record.id, d))));
    await insert(tx, "reading", built.flatMap(({ file }) => file.readings.map((r) => rows.readingRow(ws, file.record.id, r))));
    await insert(tx, "source_check", built.flatMap(({ file }) => file.checks.map((c) => rows.checkRow(ws, file.record.id, c))));
    await insert(tx, "line_review", built.flatMap(({ file }) => file.reviews.map((r) => rows.reviewRow(ws, file.record.id, r))));

    await insert(
      tx,
      "membership",
      MEMBERS.map((m) => ({ workspace_id: ws, provider_id: m.subject.id, status: "active", since: m.since, next_review_on: m.nextReviewOn })),
    );
    const lastRun = "2026-11-30";
    const asked = MEMBERS.map((m) => ({ providerId: m.subject.id, asked: monthlyQuestions(m.subject, null).length, hits: [], knownHits: [], caseId: null }));
    const questions = asked.reduce((sum, r) => sum + r.asked, 0);
    await insert(tx, "monitoring_run", [
      {
        workspace_id: ws,
        id: randomUUID(),
        ran_on: lastRun,
        ran_by: "ruth",
        providers: MEMBERS.length,
        questions,
        results: asked,
      },
    ]);
    await insert(
      tx,
      "audit_event",
      [
        ...built.flatMap(({ events }) => events),
        { at: `${lastRun}T15:00:00Z`, actor: "ruth", action: "monitored", caseId: null, summary: `Asked ${questions} questions about ${MEMBERS.length} providers. Nothing new.` },
      ]
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((entry) => rows.auditRow(ws, entry)),
    );
  });
  await sweepOldWorkspaces(db);
  return ws;
}

/** A simple brake on someone opening workspaces in a loop. */
export async function tooManyNewWorkspaces(db: Db): Promise<boolean> {
  const [row] = await db.query<{ n: number }>("select count(*)::int as n from credentialing.workspace where created_at > now() - interval '1 minute'");
  return row.n >= 30;
}

export const deleteWorkspace = (db: Db, ws: string) => db.query("delete from credentialing.workspace where id = $1", [ws]);

async function sweepOldWorkspaces(db: Db) {
  await db.query(
    `delete from credentialing.workspace where created_at < now() - make_interval(days => $1::int)
       or id in (select id from credentialing.workspace order by created_at desc offset $2::int)`,
    [KEEP_DAYS, KEEP_AT_MOST],
  );
}

/** The demo starts on DEMO_DATE and time passes normally from there, so deadlines look the same to every visitor. */
export const demoTime = (createdAt: Date, realNow = new Date()) =>
  new Date(Date.parse(`${DEMO_DATE}T15:00:00Z`) + Math.max(0, realNow.getTime() - createdAt.getTime()));

export async function findWorkspace(db: Db, id: string | undefined): Promise<{ id: string; now: Date } | null> {
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db.query<{ createdAt: string }>(
    `select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt" from credentialing.workspace where id = $1`,
    [id],
  );
  return row ? { id, now: demoTime(new Date(row.createdAt)) } : null;
}
