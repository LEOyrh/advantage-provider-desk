// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState } from "react";
import { openRestricted } from "@/app/actions";
import { longDate } from "@/domain/dates";

/** A Data Bank result. Nothing about it is on the page until someone opens it, and opening it is logged. */
export function Restricted({ caseId, lineId, allowed }: { caseId: string; lineId: string; allowed: boolean }) {
  const [state, open, pending] = useActionState(openRestricted, null);
  const { answer } = state ?? {};
  const actions = answer?.actions ?? [];
  return (
    <div className="space-y-3">
      <p className="max-w-[62ch]">
        By law this result is used for this review and nothing else. The applicant does not see it here, and it is never sent to an AI model. Each time someone
        opens it, that goes in the log.
      </p>
      {answer ? (
        <>
          {answer.name && <p>About {answer.name}</p>}
          {actions.length === 0 ? (
            <p className="font-semibold">{answer.found && answer.actions ? "No reports on file." : "The answer is not complete, so it says nothing either way."}</p>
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
        <p className="font-semibold">Your role can see who opened this in the log, but not what it says.</p>
      )}
      {state?.result.ok === false && <p className="font-semibold text-flag">{state.result.error}</p>}
    </div>
  );
}
