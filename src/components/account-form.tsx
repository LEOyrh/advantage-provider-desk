// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";

interface Field {
  name: "name" | "email" | "password";
  label: string;
  /** What a password manager should do with it. */
  fill: "name" | "email" | "username" | "current-password" | "new-password";
  hint?: string;
}

interface Props {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: Field[];
  submit: string;
  busy: string;
  hidden?: Record<string, string>;
  /** Shown in place of the form once it has worked. */
  next?: ReactNode;
}

/** The forms for accounts. A password can be shown while typing, because long ones are easy to get wrong. */
export function AccountForm({ action, fields, submit, busy, hidden = {}, next }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [shown, setShown] = useState(false);
  const id = useId();
  if (state?.ok) {
    return (
      <div role="status" className="space-y-3">
        <p className="font-semibold text-stamp">{state.message}</p>
        {next}
      </div>
    );
  }
  return (
    <form action={run} className="space-y-5" onReset={(event) => event.preventDefault()}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((field) => (
        <div key={field.name}>
          <label className="label" htmlFor={`${id}${field.name}`}>
            {field.label}
          </label>
          <input
            id={`${id}${field.name}`}
            name={field.name}
            type={field.name === "password" ? (shown ? "text" : "password") : field.name === "email" ? "email" : "text"}
            autoComplete={field.fill}
            aria-describedby={field.hint && `${id}${field.name}-hint`}
            required
            className="field"
          />
          {field.hint && (
            <p id={`${id}${field.name}-hint`} className="mt-1 text-soft">
              {field.hint}
            </p>
          )}
          {field.name === "password" && (
            <label className="mt-2 flex w-fit items-center gap-2">
              <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
              Show password
            </label>
          )}
        </div>
      ))}
      <p role="alert" className="font-semibold text-flag empty:hidden">
        {!pending && state && !state.ok ? state.error : ""}
      </p>
      <button type="submit" disabled={pending} className="btn w-full py-2.5">
        {pending ? busy : submit}
      </button>
    </form>
  );
}
