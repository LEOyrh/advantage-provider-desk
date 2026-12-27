// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, type Db } from "@/db/client";
import { loadPeople } from "@/db/load";
import type { Person, Role } from "@/domain/types";
import type { Context } from "./context";
import { logAccess } from "./access";
import { currentAccount } from "./desk";
import { dayIn } from "@/domain/dates";
import { nameInLog } from "@/domain/labels";
import { findByCode, mayInvite, type Letter } from "./invitations";
import { remind } from "./notices";
import { findWorkspace } from "./workspace";

/**
 * Finds the current person and workspace. A random id in a cookie opens a private copy of fictional data, and the
 * visitor picks a person to act as. A workspace that belongs to an account also needs that account to be signed in. A
 * real version would replace only this file with the plan's own sign-in.
 */

const WORKSPACE = "desk_workspace";
const ACTING_AS = "desk_person";
/** The sample workspace a visitor had open before their own, so they can return to it. */
const SAMPLES = "desk_samples";
const INVITATION = "desk_invitation";

const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 14 } as const;

export interface Session extends Context {
  people: Person[];
  /** True if the workspace belongs to an account, which means it can contain a signed application. */
  owned: boolean;
}

export const findSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  const id = jar.get(WORKSPACE)?.value;
  if (!id) return null;
  const db = await getDb();
  const workspace = await findWorkspace(db, id);
  if (!workspace) return null;
  // The id alone isn't enough to open an account's workspace.
  if (workspace.accountId !== null && workspace.accountId !== (await currentAccount())?.id) return null;
  // Runs on the first visit of the day. If it fails, the page still loads.
  if (workspace.remindedOn === null || workspace.remindedOn < dayIn(workspace.now)) await remind(db, workspace.id, workspace.now).catch((error) => console.error("Could not look over a desk for deadlines.", error));
  const people = await loadPeople(db, workspace.id);
  const person = people.find((p) => p.id === jar.get(ACTING_AS)?.value) ?? people.find((p) => p.id === "nora")!;
  return { db, workspaceId: workspace.id, person, people, now: workspace.now, owned: workspace.accountId !== null };
});

export async function getSession(): Promise<Session> {
  return (await findSession()) ?? redirect("/");
}

/** Roles that may open files. Recruiters see only invitations, and applicants see only their own file. */
export const opensFiles = (role: Role) => role !== "recruiter" && role !== "applicant";

/**
 * For staff pages. Recruiters are redirected to the invitations, and applicants to their own file. If the page passes
 * `tried`, the refusal is logged.
 */
export async function getStaffSession(tried?: string, file: string | null = null): Promise<Session> {
  const session = await getSession();
  const { role, caseId } = session.person;
  if (opensFiles(role)) return session;
  if (tried) await logAccess(session, "refused", file, `Tried to ${tried}, which their role does not allow.`);
  redirect(role === "recruiter" ? "/invitations" : `/cases/${caseId}`);
}

/** For the invitations page. Other roles are redirected, and the refusal is logged. */
export async function getRecruitingSession(): Promise<Session> {
  const session = await getSession();
  const { role, caseId } = session.person;
  if (mayInvite(role)) return session;
  await logAccess(session, "refused", null, "Tried to open the invitations, which their role does not allow.");
  redirect(role === "applicant" ? `/cases/${caseId}` : "/queue");
}

export async function findSamples(db: Db): Promise<string | null> {
  const found = await findWorkspace(db, (await cookies()).get(SAMPLES)?.value);
  return found && found.accountId === null ? found.id : null;
}

/** Logs a switch to another person. Every switch goes through this function. */
async function noteSwitch(session: Session, to: string) {
  const person = session.people.find((p) => p.id === to);
  if (person && person.id !== session.person.id) await logAccess(session, "acted_as", null, `Switched to ${nameInLog(person)}.`);
}

export async function rememberWorkspace(id: string, person = "nora") {
  const jar = await cookies();
  const before = await findSession();
  if (before && !before.owned && before.workspaceId !== id) jar.set(SAMPLES, before.workspaceId, options);
  if (before?.workspaceId === id) await noteSwitch(before, person);
  jar.set(WORKSPACE, id, options);
  jar.set(ACTING_AS, person, options);
}

/** Keeps the invitation code while the visitor creates an account and confirms their email. */
export async function rememberInvitation(code: string) {
  (await cookies()).set(INVITATION, code, options);
}

export async function forgetInvitation() {
  (await cookies()).delete(INVITATION);
}

/** The invitation from this browser's cookie, if it can still be used. */
export async function currentInvitation(): Promise<{ code: string; letter: Letter } | null> {
  const code = (await cookies()).get(INVITATION)?.value;
  if (!code) return null;
  const letter = await findByCode(await getDb(), code);
  return letter && !letter.used ? { code, letter } : null;
}

export async function rememberPerson(id: string) {
  const session = await findSession();
  if (session) await noteSwitch(session, id);
  (await cookies()).set(ACTING_AS, id, options);
}
