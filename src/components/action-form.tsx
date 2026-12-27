// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";

interface Props {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: Record<string, string>;
  submit: string;
  busy?: string;
  quiet?: boolean;
  children?: ReactNode;
}

/** A form that runs one server action and shows the result in place. */
export function ActionForm({ action, fields, submit, busy = "Working", quiet, children }: Props) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form
      action={run}
      className="space-y-3"
      // React resets a form after its action runs. This keeps the typed values when the action is refused.
      onReset={(event) => event.preventDefault()}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={pending} className={quiet ? "btn btn-quiet" : "btn"}>
          {pending ? busy : submit}
        </button>
        <p role="status" className={state?.ok === false ? "text-flag font-semibold" : "text-stamp font-semibold"}>
          {!pending && state ? (state.ok ? state.message : state.error) : ""}
        </p>
      </div>
    </form>
  );
}
