// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { SAMPLE_DOCTORS, couldBeReal, problemsIn, sampleAnswers, tidy, EMPTY, type Answers } from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { sha256 } from "@/domain/hash";
import { partOf, type Invitation } from "@/domain/invitation";
import type { Role } from "@/domain/types";
import { askRegistry, searchRegistry, type Facts, type Listed } from "@/sources/registry";
import type { Context } from "./commands";

/**
 * Finding a provider in the public registry, inviting them, and following how far they are. Whoever recruits has no part
 * in the file that comes of it: the role can do nothing else.
 */

const MAY_INVITE: Role[] = ["recruiter", "compliance"];
export const mayInvite = (role: Role) => MAY_INVITE.includes(role);

/** So that one desk cannot keep the registry busy, or fill the database. */
export const MOST = { lookups: 60, invitations: 40 } as const;

type No = { ok: false; error: string };
const no = (error: string): No => ({ ok: false, error });
const NOT_YOURS = no("Your role cannot do this.");
const NO_ANSWER = no("The national registry did not answer. Try again in a minute.");

/** How often this desk may still ask. Counted before asking, so two at once cannot slip through. */
async function mayAsk({ db, workspaceId }: Context): Promise<No | null> {
  const [{ lookups }] = await db.query<{ lookups: number }>("update credentialing.workspace set lookups = lookups + 1 where id = $1 returning lookups", [workspaceId]);
  return lookups > MOST.lookups ? no(`This desk has asked the registry ${MOST.lookups} times, and that is the most it can.`) : null;
}

export type Found = Listed & { here: "invited" | "file" | null };

export async function find(ctx: Context, typed: { last: string; first: string; city: string }): Promise<No | { ok: true; people: Found[]; more: boolean }> {
  if (!mayInvite(ctx.person.role)) return NOT_YOURS;
  const digits = typed.last.replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) return findByNumber(ctx, digits);
  if (typed.last.trim().length < 2) return no("Type at least two letters of the last name, or an NPI number.");
  const stop = await mayAsk(ctx);
  if (stop) return stop;
  const reply = await searchRegistry(typed);
  if (reply.outcome === "down") return NO_ANSWER;
  return { ok: true, people: await markKnown(ctx, reply.people), more: reply.more };
}

async function findByNumber(ctx: Context, npi: string): Promise<No | { ok: true; people: Found[]; more: boolean }> {
  if (!couldBeReal(npi)) return no("That is not an NPI number. It has 10 digits, and one of them does not fit.");
  const who = await lookUp(ctx, npi);
  if (!who.ok) return who;
  return { ok: true, people: await markKnown(ctx, [{ ...who.facts, npi, fits: true, alsoKnownAs: null }]), more: false };
}

async function lookUp(ctx: Context, npi: string): Promise<No | { ok: true; npi: string; facts: Facts }> {
  const stop = await mayAsk(ctx);
  if (stop) return stop;
  const reply = await askRegistry(npi);
  if (reply.outcome === "down") return NO_ANSWER;
  if (reply.outcome === "organization") return no("This number belongs to an organization. The application for facilities is not built yet.");
  if (!reply.facts) return no("The national registry has nobody with this number.");
  if (reply.answer.status !== "Active") return no("The national registry says this number is no longer active.");
  if (!reply.fits) return no(`${reply.facts.name} is registered as something else than a doctor or nurse practitioner. The form for other professions is not built yet.`);
  return { ok: true, npi, facts: reply.facts };
}

async function markKnown({ db, workspaceId }: Context, people: Listed[]): Promise<Found[]> {
  const known = await db.query<{ npi: string; here: "invited" | "file" }>(
    `select npi, 'file' as here from credentialing.provider where workspace_id = $1 and npi = any($2::text[])
     union all select npi, 'invited' from credentialing.invitation where workspace_id = $1 and npi = any($2::text[])`,
    [workspaceId, people.map((p) => p.npi)],
  );
  return people.map((person) => ({ ...person, here: known.find((k) => k.npi === person.npi)?.here ?? null }));
}

const newCode = () => randomBytes(16).toString("base64url");

export type Invited = No | { ok: true; name: string; code: string };

/** `npi` is null for a made-up doctor, so the whole path can be tried without a real person. */
export async function invite(ctx: Context, npi: string | null): Promise<Invited> {
  if (!mayInvite(ctx.person.role)) return NOT_YOURS;
  const { db, workspaceId: ws, person } = ctx;
  if (npi !== null && !couldBeReal(npi)) return no("That is not an NPI number.");
  const who = npi === null ? await madeUp(ctx) : await lookUp(ctx, npi);
  if (!who.ok) return who;
  const { facts, npi: number } = who;
  // The same rules as for something the applicant types. A field that breaks one is left for them to fill in.
  const answers = tidy({ ...EMPTY, name: facts.name, specialty: facts.specialty, city: facts.city }, dayIn(ctx.now));
  const bad = new Set([...problemsIn("you", answers, dayIn(ctx.now)), ...problemsIn("place", answers, dayIn(ctx.now))].map((p) => p.field));
  if (bad.has("name")) return no("The registry has no name we can use for this number.");
  const code = newCode();
  return db.transaction(async (tx) => {
    await tx.query("select 1 from credentialing.workspace where id = $1 for no key update", [ws]);
    const [{ sent, file }] = await tx.query<{ sent: number; file: boolean }>(
      `select (select count(*)::int from credentialing.invitation where workspace_id = $1) as sent,
              exists (select 1 from credentialing.provider where workspace_id = $1 and npi = $2) as file`,
      [ws, number],
    );
    if (file) return no(`${answers.name} already has a file here. Ask credentialing about it.`);
    if (sent >= MOST.invitations) return no(`This desk has ${MOST.invitations} invitations, and that is the most it can have.`);
    const added = await tx.query(
      `insert into credentialing.invitation (workspace_id, id, npi, name, profession, specialty, city, invited_by, code_hash) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (workspace_id, npi) do nothing returning id`,
      [ws, randomUUID(), number, answers.name, facts.profession, bad.has("specialty") ? "" : answers.specialty, bad.has("city") ? "" : answers.city, person.id, sha256(code)],
    );
    if (added.length === 0) return no(`${answers.name} was invited before. Make a new link in the list below.`);
    await writeDown(tx, ctx, `Invited ${answers.name}, NPI ${number}, to apply.`);
    return { ok: true, name: answers.name, code };
  });
}

const writeDown = (tx: Db, { workspaceId, person, now }: Context, summary: string) =>
  insert(tx, "audit_event", [rows.auditRow(workspaceId, { at: now.toISOString(), actor: person.id, action: "invited", caseId: null, summary })]);

async function madeUp({ db, workspaceId, now }: Context): Promise<No | { ok: true; facts: Facts; npi: string }> {
  const used = await db.query<{ npi: string }>("select npi from credentialing.invitation where workspace_id = $1", [workspaceId]);
  const doctor = SAMPLE_DOCTORS.find((d) => !used.some((u) => u.npi === d.npi));
  if (!doctor) return no("You have invited all of our made-up doctors.");
  const { name, npi, profession, specialty, city } = sampleAnswers(dayIn(now), doctor);
  return { ok: true, npi, facts: { name, profession, specialty, city } };
}

/** A new link for someone who lost theirs. The old one stops working. */
export async function renew(ctx: Context, id: string): Promise<Invited> {
  if (!mayInvite(ctx.person.role)) return NOT_YOURS;
  const code = newCode();
  return ctx.db.transaction(async (tx) => {
    const [found] = await tx.query<{ name: string }>("update credentialing.invitation set code_hash = $3 where workspace_id = $1 and id::text = $2 and sent_at is null returning name", [ctx.workspaceId, id, sha256(code)]);
    if (!found) return no("This person does not need a link any more.");
    await writeDown(tx, ctx, `Made a new link for ${found.name}. The old one stopped working.`);
    return { ok: true, name: found.name, code };
  });
}

const moment = (column: string, name: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "${name}"`;
const COLUMNS = `i.id, i.npi, i.name, i.profession, i.specialty, i.city, i.invited_by as "invitedBy", ${moment("i.invited_at", "invitedAt")}, ${moment("i.started_at", "startedAt")}, i.part,
  ${moment("i.moved_at", "movedAt")}, ${moment("i.sent_at", "sentAt")}, i.outcome`;

export async function loadInvitations({ db, workspaceId, person }: Context): Promise<Invitation[]> {
  if (!mayInvite(person.role)) return [];
  return db.query<Invitation>(`select ${COLUMNS} from credentialing.invitation i where i.workspace_id = $1 order by coalesce(i.moved_at, i.invited_at) desc, i.name`, [workspaceId]);
}

export type Letter = Invitation & { workspaceId: string; accountId: string | null; from: string };
const LETTER = `select ${COLUMNS}, i.workspace_id as "workspaceId", i.account_id as "accountId", p.name as "from"
  from credentialing.invitation i join credentialing.person p on p.workspace_id = i.workspace_id and p.id = i.invited_by`;

/** The invitation behind a link. */
export async function findByCode(db: Db, code: string | undefined): Promise<Letter | null> {
  if (!code || !/^[\w-]{22}$/.test(code)) return null;
  const [found] = await db.query<Letter>(`${LETTER} where i.code_hash = $1`, [sha256(code)]);
  return found ?? null;
}

/** The invitation this account took up for this number, if there is one. */
export async function findTakenUp(db: Db, accountId: string, npi: string): Promise<Letter | null> {
  const [found] = await db.query<Letter>(`${LETTER} where i.account_id = $1 and i.npi = $2 order by i.started_at desc limit 1`, [accountId, npi]);
  return found ?? null;
}

/** One person per invitation: the first one to start. False when somebody else was faster. */
export async function takeUp(db: Db, letter: Letter, accountId: string): Promise<boolean> {
  const taken = await db.query(
    `update credentialing.invitation set account_id = $3, started_at = coalesce(started_at, now()), part = coalesce(part, 'npi'), moved_at = now()
     where workspace_id = $1 and id = $2 and (account_id is null or account_id = $3) and sent_at is null returning id`,
    [letter.workspaceId, letter.id, accountId],
  );
  return taken.length > 0;
}

/** Called with every saved answer. How far, and nothing about what was said. */
export const noteProgress = (tx: Db, accountId: string, answers: Answers, today: string) =>
  tx.query("update credentialing.invitation set part = $3, moved_at = now() where account_id = $1 and npi = $2 and sent_at is null", [accountId, answers.npi, partOf(answers, today)]);

export const noteSent = (tx: Db, accountId: string, npi: string) =>
  tx.query("update credentialing.invitation set part = 'sign', moved_at = now(), sent_at = now() where account_id = $1 and npi = $2 and sent_at is null", [accountId, npi]);

/** The file may be on this desk, or on the desk of the account that was invited from another one. */
export const noteDecision = (tx: Db, ws: string, npi: string, approved: boolean) =>
  tx.query(
    `update credentialing.invitation set outcome = $3 where npi = $2 and sent_at is not null and outcome is null
       and (workspace_id = $1 or account_id = (select account_id from credentialing.workspace where id = $1))`,
    [ws, npi, approved ? "approved" : "decided"],
  );

/** When an account goes, what it did about an invitation goes too. */
export const forgetAccount = (db: Db, accountId: string) =>
  db.query("update credentialing.invitation set account_id = null, started_at = null, part = null, moved_at = null, sent_at = null, outcome = null where account_id = $1", [accountId]);
