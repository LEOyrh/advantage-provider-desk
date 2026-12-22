// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { loadPeople } from "@/db/load";
import type { Person } from "@/domain/types";
import type { Context } from "./commands";
import { findWorkspace } from "./workspace";

/**
 * Who is asking, and in which workspace. There is no login in this demo: a random id in a cookie opens a private
 * copy of made-up data, and the person picks who to act as. A real version replaces this one file with the plan's
 * sign-in. Everything behind it already takes the person from here and nowhere else.
 */

const WORKSPACE = "countersign_workspace";
const ACTING_AS = "countersign_person";

const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 14 } as const;

export interface Session extends Context {
  people: Person[];
}

export const findSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  const id = jar.get(WORKSPACE)?.value;
  if (!id) return null;
  const db = await getDb();
  const workspace = await findWorkspace(db, id);
  if (!workspace) return null;
  const people = await loadPeople(db, workspace.id);
  const person = people.find((p) => p.id === jar.get(ACTING_AS)?.value) ?? people.find((p) => p.id === "nora")!;
  return { db, workspaceId: workspace.id, person, people, now: workspace.now };
});

export async function getSession(): Promise<Session> {
  return (await findSession()) ?? redirect("/");
}

/** Staff pages. An applicant is sent to their own file. */
export async function getStaffSession(): Promise<Session> {
  const session = await getSession();
  if (session.person.role === "applicant") redirect(`/cases/${session.person.caseId}`);
  return session;
}

export async function rememberWorkspace(id: string) {
  const jar = await cookies();
  jar.set(WORKSPACE, id, options);
  jar.set(ACTING_AS, "nora", options);
}

export async function rememberPerson(id: string) {
  (await cookies()).set(ACTING_AS, id, options);
}
