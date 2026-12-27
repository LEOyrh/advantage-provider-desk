// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomBytes, randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { EMPTY, SAMPLE_DOCTORS, problemsIn, sampleAnswers, tidy, type Answers } from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { sha256 } from "@/domain/hash";
import { PARTS, QUIET_DAYS, partOf, type Invitation } from "@/domain/invitation";
import { couldBeReal } from "@/domain/npi";
import type { Role } from "@/domain/types";
import { askRegistry, searchRegistry, type Facts, type Listed } from "@/sources/registry";
import { logAccess } from "./access";
import { writeLog } from "./activity-log";
import type { Context, Refusal } from "./context";
import { tellInviter } from "./notices";
import { FULL, LIMITS, mayAskRegistry, mayChange } from "./workspace";

/**
 * Finds providers in the public registry, invites them and tracks their progress. A recruiter takes no part in the file
 * that follows, because the role has no other permissions.
 */

const MAY_INVITE: Role[] = ["recruiter", "compliance"];
export const mayInvite = (role: Role) => MAY_INVITE.includes(role);

/** Per workspace. */
export const MOST_INVITATIONS = 40;

const no = (error: string): Refusal => ({ ok: false, error });
const NOT_YOURS = no("Your role does not have permission to do this.");
async function notYours(ctx: Context, tried: string): Promise<typeof NOT_YOURS> {
  await logAccess(ctx, "refused", null, `Tried to ${tried}, which their role does not allow.`);
  return NOT_YOURS;
}
const NO_ANSWER = no("The national registry did not respond. Try again in a minute.");

const ASKED_ENOUGH = no(`This workspace has reached its limit of ${LIMITS.lookups} registry lookups.`);
const CHANGED_ENOUGH = no(FULL);

export type Found = Listed & { here: "invited" | "file" | null };

export async function find(ctx: Context, typed: { last: string; first: string; city: string }): Promise<Refusal | { ok: true; people: Found[]; more: boolean }> {
  if (!mayInvite(ctx.person.role)) return notYours(ctx, "look up a provider");
  const digits = typed.last.replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) return findByNumber(ctx, digits);
  if (typed.last.trim().length < 2) return no("Type at least two letters of the last name, or an NPI number.");
  if (!(await mayAskRegistry(ctx.db, ctx.workspaceId))) return ASKED_ENOUGH;
  const reply = await searchRegistry(typed);
  if (reply.outcome === "down") return NO_ANSWER;
  return { ok: true, people: await markKnown(ctx, reply.people), more: reply.more };
}

async function findByNumber(ctx: Context, npi: string): Promise<Refusal | { ok: true; people: Found[]; more: boolean }> {
  if (!couldBeReal(npi)) return no("This is not a valid NPI number. Check the digits for a typo.");
  const who = await lookUp(ctx, npi);
  if (!who.ok) return who;
  return { ok: true, people: await markKnown(ctx, [{ ...who.facts, npi, fits: true, alsoKnownAs: null }]), more: false };
}

async function lookUp(ctx: Context, npi: string): Promise<Refusal | { ok: true; npi: string; facts: Facts }> {
  if (!(await mayAskRegistry(ctx.db, ctx.workspaceId))) return ASKED_ENOUGH;
  const reply = await askRegistry(npi);
  if (reply.outcome === "down") return NO_ANSWER;
  if (reply.outcome === "organization") return no("This number belongs to an organization. Invitations are for doctors and nurse practitioners. An authorized signer can apply for the organization on this site.");
  if (!reply.facts) return no("The national registry has no provider with this number.");
  if (reply.answer.status !== "Active") return no("This number is no longer active in the national registry.");
  if (!reply.fits) return no(`${reply.facts.name} is not registered as a doctor or nurse practitioner. The form does not support other professions yet.`);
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

export type Invited = Refusal | { ok: true; name: string; code: string };

/**
 * Invites a provider. If `npi` is null, a fictional doctor is invited, so the process can be tried without a real
 * person.
 */
export async function invite(ctx: Context, npi: string | null): Promise<Invited> {
  if (!mayInvite(ctx.person.role)) return notYours(ctx, "invite a provider");
  const { db, workspaceId: ws, person } = ctx;
  const sample = SAMPLE_DOCTORS.find((d) => d.npi === npi);
  if (npi !== null && !sample && !couldBeReal(npi)) return no("This is not a valid NPI number.");
  const who = sample ? madeUpAs(ctx, sample) : npi === null ? await madeUp(ctx) : await lookUp(ctx, npi);
  if (!who.ok) return who;
  const { facts, npi: number } = who;
  // Apply the same rules as to the applicant's own answers. A field that breaks one is left empty for the applicant.
  const answers = tidy({ ...EMPTY, name: facts.name, specialty: facts.specialty, city: facts.city }, dayIn(ctx.now));
  const bad = new Set([...problemsIn("you", answers, dayIn(ctx.now)), ...problemsIn("place", answers, dayIn(ctx.now))].map((p) => p.field));
  if (bad.has("name")) return no("The registry does not have a usable name for this number.");
  const code = newCode();
  return db.transaction(async (tx) => {
    await tx.query("select 1 from credentialing.workspace where id = $1 for no key update", [ws]);
    const [{ sent, file }] = await tx.query<{ sent: number; file: boolean }>(
      `select (select count(*)::int from credentialing.invitation where workspace_id = $1) as sent,
              exists (select 1 from credentialing.provider where workspace_id = $1 and npi = $2) as file`,
      [ws, number],
    );
    if (file) return no(`${answers.name} already has a file here. Contact credentialing for details.`);
    if (sent >= MOST_INVITATIONS) return no(`This workspace has reached its limit of ${MOST_INVITATIONS} invitations.`);
    if (!(await mayChange(tx, ws))) return CHANGED_ENOUGH;
    const added = await tx.query(
      `insert into credentialing.invitation (workspace_id, id, npi, name, profession, specialty, city, invited_by, code_hash, invited_on) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (workspace_id, npi) do nothing returning id`,
      [ws, randomUUID(), number, answers.name, facts.profession, bad.has("specialty") ? "" : answers.specialty, bad.has("city") ? "" : answers.city, person.id, sha256(code), dayIn(new Date())],
    );
    if (added.length === 0) return no(`${answers.name} was already invited. Create a new link in the list below.`);
    await writeDown(tx, ctx, `Invited ${answers.name}, NPI ${number}, to apply.`);
    return { ok: true, name: answers.name, code };
  });
}

const writeDown = (tx: Db, { workspaceId, person, now }: Context, summary: string) =>
  writeLog(tx, workspaceId, now, { actor: person.id, action: "invited", caseId: null, summary });

async function madeUp({ db, workspaceId, now }: Context): Promise<Refusal | { ok: true; facts: Facts; npi: string }> {
  const used = await db.query<{ npi: string }>("select npi from credentialing.invitation where workspace_id = $1", [workspaceId]);
  const doctor = SAMPLE_DOCTORS.find((d) => !used.some((u) => u.npi === d.npi));
  return doctor ? madeUpAs({ now }, doctor) : no("You have invited all of the sample doctors.");
}

function madeUpAs({ now }: Pick<Context, "now">, doctor: (typeof SAMPLE_DOCTORS)[number]): { ok: true; facts: Facts; npi: string } {
  const { name, npi, profession, specialty, city } = sampleAnswers(dayIn(now), doctor);
  return { ok: true, npi, facts: { name, profession, specialty, city } };
}

/**
 * Creates a new link for someone who lost theirs. The old link stops working, and anyone with the new one can start
 * with it.
 */
export async function renew(ctx: Context, id: string): Promise<Invited> {
  if (!mayInvite(ctx.person.role)) return notYours(ctx, "make a new link for a provider");
  const code = newCode();
  return ctx.db.transaction(async (tx) => {
    await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ctx.workspaceId]); // before what is on it
    if (!(await mayChange(tx, ctx.workspaceId))) return CHANGED_ENOUGH;
    const [found] = await tx.query<{ name: string }>(
      `update credentialing.invitation i set code_hash = $3 where workspace_id = $1 and id::text = $2
         and not exists (select from credentialing.invitation_progress p where p.workspace_id = $1 and p.invitation_id = i.id and p.sent_on is not null) returning name`,
      [ctx.workspaceId, id, sha256(code)],
    );
    if (!found) return no("This person no longer needs a link.");
    await writeDown(tx, ctx, `Created a new link for ${found.name}. The old link no longer works.`);
    return { ok: true, name: found.name, code };
  });
}

const COLUMNS = `i.id, i.npi, i.name, i.profession, i.specialty, i.city, i.invited_by as "invitedBy", i.invited_on::text as "invitedOn",
  p.part, p.moved_on::text as "movedOn", p.sent_on::text as "sentOn", coalesce(p.decided, false) as decided`;
const WITH_PROGRESS = "credentialing.invitation i left join credentialing.invitation_progress p on p.workspace_id = i.workspace_id and p.invitation_id = i.id";

export async function loadInvitations({ db, workspaceId, person }: Context): Promise<Invitation[]> {
  if (!mayInvite(person.role)) return [];
  return db.query<Invitation>(`select ${COLUMNS} from ${WITH_PROGRESS} where i.workspace_id = $1 order by coalesce(p.moved_on, i.invited_on) desc, i.name`, [workspaceId]);
}

/**
 * How many people haven't sent the form yet, and how many of them have been inactive. Only counts, for roles that may
 * not see the names.
 */
export async function countInvited(db: Db, ws: string): Promise<{ waiting: number; quiet: number }> {
  const [counts] = await db.query<{ waiting: number; quiet: number }>(
    `select count(*)::int as waiting, (count(*) filter (where coalesce(p.moved_on, i.invited_on) <= $2::date - $3::int))::int as quiet
     from ${WITH_PROGRESS} where i.workspace_id = $1 and p.sent_on is null`,
    [ws, dayIn(new Date()), QUIET_DAYS],
  );
  return counts;
}

export type Letter = Invitation & {
  from: string;
  /** The account that started with this link or an older one. */
  accountId: string | null;
  /** True if someone has started with this exact link. */
  used: boolean;
};
const LETTER = `select ${COLUMNS}, who.name as "from", p.account_id as "accountId", coalesce(p.code_hash = i.code_hash, false) as used
  from ${WITH_PROGRESS} join credentialing.person who on who.workspace_id = i.workspace_id and who.id = i.invited_by`;

export async function findByCode(db: Db, code: string | undefined): Promise<Letter | null> {
  if (!code || !/^[\w-]{22}$/.test(code)) return null;
  const [found] = await db.query<Letter>(`${LETTER} where i.code_hash = $1`, [sha256(code)]);
  return found ?? null;
}

/** The invitation this account accepted for this NPI number, or null. */
export async function findTakenUp(db: Db, accountId: string, npi: string): Promise<Letter | null> {
  const [found] = await db.query<Letter>(`${LETTER} where p.account_id = $1 and p.npi = $2`, [accountId, npi]);
  return found ?? null;
}

/**
 * Links the invitation to the first account that starts with it. Returns false if another account was first, or if a
 * newer link replaced this one.
 */
export async function takeUp(db: Db, code: string, accountId: string, today: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // This lock makes other accounts and `renew` wait, so the values read here stay valid until the end.
    const [i] = await tx.query<{ ws: string; id: string; npi: string; hash: string }>(
      "select workspace_id as ws, id, npi, code_hash as hash from credentialing.invitation where code_hash = $1 for update",
      [sha256(code)],
    );
    if (!i) return false;
    const [other] = await tx.query("select 1 from credentialing.invitation_progress where workspace_id = $1 and invitation_id = $2 and code_hash = $3 and account_id is distinct from $4", [i.ws, i.id, i.hash, accountId]);
    if (other) return false;
    // Another workspace may have invited the same person. Only the invitation they accepted last tracks their progress.
    await tx.query("delete from credentialing.invitation_progress where account_id = $1 and npi = $2 and invitation_id <> $3 and sent_on is null", [accountId, i.npi, i.id]);
    const taken = await tx.query(
      `insert into credentialing.invitation_progress as p (workspace_id, invitation_id, account_id, npi, code_hash, part, moved_on) values ($1, $2, $3, $4, $5, 'npi', $6)
       on conflict (workspace_id, invitation_id) do update set account_id = $3, code_hash = $5, moved_on = $6, part = case when p.account_id = $3 then p.part else 'npi' end
       where p.sent_on is null returning 1`,
      [i.ws, i.id, accountId, i.npi, i.hash, today],
    );
    return taken.length > 0;
  });
}

/**
 * Runs with every saved answer. It records how far the applicant is, but not what they answered. The progress never
 * moves back, because a "yes" needs an explanation and a step back from the signature would reveal it.
 */
export const noteProgress = (tx: Db, accountId: string, answers: Answers, today: string) =>
  tx.query(
    `update credentialing.invitation_progress set moved_on = $4, part = case when array_position($5::text[], $3) > array_position($5::text[], part) then $3 else part end
     where account_id = $1 and npi = $2 and sent_on is null`,
    [accountId, answers.npi, partOf(answers, today), today, Object.keys(PARTS)],
  );

const TELL = 'returning workspace_id as ws, invitation_id as "id"';
/**
 * Locks the inviter's workspace before the invitation, in the same order as when a workspace is deleted. See
 * `lockOwner`.
 */
const holdDesks = (tx: Db, where: string, values: string[]) => {
  const theirs = `select workspace_id from credentialing.invitation_progress where ${where}`;
  return tx.query(`select 1 from credentialing.workspace where id in (${theirs}) order by id for key share`, values);
};

export async function noteSent(tx: Db, accountId: string, npi: string, today: string): Promise<void> {
  await holdDesks(tx, "account_id = $1 and npi = $2 and sent_on is null", [accountId, npi]);
  const sent = await tx.query<{ ws: string; id: string }>(
    `update credentialing.invitation_progress set part = 'sign', moved_on = $3, sent_on = $3
     where account_id = $1 and npi = $2 and sent_on is null ${TELL}`,
    [accountId, npi, today],
  );
  for (const invitation of sent) await tellInviter(tx, invitation, "sent");
}

/**
 * Records that there is a decision, but not the outcome. The invitation can be in this workspace, or in another one
 * that invited this workspace's account.
 */
export async function noteDecision(tx: Db, ws: string, npi: string): Promise<void> {
  const theirs = "npi = $2 and sent_on is not null and not decided and (workspace_id = $1 or account_id = (select account_id from credentialing.workspace where id = $1))";
  await holdDesks(tx, theirs, [ws, npi]);
  const decided = await tx.query<{ ws: string; id: string }>(`update credentialing.invitation_progress set decided = true where ${theirs} ${TELL}`, [ws, npi]);
  for (const invitation of decided) await tellInviter(tx, invitation, "decided");
}
