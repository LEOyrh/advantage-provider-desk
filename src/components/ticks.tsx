// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { lineName, LINE_STATES } from "@/domain/describe";
import type { Evaluation, LineState } from "@/domain/evaluate/line";
import { LINE_STATE_HELP } from "@/guide/texts";

/** A line that is done is filled in. A problem is red, and everything else is still an empty box. */
const LOOK: Partial<Record<LineState, string>> = { done: "border-stamp bg-stamp", settle: "border-flag bg-flag", barred: "border-flag bg-flag" };

/** One file as a row of small boxes, a box for each line. It shows how far the file is before anybody reads a word. */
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
