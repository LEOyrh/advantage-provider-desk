// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState } from "react";
import { openRestricted } from "@/app/actions";
import { longDate } from "@/domain/dates";
import type { Role } from "@/domain/types";

/** A Data Bank result. The page contains nothing about it until someone opens it, and each opening is logged. */
export function Restricted({ caseId, lineId, role, allowed }: { caseId: string; lineId: string; role: Role; allowed: boolean }) {
  const [state, open, pending] = useActionState(openRestricted, null);
  const { answer } = state ?? {};
  const actions = answer?.actions ?? [];
  return (
    <div className="space-y-3">
      <p className="max-w-[62ch]">
        By law, this result can be used only for this review. It is not shown to the applicant or sent to an AI model. Each time someone opens it, the access is recorded in the log.
      </p>
      {answer ? (
        <>
          {answer.name && <p>About {answer.name}</p>}
          {actions.length === 0 ? (
            <p className="font-semibold">{answer.found && answer.actions ? "No reports on file." : "The result is incomplete, so it cannot be used."}</p>
          ) : (
            <ul className="space-y-2">
              {actions.map((a) => (
                <li key={a.on + a.text} className="border-l-4 border-flag pl-3">
                  <strong>{longDate(a.on)}</strong>: {a.text}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : allowed ? (
        <form action={open}>
          <input type="hidden" name="caseId" value={caseId} />
          <input type="hidden" name="lineId" value={lineId} />
          <button className="btn btn-quiet" disabled={pending}>
            {pending ? "Opening" : "Open the result"}
          </button>
        </form>
      ) : (
        <p className="font-semibold">
          {role === "coordinator"
            ? "Only the coordinator who is assigned to this file or requested the result can open it and review this item."
            : "Your role can see in the log who opened this, but cannot view the result."}
        </p>
      )}
      {state?.result.ok === false && <p className="font-semibold text-flag">{state.result.error}</p>}
    </div>
  );
}
