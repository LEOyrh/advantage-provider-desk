// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import * as accounts from "@/server/accounts";
import type { Refusal, Result } from "@/server/context";
import { accountsOpen, currentAccount, deliverSoon, getDesk } from "@/server/desk";
import type { FormState } from "../actions";

/** The server actions for accounts. Each one checks the form's shape and calls accounts.ts, which has the rules. */

const CLOSED: Refusal = { ok: false, error: "Accounts are not open yet. You can still try the demo." };
const UNREADABLE: Refusal = { ok: false, error: "That form was not complete. Reload the page and try again." };

/** Allows more than any rule does, so a name or password that is too long gets a specific error from accounts.ts. */
const text = z.string().max(5000).refine((value) => !value.includes("\0"));

async function submit<T extends z.ZodRawShape>(form: FormData, shape: T, work: (desk: accounts.Desk, input: z.infer<z.ZodObject<T>>) => Promise<Result>): Promise<Result> {
  if (!accountsOpen()) return CLOSED;
  const parsed = z.object(shape).safeParse(Object.fromEntries(Object.keys(shape).map((key) => [key, form.get(key) ?? ""])));
  return parsed.success ? work(await getDesk(), parsed.data) : UNREADABLE;
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  return submit(form, { name: text, email: text, password: text }, accounts.signUp);
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { email: text, password: text }, accounts.signIn);
  return result.ok ? redirect("/apply") : result;
}

export async function confirm(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { token: text, password: text }, accounts.confirm);
  return result.ok ? redirect("/apply") : result;
}

export async function askReset(_: FormState, form: FormData): Promise<FormState> {
  return submit(form, { email: text }, (desk, input) => accounts.askReset(desk, input.email));
}

export async function reset(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { token: text, password: text }, accounts.reset);
  if (result.ok) deliverSoon();
  return result;
}

/** Creates a guest account, which needs no email address. */
export async function tryOut(): Promise<FormState> {
  if (!accountsOpen()) return CLOSED;
  if (await currentAccount()) redirect("/apply");
  const result = await accounts.tryOut(await getDesk());
  return result.ok ? redirect("/apply") : result;
}

export async function signOut(): Promise<void> {
  if (accountsOpen()) await accounts.signOut(await getDesk());
  redirect("/sign-in");
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  if (!(await currentAccount())) redirect("/sign-in?note=ended");
  const result = await submit(form, { password: text }, (desk, input) => accounts.deleteAccount(desk, input.password));
  return result.ok ? redirect("/sign-in?note=deleted") : result;
}
