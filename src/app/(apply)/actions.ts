// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { StepState } from "@/components/use-checked";
import { getDb } from "@/db/client";
import { STEPS, isStep, type StepId } from "@/domain/application";
import { readJob, readStep, typedText as field } from "@/domain/typed";
import * as applications from "@/server/applications";
import { currentAccount, deliverSoon, getDesk } from "@/server/desk";
import { findByCode, type Letter } from "@/server/invitations";
import { loadNews, markRead } from "@/server/notices";
import { forgetInvitation, rememberInvitation, rememberWorkspace } from "@/server/session";
import type { FormState } from "../actions";

/** The forms of the guided application. Each one finds out who is asking, reads the form, and hands over to applications.ts. */

/** Nobody gets further without an account. The answers so far are kept. */
async function applicant() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  return { db: await getDb(), id: account.id };
}

/** The browser keeps pages for its back button. After a change, those show an answer that is no longer there. */
function go(to: string): never {
  revalidatePath("/(apply)", "layout");
  redirect(to);
}

const onTo = (next: StepId | null) => go(next ? `/apply/${next}` : "/apply/check");

export async function saveAnswers(_: StepState, form: FormData): Promise<StepState> {
  const { db, id } = await applicant();
  const step = STEPS.find((s) => s.id === form.get("step"));
  if (!step) redirect("/apply");
  // Someone who goes to another part keeps what was right on this one, and is never held back.
  const to = field(form, "to");
  const leaving = to === "" ? null : isStep(to) ? `/apply/${to}` : to === "check" ? "/apply/check" : "/apply";
  const typed = readStep(step.id, form);
  // Whoever typed a job and pressed the other button still meant to add it. The sentence about a gap goes first: adding the job drops it if that gap is gone.
  const job = step.id === "work" ? readJob(form) : null;
  if (job) {
    if (typed.gapNote) await applications.saveStep(db, id, "work", typed);
    const added = await applications.addJob(db, id, job);
    if (leaving) return go(leaving);
    if (!added.ok) return { problems: added.problems };
    return form.has("add") ? go("/apply/work") : onTo(added.next);
  }
  const saved = await applications.saveStep(db, id, step.id, typed);
  if (leaving) return go(leaving);
  return saved.ok ? onTo(saved.next) : { problems: saved.problems };
}

export async function removeJob(form: FormData): Promise<void> {
  const { db, id } = await applicant();
  await applications.removeJob(db, id, field(form, "job"));
  go("/apply/work");
}

/** What somebody sees who opens a link, and no more than that. */
export type Opened =
  | { state: "open"; letter: Pick<Letter, "npi" | "name" | "profession" | "specialty" | "city" | "from"> }
  | { state: "yours"; sent: boolean }
  | { state: "used"; from: string }
  | { state: "gone" };

/** Looks only. Mail filters open every link too, and that must not look like someone who has started. */
export async function openInvitation(code: string): Promise<Opened> {
  const letter = typeof code === "string" ? await findByCode(await getDb(), code) : null;
  if (!letter) return { state: "gone" };
  const { npi, name, profession, specialty, city, from } = letter;
  if (letter.accountId !== null && letter.accountId === (await currentAccount())?.id) return { state: "yours", sent: letter.sentOn !== null };
  if (letter.used) return { state: "used", from };
  return { state: "open", letter: { npi, name, profession, specialty, city, from } };
}

/** From the invitation, or after making an account. Whoever has no account yet comes back here through the cookie. */
export async function acceptInvitation(_: FormState, form: FormData): Promise<FormState> {
  const code = field(form, "code");
  const db = await getDb();
  const account = await currentAccount();
  if (!account) {
    if (!(await findByCode(db, code))) return { ok: false, error: "This link does not work any more. Ask the person who sent it for a new one." };
    await rememberInvitation(code);
    redirect("/sign-up");
  }
  const started = await applications.startInvited(db, account.id, code);
  if (!started.ok) return started;
  await forgetInvitation();
  return onTo(started.next);
}

export async function useMadeUpDoctor(): Promise<void> {
  const { db, id } = await applicant();
  await applications.fillInSample(db, id);
  go("/apply/check");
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
  if (!result.ok) return result;
  deliverSoon();
  return go(`/apply/sent/${result.caseId}`);
}

/** From the list of what is new: opens the file it is about, as the applicant. */
export async function openNews(form: FormData): Promise<void> {
  const { db, id } = await applicant();
  const news = (await loadNews(db, id)).find((n) => n.id === form.get("notice"));
  if (!news) go("/apply");
  await markRead({ db, workspaceId: news.workspaceId, person: { id: news.to }, now: new Date() }, [news.id]);
  await rememberWorkspace(news.workspaceId, news.to);
  redirect(`/cases/${news.to}`);
}

/** Opens the desk a signed application arrived on, as the applicant or as someone at the plan. */
export async function openFile(form: FormData): Promise<void> {
  const { db, id } = await applicant();
  const sent = (await applications.loadSigned(db, id)).find((s) => s.caseId === form.get("application"));
  if (!sent) redirect("/apply");
  await rememberWorkspace(sent.workspaceId, form.get("as") === "plan" ? "nora" : sent.caseId);
  redirect(`/cases/${sent.caseId}`);
}
