// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fingerprintOf } from "../hash";
import { SETTLED_BY } from "../policy";
import type { CaseFile, FindingKind, Resolution } from "../types";
import { stillRuledOut, type Confirmation } from "./confirmed";
import { shown, stored, type Add } from "./finding-text";
import { last } from "./last";
import type { Finding } from "./line";
import { formsOn } from "./signed-form";

/** Turns the problems on a line into findings, each with its id and with what somebody has settled about it. */

interface Problem {
  kind: FindingKind;
  title: string;
  detail: string;
  storedAs: string;
  stored: string;
  about: unknown;
  ownId?: string;
}

/** An empty list of problems, and the function that adds one. */
export function startProblems(): { problems: Problem[]; add: Add } {
  const problems: Problem[] = [];
  const add: Add = (kind, title, detail, about = stored(detail), ownId) => problems.push({ kind, title: shown(title), detail: shown(detail), storedAs: stored(title), stored: stored(detail), about, ownId });
  return { problems, add };
}

/** What a board says next to what the form says. These lines have no paper of their own, but they do go by the form. */
const FROM_THE_FORM: FindingKind[] = ["disclosed", "not_disclosed"];

/** What only a person can answer. It stays on the file until somebody has, whatever a later answer says or leaves out. */
const STAYS: FindingKind[] = ["possible_match", "board_action", "claims_history", "changed", "taken_back", "owner_gone"];

/** `evidence` is what a person had in front of them. When it changes, most findings have to be settled again. */
export function findingsFrom(problems: Problem[], file: CaseFile, lineId: string, evidence: unknown, { confirmedOnce, elsewhere, onRoster, cleared, isNew }: Confirmation): Finding[] {
  const toFinding = ({ about, ownId, stored, ...p }: Problem, i: number): Finding => {
    // Two problems of the same kind on one line are settled one by one, so each has its own id.
    const nth = problems.slice(0, i).filter((other) => other.kind === p.kind).length + 1;
    const findingId = ownId ?? (nth === 1 ? `${lineId}/${p.kind}` : `${lineId}/${nth}/${p.kind}`);
    // The quote is the question with its yes or no, so it is the same whatever they report. On a form they signed since, it can be something else.
    const form = FROM_THE_FORM.includes(p.kind) ? formsOn(file).slice(1).at(-1)?.id : undefined;
    const fingerprint = fingerprintOf([evidence, p.kind, stored, ...(form ? [form] : [])]);
    const sameAs = fingerprintOf([lineId, p.kind, about]);
    // A name or an action is the same whatever else changes on the file, so nobody has to say twice what it was.
    const isAbout = (r: Resolution) => (r.sameAs && STAYS.includes(p.kind) ? r.sameAs === sameAs : r.findingId === findingId && r.fingerprint === fingerprint);
    // Somebody has found out since that it is them after all, or it is over and the list has the name again.
    const stillCounts = (r: Resolution) =>
      p.kind !== "possible_match" ||
      (r.outcome === "not_the_same_person" ? stillRuledOut(r.resolvedOn, cleared ? onRoster!.confirmedOn : confirmedOnce?.on) : elsewhere !== null || isNew(r.resolvedOn));
    return {
      ...p,
      id: findingId,
      lineId,
      settledBy: SETTLED_BY[p.kind] ?? [],
      fingerprint,
      sameAs,
      resolution: last(file.resolutions.filter((r) => isAbout(r) && stillCounts(r))),
      ...(form && { form }),
    };
  };
  return problems.map(toFinding);
}
