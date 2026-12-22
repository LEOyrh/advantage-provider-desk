// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import * as accounts from "@/server/accounts";
import { RULES } from "@/server/auth";
import type { Result } from "@/server/commands";
import { accountsOpen, getDesk } from "@/server/desk";
import type { FormState } from "../actions";

/** The forms for accounts. Each one checks the shape of what arrived and hands over. The rules are in accounts.ts. */

const CLOSED: Result = { ok: false, error: "Accounts are not open yet. You can still try the demo." };
const UNREADABLE: Result = { ok: false, error: "That form was not complete. Reload the page and try again." };

const text = z.string().refine((value) => !value.includes("\0"));
const email = text.max(254);
/** One more than allowed, so that a password that is too long is told so instead of cut short. */
const password = text.max(RULES.passwordMax + 1);
const token = text.min(1).max(2000);

async function submit<T extends z.ZodRawShape>(form: FormData, shape: T, work: (desk: accounts.Desk, input: z.infer<z.ZodObject<T>>) => Promise<Result>): Promise<Result> {
  if (!accountsOpen()) return CLOSED;
  const parsed = z.object(shape).safeParse(Object.fromEntries(Object.keys(shape).map((key) => [key, form.get(key) ?? ""])));
  return parsed.success ? work(await getDesk(), parsed.data) : UNREADABLE;
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  return submit(form, { name: text.max(200), email, password }, accounts.signUp);
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { email, password }, accounts.signIn);
  return result.ok ? redirect("/account") : result;
}

export async function confirm(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { token, password }, accounts.confirm);
  return result.ok ? redirect("/account") : result;
}

export async function askReset(_: FormState, form: FormData): Promise<FormState> {
  return submit(form, { email: email.min(3) }, (desk, input) => accounts.askReset(desk, input.email));
}

export async function reset(_: FormState, form: FormData): Promise<FormState> {
  return submit(form, { token, password }, accounts.reset);
}

export async function signOut(): Promise<void> {
  if (accountsOpen()) await accounts.signOut(await getDesk());
  redirect("/sign-in");
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const result = await submit(form, { password }, (desk, input) => accounts.deleteAccount(desk, input.password));
  return result.ok ? redirect("/") : result;
}
