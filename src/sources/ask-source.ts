// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Line } from "@/domain/evaluate/line";
import type { CaseFile, SourceCheck } from "@/domain/types";
import { ask } from "./index";

/** Asks the source of one line, and makes the answer a check that can go on the file. */
export function askSource(file: CaseFile, line: Line, on: string, id: string, askedBy: string | null): SourceCheck {
  const reply = ask({
    source: line.source!,
    requirementId: line.requirement.id,
    subject: file.record.subject,
    target: line.target,
    name: line.targetName ?? undefined,
    attempt: line.tries.filter((check) => check.method === "automatic").length,
    on,
  });
  return {
    id,
    requirementId: line.requirement.id,
    target: line.target,
    source: line.source!,
    outcome: reply.outcome,
    answer: reply.outcome === "answered" ? reply.answer : null,
    checkedOn: on,
    method: "automatic",
    reference: null,
    checkedBy: askedBy,
  };
}
