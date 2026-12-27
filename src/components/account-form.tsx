// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";
import { useCodeInLink } from "./code-in-link";

interface Field {
  name: "name" | "email" | "password";
  label: string;
  /** The autocomplete value, which tells a password manager how to fill the field. */
  fill: "name" | "email" | "username" | "current-password" | "new-password";
  hint?: string;
  value?: string;
}

interface Props {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: Field[];
  submit: string;
  busy: string;
  /** Also sends the code from the emailed link. */
  fromLink?: boolean;
  /** Replaces the form after the action succeeds. */
  next?: ReactNode;
}

/**
 * The form behind the account pages, such as signing up and signing in. Passwords can be shown because long ones are
 * easy to mistype.
 */
export function AccountForm({ action, fields, submit, busy, fromLink, next }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [shown, setShown] = useState(false);
  const code = useCodeInLink();
  const id = useId();
  const answer = useRef<HTMLParagraphElement>(null);
  // The form disappears after success, along with the focused button, so the focus moves to the message.
  useEffect(() => answer.current?.focus(), [state]);
  if (state?.ok) {
    return (
      <div className="space-y-3">
        <p ref={answer} tabIndex={-1} className="font-semibold text-stamp outline-none">
          {state.message}
        </p>
        {next}
      </div>
    );
  }
  return (
    <form action={run} className="space-y-5" onReset={(event) => event.preventDefault()}>
      {fromLink && <input type="hidden" name="token" value={code ?? ""} />}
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
            defaultValue={field.value}
            aria-describedby={`${id}${field.name}-hint ${id}-error`}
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
      <p id={`${id}-error`} role="alert" className="font-semibold text-flag empty:hidden">
        {!pending && state && !state.ok ? state.error : ""}
      </p>
      <button type="submit" disabled={pending} className="btn w-full py-2.5">
        {pending ? busy : submit}
      </button>
    </form>
  );
}
