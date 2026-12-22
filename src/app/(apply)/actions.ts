// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { StepState } from "@/components/apply-form";
import { getDb } from "@/db/client";
import { STEPS, type StepId } from "@/domain/application";
import * as applications from "@/server/applications";
import { currentAccount, getDesk } from "@/server/desk";
import { rememberPerson, rememberWorkspace } from "@/server/session";
import type { FormState } from "../actions";

/** The forms of the guided application. Each one finds out who is asking, reads the form, and hands over to applications.ts. */

const text = z.string().max(5000).refine((value) => !value.includes("\0"));
const field = (form: FormData, name: string) => {
  const parsed = text.safeParse(form.get(name));
  return parsed.success ? parsed.data.trim() : "";
};

/** Nobody gets further without an account. The answers so far are kept. */
async function applicant() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  return { db: await getDb(), id: account.id };
}

/** As 1984-05-17, or 2021-06 without a day. Whatever does not add up to a date is refused by the rules. */
function dateFrom(form: FormData, name: string, withDay: boolean): string {
  const parts = [field(form, `${name}Year`), field(form, `${name}Month`), ...(withDay ? [field(form, `${name}Day`).padStart(2, "0")] : [])];
  return parts.join("-");
}

const go = (next: StepId | null) => redirect(next ? `/apply/${next}` : "/apply/check");

export async function saveAnswers(_: StepState, form: FormData): Promise<StepState> {
  const { db, id } = await applicant();
  const step = STEPS.find((s) => s.id === form.get("step"));
  if (!step) redirect("/apply");
  const typed: Record<string, string> = {};
  for (const name of step.fields) if (form.has(name)) typed[name] = field(form, name);
  if (step.id === "you") typed.birthDate = dateFrom(form, "birthDate", true);
  const saved = await applications.saveStep(db, id, step.id, typed);
  return saved.ok ? go(saved.next) : { problems: saved.problems };
}

export async function addJob(_: StepState, form: FormData): Promise<StepState> {
  const { db, id } = await applicant();
  const job = { from: dateFrom(form, "from", false), to: form.has("still") ? "present" : dateFrom(form, "to", false), place: field(form, "place") };
  const saved = await applications.addJob(db, id, job);
  return saved.ok ? redirect("/apply/work") : { problems: saved.problems };
}

export async function removeJob(form: FormData): Promise<void> {
  const { db, id } = await applicant();
  await applications.removeJob(db, id, field(form, "job"));
  redirect("/apply/work");
}

export async function useMadeUpDoctor(): Promise<void> {
  const { db, id } = await applicant();
  await applications.fillInSample(db, id);
  redirect("/apply/check");
}

export async function signApplication(_: FormState, form: FormData): Promise<FormState> {
  await applicant();
  const password = form.get("password");
  const result = await applications.sign(await getDesk(), {
    typedName: field(form, "typedName"),
    password: typeof password === "string" ? password.slice(0, 5000) : "",
    agreed: form.get("agreed") === "yes",
    shown: field(form, "shown"),
  });
  return result.ok ? redirect(`/apply/sent/${result.caseId}`) : result;
}

/** Opens the desk a signed application arrived on, as the applicant or as someone at the plan. */
export async function openFile(form: FormData): Promise<void> {
  const { db, id } = await applicant();
  const sent = (await applications.loadSigned(db, id)).find((s) => s.caseId === form.get("application"));
  if (!sent) redirect("/apply");
  await rememberWorkspace(sent.workspaceId);
  if (form.get("as") !== "plan") await rememberPerson(sent.caseId);
  redirect(`/cases/${sent.caseId}`);
}
