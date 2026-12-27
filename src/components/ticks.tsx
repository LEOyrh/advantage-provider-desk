// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { lineName, LINE_STATES } from "@/domain/describe";
import type { Evaluation, LineState } from "@/domain/evaluate/line";
import { LINE_STATE_HELP } from "@/guide/texts";

/** Completed items are filled, items with an issue are red, and all others are empty boxes. */
const LOOK: Partial<Record<LineState, string>> = { done: "border-stamp bg-stamp", settle: "border-flag bg-flag", barred: "border-flag bg-flag" };

/** One small box for each item of a file, which shows the progress at a glance. */
export function Ticks({ state }: { state: Pick<Evaluation, "lines"> }) {
  return (
    <span aria-hidden className="flex flex-wrap gap-[3px]">
      {state.lines.map((line) => (
        <Tick key={line.id} state={line.state} says={`${lineName(line)}: ${LINE_STATES[line.state].toLowerCase()}`} />
      ))}
    </span>
  );
}

export const Tick = ({ state, says }: { state: LineState; says?: string }) => (
  <span data-help={says ?? LINE_STATE_HELP[state]} className={`h-3.5 w-2.5 rounded-[2px] border ${LOOK[state] ?? "border-[#8592a1] bg-paper"}`} />
);
