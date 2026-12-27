// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { fingerprintOf } from "../hash";
import { SETTLED_BY } from "../policy";
import type { CaseFile, FindingKind, Resolution } from "../types";
import { stillRuledOut, type Confirmation } from "./confirmed";
import { shown, stored, type Add } from "./finding-text";
import { last } from "./last";
import type { Finding } from "./line";
import { formsOn } from "./signed-form";

/** Turns the problems of an item into findings, each with an ID and its resolution. */

interface Problem {
  kind: FindingKind;
  title: string;
  detail: string;
  storedAs: string;
  stored: string;
  about: unknown;
  ownId?: string;
}

export function startProblems(): { problems: Problem[]; add: Add } {
  const problems: Problem[] = [];
  const add: Add = (kind, title, detail, about = stored(detail), ownId) => problems.push({ kind, title: shown(title), detail: shown(detail), storedAs: stored(title), stored: stored(detail), about, ownId });
  return { problems, add };
}

/**
 * Issues that compare a board's record with the signed form. The item has no document of its own, so a newer form has
 * to change the fingerprint.
 */
const FROM_THE_FORM: FindingKind[] = ["disclosed", "not_disclosed"];

/**
 * Issues that only a person can resolve. They stay on the file until then, even if a later result no longer shows them.
 */
const STAYS: FindingKind[] = ["possible_match", "board_action", "claims_history", "changed", "taken_back", "owner_gone"];

/**
 * `evidence` is what the person saw when resolving an issue. When it changes, most findings have to be resolved again.
 */
export function findingsFrom(problems: Problem[], file: CaseFile, lineId: string, evidence: unknown, { confirmedOnce, elsewhere, onRoster, cleared, isNew }: Confirmation): Finding[] {
  const toFinding = ({ about, ownId, stored, ...p }: Problem, i: number): Finding => {
    // Two problems of the same kind on one item are resolved separately, so each needs its own ID.
    const nth = problems.slice(0, i).filter((other) => other.kind === p.kind).length + 1;
    const findingId = ownId ?? (nth === 1 ? `${lineId}/${p.kind}` : `${lineId}/${nth}/${p.kind}`);
    // The quote contains only the question and yes or no, so it looks the same on every form. A newer form can be about
    // a different event, so its ID is part of the fingerprint.
    const form = FROM_THE_FORM.includes(p.kind) ? formsOn(file).slice(1).at(-1)?.id : undefined;
    const fingerprint = fingerprintOf([evidence, p.kind, stored, ...(form ? [form] : [])]);
    const sameAs = fingerprintOf([lineId, p.kind, about]);
    // A name or an action stays the same when other evidence changes, so it has to be resolved only once.
    const isAbout = (r: Resolution) => (r.sameAs && STAYS.includes(p.kind) ? r.sameAs === sameAs : r.findingId === findingId && r.fingerprint === fingerprint);
    // A resolution of a match stops counting if the person was later confirmed to be on the list, or if that match
    // ended and the list has the name again.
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
