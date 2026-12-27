// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadRoster } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { addDays } from "@/domain/dates";
import { sha256 } from "@/domain/hash";
import { evaluate } from "@/domain/evaluate";
import { momentOf } from "@/domain/feed";
import { monthlyQuestions } from "@/domain/monitor";
import { newsOn, remindersOn } from "@/domain/notices";
import type { Subject } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { feedRows, receiptsOf } from "@/seed/feed";
import { invitedRow, progressRows } from "@/seed/invitations";
import { CASES, DEMO_DATE, INVITED, MEMBERS, PEOPLE, ROSTERS } from "@/seed/world";

/** Every desk has a directory of its own and a claims system of its own to talk to. */
async function openFeed(tx: Db, ws: string, receipts = 0) {
  await insert(tx, "feed", [{ workspace_id: ws, directory_id: randomUUID() }]);
  await insert(tx, "claims_system", [{ workspace_id: ws, answers: true, receipts }]);
}

/** Each visitor gets a private copy of the sample files, so nobody sees or changes anyone else's. */

export const LIMITS = {
  /** A copy nobody has opened for this long goes away. */
  keepDays: 14,
  /** Over this many, copies that have been idle for a day make room. One in use is never taken away. */
  workspaces: 400,
  /** One office can share an address, so this leaves room for a full meeting. */
  fromOneAddressADay: 40,
  fromEveryoneAMinute: 60,
  /** Questions from one desk to the real NPI registry. */
  lookups: 60,
  /** Lines in the log of one desk. Every change writes one, so this is also how much a desk can change. */
  changes: 2000,
  /** Lines of rosters, and answers about the people on them. One change can add hundreds. */
  people: 3000,
  /** Lines about who looked. After that a desk stops writing them. A real one never would. */
  looks: 3000,
} as const;

/** What a new copy takes over from the one it replaces: what that one has asked, and when it and the ones before it were opened. */
type Replaced = { lookups: number; opened: string };

export async function createWorkspace(db: Db, openedFrom: string | null, { lookups, opened }: Replaced = { lookups: 0, opened: "{}" }): Promise<string> {
  const ws = randomUUID();
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into credentialing.workspace (id, opened_from, lookups, opened_at, reminded_on)
       values ($1, $2, $3, $4::text::timestamptz[] || now(), $5)`,
      [ws, openedFrom, lookups, opened, DEMO_DATE],
    );
    await insert(tx, "person", PEOPLE.map((person) => rows.personRow(ws, person)));

    const subjects = [...new Map<string, Subject>([...CASES.map((c) => c.subject), ...MEMBERS.map((m) => m.subject)].map((s) => [s.id, s])).values()];
    const places = new Map(subjects.flatMap((s) => rows.locationRows(ws, s)).map((row) => [row.id, row]));
    await insert(tx, "provider", subjects.map((s) => rows.providerRow(ws, s)));
    await insert(tx, "location", [...places.values()]);
    await insert(tx, "provider_location", subjects.flatMap((s) => rows.providerLocationRows(ws, s)));
    await insert(tx, "owner", subjects.flatMap((s) => rows.ownerRows(ws, s)));
    await insert(tx, "roster_line", Object.entries(ROSTERS).flatMap(([id, list]) => list.map((one) => rows.rosterRow(ws, id, "nora", { ...one, locationId: one.place, addedOn: one.startedOn }))));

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
    const lookedUp = MEMBERS.flatMap(({ subject }) => (subject.kind === "organization" ? subject.staff.filter((s) => !s.own) : []));
    await insert(tx, "staff_answer", lookedUp.map(({ id, name }) => rows.staffAnswerRow(ws, { npi: id, name, on: lastRun, found: false })));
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
    const feed = feedRows(ws, {
      subjects,
      memberships: MEMBERS.map((m) => ({ providerId: m.subject.id, status: "active" as const, since: m.since, nextReviewOn: m.nextReviewOn, endedOn: null })),
      moments: built.map(({ file }) => momentOf(file, DEMO_DATE)),
      roster: await loadRoster(tx, ws),
      on: lastRun,
    });
    await openFeed(tx, ws, receiptsOf(feed));
    for (const [table, list] of feed) await insert(tx, table, list);

    const invited = INVITED.map((person) => ({ person, id: randomUUID() }));
    await insert(tx, "invitation", invited.map(({ person, id }) => invitedRow(ws, id, person)));
    await insert(tx, "invitation_progress", invited.flatMap(({ person, id }) => progressRows(ws, id, person)));
    await insert(
      tx,
      "audit_event",
      [
        ...INVITED.map(({ name, npi, invited }) => ({
          at: `${addDays(DEMO_DATE, -invited)}T16:00:00Z`,
          actor: "tessa",
          action: "invited",
          caseId: null,
          summary: `Invited ${name}, NPI ${npi}, to apply.`,
        })),
        ...built.flatMap(({ events }) => events),
        { at: `${lastRun}T15:00:00Z`, actor: "ruth", action: "monitored", caseId: null, summary: `Ran ${questions} checks on ${MEMBERS.length} providers. No new findings.` },
      ]
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((entry) => rows.auditRow(ws, entry)),
    );
    await insert(tx, "notice", sampleNotices(built, invited).map((notice) => rows.noticeRow(ws, notice)));
  });
  return ws;
}

/** What everyone on the sample desk was told before it opened. Whatever they have acted on since, they have read. */
function sampleNotices(built: ReturnType<typeof buildCases>, invited: { person: (typeof INVITED)[number]; id: string }[]): rows.NoticeEntry[] {
  const files = built.flatMap(({ file, events }) => {
    const now = { file, state: evaluate(file, DEMO_DATE) };
    return [
      ...newsOn(null, now, PEOPLE).map((n) => (n.kind === "signed" ? { ...n, at: events[0].at, read: file.checks.length > 0 } : { ...n, at: events.at(-1)!.at, read: false })),
      ...remindersOn(now, DEMO_DATE, PEOPLE).map((n) => ({ ...n, at: `${DEMO_DATE}T13:00:00Z`, read: false })),
    ];
  });
  const joined = invited
    .filter(({ person }) => person.sent)
    .map(({ person, id }) => ({
      to: "tessa",
      kind: "invited" as const,
      caseId: null,
      about: `${id} sent`,
      says: `${person.name} sent the application you invited them to.`,
      at: `${addDays(DEMO_DATE, -person.moved!)}T14:02:00Z`,
      read: false,
    }));
  // Two lines can wait for the same source. That is one notice.
  return [...new Map([...files, ...joined].map((n) => [`${n.to} ${n.kind} ${n.about}`, n])).values()].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Tells one address from another for one day. The address itself is never stored. Without a secret in the mark, someone
 * with the table could try all four billion addresses in a few hours.
 */
export const addressMark = (address: string, now = new Date()) => sha256([process.env.AUTH_SECRET || process.env.DATABASE_URL || process.env.POSTGRES_URL || "", now.toISOString().slice(0, 10), address]);

/** Counts a question to the real registry. Counted before asking, so two at once cannot slip through. */
export async function mayAskRegistry(db: Db, ws: string): Promise<boolean> {
  const [{ lookups }] = await db.query<{ lookups: number }>("update credentialing.workspace set lookups = lookups + 1 where id = $1 returning lookups", [ws]);
  return lookups <= LIMITS.lookups;
}

export const FULL = `This workspace has reached its limit of ${LIMITS.changes} changes or ${LIMITS.people} roster entries.`;
export async function mayChange(db: Db, ws: string): Promise<boolean> {
  const [{ full }] = await db.query<{ full: boolean }>(
    `select exists (select from credentialing.audit_event where workspace_id = $1 offset $2)
         or exists (select from (select workspace_id from credentialing.roster_line union all select workspace_id from credentialing.staff_answer) people where workspace_id = $1 offset $3) as full`,
    [ws, LIMITS.changes - 1, LIMITS.people - 1],
  );
  return !full;
}

/** Copies of the sample files: all of them, the newest, and what one address has opened in the last 24 hours. Starting over is one more. */
async function countCopies(db: Db, openedFrom: string | null) {
  const [n] = await db.query<{ all: number; recent: number; same: number }>(
    `select count(*)::int as "all",
            count(*) filter (where created_at > now() - interval '1 minute')::int as recent,
            coalesce(sum((select count(*) from unnest(opened_at) one where one > now() - interval '1 day')) filter (where opened_from = $1), 0)::int as same
     from credentialing.workspace where account_id is null`,
    [openedFrom],
  );
  return n;
}

/** Is there room for one more? One address opening them in a loop uses up its own share and nobody else's. */
export async function hasRoom(db: Db, openedFrom: string | null): Promise<boolean> {
  await sweepOldWorkspaces(db);
  const n = await countCopies(db, openedFrom);
  return n.all < LIMITS.workspaces && n.recent < LIMITS.fromEveryoneAMinute && n.same < LIMITS.fromOneAddressADay;
}
/** The new copy takes the place of the old one, so only the address can have had too many. */
export const mayStartOver = async (db: Db, openedFrom: string | null) => (await countCopies(db, openedFrom)).same < LIMITS.fromOneAddressADay;

/**
 * A fresh copy in place of this one. Both count toward the same address, and the new one cannot ask the registry more
 * often than the old one could. Each counts for a day, or somebody who shows the demo every day would run out of it. Null
 * when the old one is gone already, as after a double click.
 */
export async function startOver(db: Db, ws: string, openedFrom: string | null): Promise<string | null> {
  const [old] = await db.query<Replaced>(
    `delete from credentialing.workspace where id = $1
     returning lookups, array(select one from unnest(opened_at) one where one > now() - interval '1 day')::text as opened`,
    [ws],
  );
  return old ? createWorkspace(db, openedFrom, old) : null;
}

/** The desk of an account, made the first time it is needed. The plan's people are on it, and none of the sample files. */
export async function deskOf(tx: Db, accountId: string): Promise<string> {
  const [found] = await tx.query<{ id: string }>("select id from credentialing.workspace where account_id = $1", [accountId]);
  if (found) return found.id;
  const ws = randomUUID();
  await tx.query("insert into credentialing.workspace (id, account_id) values ($1, $2)", [ws, accountId]);
  await insert(tx, "person", PEOPLE.filter((person) => person.role !== "applicant").map((person) => rows.personRow(ws, person)));
  await openFeed(tx, ws);
  return ws;
}

/** Copies that belong to an account are never swept away. They go when the account does. */
async function sweepOldWorkspaces(db: Db) {
  await db.query(
    `delete from credentialing.workspace where account_id is null and (last_used_at < now() - make_interval(days => $1::int)
       or (last_used_at < now() - interval '1 day' and id in (select id from credentialing.workspace where account_id is null order by last_used_at desc offset $2::int)))`,
    [LIMITS.keepDays, LIMITS.workspaces - 1],
  );
}

/** Who gets a new file. One coordinator works on facilities, the other on people. */
export const coordinatorFor = (kind: Subject["kind"]) => (kind === "organization" ? "ike" : "nora");

/** The demo starts on DEMO_DATE and time passes normally from there, so deadlines look the same to every visitor. */
export const demoTime = (createdAt: Date, realNow = new Date()) =>
  new Date(Date.parse(`${DEMO_DATE}T15:00:00Z`) + Math.max(0, realNow.getTime() - createdAt.getTime()));

export async function findWorkspace(db: Db, id: string | undefined): Promise<{ id: string; now: Date; accountId: string | null; remindedOn: string | null } | null> {
  if (!id || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  await db.query("update credentialing.workspace set last_used_at = now() where id = $1 and last_used_at < now() - interval '10 minutes'", [id]);
  const [row] = await db.query<{ createdAt: string; accountId: string | null; remindedOn: string | null }>(
    `select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt", account_id as "accountId", reminded_on::text as "remindedOn" from credentialing.workspace where id = $1`,
    [id],
  );
  // Real people sign on real days, so an account's desk keeps real time.
  return row ? { id, now: row.accountId ? new Date() : demoTime(new Date(row.createdAt)), accountId: row.accountId, remindedOn: row.remindedOn } : null;
}

/** What time it is on a desk, for a change that began on another one. */
export const deskClock = async (db: Db, id: string): Promise<Date> => (await findWorkspace(db, id))!.now;
