// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { SourceAnswer } from "@/domain/types";
import * as commands from "@/server/commands";
import type { Result } from "@/server/commands";
import { findSession, getSession, rememberPerson, rememberWorkspace } from "@/server/session";
import * as workspaces from "@/server/workspace";

/**
 * The only way in from the browser. Each action reads the form, checks its shape, finds out who is asking from the
 * session, and hands over to a command. The rules live in the commands, not here.
 */

export type FormState = Result | null;

/** Postgres cannot store this character, and no keyboard types it. */
const typed = z.string().refine((value) => !value.includes("\0"));
const text = typed.max(2000);
const short = typed.max(200);
const id = typed.min(1).max(120);

/** Reads named fields. A form that was tampered with gets a plain refusal. */
function read<T extends z.ZodRawShape>(form: FormData, shape: T): z.infer<z.ZodObject<T>> | null {
  const values = Object.fromEntries(Object.keys(shape).map((key) => [key, form.get(key) ?? ""]));
  const parsed = z.object(shape).safeParse(values);
  return parsed.success ? parsed.data : null;
}

const UNREADABLE: Result = { ok: false, error: "That form was not complete. Reload the page and try again." };

async function finish(work: Promise<Result>): Promise<Result> {
  const result = await work;
  if (result.ok) refresh();
  return result;
}

async function visitorMark(): Promise<string | null> {
  // Vercel sets this header itself and drops whatever the visitor sent in it. Locally there is none.
  const address = (await headers()).get("x-forwarded-for");
  return address && workspaces.addressMark(address);
}

export async function openDemo(): Promise<void> {
  if (!(await findSession())) {
    const db = await getDb();
    const from = await visitorMark();
    if (!(await workspaces.hasRoom(db, from))) redirect("/?busy=1");
    await rememberWorkspace(await workspaces.createWorkspace(db, from));
  }
  redirect("/queue");
}

export async function startOver(): Promise<void> {
  const session = await getSession();
  await rememberWorkspace(await workspaces.startOver(session.db, session.workspaceId, await visitorMark()));
  redirect("/queue");
}

export async function actAs(form: FormData): Promise<void> {
  const session = await getSession();
  const person = session.people.find((p) => p.id === form.get("person"));
  if (!person) return;
  await rememberPerson(person.id);
  if (person.role === "applicant") redirect(`/cases/${person.caseId}`);
  const from = String(form.get("from") ?? "");
  redirect(/^\/(cases|network|monitoring|rules|log)(\/[\w-]+)*$/.test(from) && session.person.role !== "applicant" ? from : "/queue");
}

export async function askSources(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, lineId: short });
  if (!input) return UNREADABLE;
  return finish(commands.runChecks(await getSession(), input.caseId, input.lineId || null));
}

export async function recordHandCheck(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, lineId: id, name: short, number: short, status: short, expires: z.union([z.literal(""), z.iso.date()]), reference: text });
  if (!input) return UNREADABLE;
  return finish(commands.checkByHand(await getSession(), input.caseId, input.lineId, input));
}

export async function recordReading(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, documentId: id, field: id, value: short, quote: text });
  if (!input) return UNREADABLE;
  return finish(commands.readByHand(await getSession(), input.caseId, input));
}

export async function review(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, lineId: id, fingerprint: id });
  if (!input) return UNREADABLE;
  return finish(commands.reviewLine(await getSession(), input.caseId, input.lineId, input.fingerprint));
}

export async function settle(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, {
    caseId: id,
    findingId: id,
    fingerprint: id,
    outcome: z.enum(["explained", "not_the_same_person", "same_person", "accepted_alternative", "for_committee"], { error: "Choose one." }),
    reason: text,
    identityCheck: text,
  });
  if (!input) return { ok: false, error: "Choose how this is settled." };
  return finish(commands.settleFinding(await getSession(), input.caseId, input));
}

export async function askApplicant(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, message: text });
  const lines = z.array(id).max(30).safeParse(form.getAll("line"));
  if (!input || !lines.success) return UNREADABLE;
  return finish(commands.askApplicant(await getSession(), input.caseId, lines.data, input.message));
}

export async function sendDocument(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, requirementId: id, target: short });
  if (!input) return UNREADABLE;
  return finish(commands.sendDocument(await getSession(), input.caseId, input.requirementId, input.target || null));
}

const count = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(50)]);

export async function decide(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, {
    caseId: id,
    fingerprint: id,
    outcome: z.enum(["approved", "declined"]),
    reason: text,
    grounds: z.union([z.literal("").transform(() => null), z.enum(["excluded", "license", "conduct", "standards", "board_certification_only"])]),
    reviewInMonths: count,
    votesFor: count,
    votesAgainst: count,
    noConflicts: short,
    fairnessReviewer: short,
  });
  if (!input) return { ok: false, error: "Choose approve or decline, and check the numbers." };
  const { caseId, noConflicts, fairnessReviewer, ...rest } = input;
  return finish(commands.decide(await getSession(), caseId, { ...rest, noConflicts: noConflicts === "yes", fairnessReviewer: fairnessReviewer || null }));
}

export type RestrictedState = { result: Result; answer: SourceAnswer | null } | null;

export async function openRestricted(_: RestrictedState, form: FormData): Promise<RestrictedState> {
  const input = read(form, { caseId: id, lineId: id });
  if (!input) return { result: UNREADABLE, answer: null };
  return commands.openRestricted(await getSession(), input.caseId, input.lineId);
}

export async function runMonthly(): Promise<FormState> {
  return finish(commands.runMonthly(await getSession()));
}
