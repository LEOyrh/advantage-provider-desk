// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { deadlineColor } from "@/components/deadline";
import { longDate } from "@/domain/dates";
import { due, routeWords } from "@/domain/describe";
import { needsCommittee } from "@/domain/evaluate";
import type { Evaluation } from "@/domain/evaluate/line";
import type { ProposedDecline } from "@/domain/types";
import { COLUMN_HELP } from "@/guide/texts";

/**
 * The status of an open file: anything that prevents approval, the deadline, who decides, and how long the checks stay
 * valid.
 */
export function Standing({ state, waiting }: { state: Evaluation; waiting: ProposedDecline | null }) {
  if (state.stage === "decided") return null;
  return (
    <div className="mt-5 flex flex-wrap gap-x-12 gap-y-4 border-y border-line py-4">
      {state.barred.length > 0 && (
        <div className="max-w-[44ch]">
          <p className="font-bold text-flag">Cannot be approved</p>
          <p>{state.barred.join(" ")}</p>
        </div>
      )}
      {state.clock && (
        <div>
          <p data-help={COLUMN_HELP.deadline} className={`font-bold ${deadlineColor(state.clock.daysLeft)}`}>{due(state.clock)}</p>
          <p className="text-soft">
            {state.clock.label} by {longDate(state.clock.dueOn)}
          </p>
        </div>
      )}
      {waiting ? (
        <div className="max-w-[60ch]">
          <p className="font-bold text-wait">Decline waiting for the second review</p>
          <p className="text-soft">
            Signed on {longDate(waiting.on)}. It becomes final when {waiting.reviewer} has confirmed it.
          </p>
        </div>
      ) : (
        <div className="max-w-[60ch]">
          <p data-help={COLUMN_HELP.route} className="font-bold">
            {needsCommittee(state) ? "Committee decision needed" : "Medical director decision"}
          </p>
          <p className="text-soft">{routeWords(state)}</p>
        </div>
      )}
      {state.goodUntil && (
        <div className="max-w-[36ch]">
          <p data-help={COLUMN_HELP.validUntil} className="font-bold">
            Checks valid until {longDate(state.goodUntil.on)}
          </p>
          <p className="text-soft">First to expire: {state.goodUntil.line}.</p>
        </div>
      )}
    </div>
  );
}
