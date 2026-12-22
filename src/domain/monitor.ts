import { longDate } from "./dates";
import type { Evaluation } from "./evaluate";
import { REQUIREMENTS, SOURCE_NAMES } from "./policy";
import type { SourceAnswer, SourceCheck, SourceId, Subject } from "./types";

/** The monthly look at everyone already in the network. */

export interface MonthlyQuestion {
  requirementId: string;
  target: string | null;
  source: SourceId;
}

/**
 * What to ask about one provider. If this system approved them, ask the same sources as last time: a tribal clinic's
 * doctor may be licensed in Texas. Otherwise work it out from the profile.
 */
export function monthlyQuestions(subject: Subject, approved: Evaluation | null): MonthlyQuestion[] {
  if (approved) {
    return approved.lines
      .filter((line) => line.requirement.monthly && line.source)
      .map((line) => ({ requirementId: line.requirement.id, target: line.target, source: line.source! }));
  }
  return REQUIREMENTS.filter((r) => r.monthly && r.source && r.track === subject.kind).flatMap((r) => {
    const targets =
      r.per === "location" ? subject.locations.map((l) => ({ id: l.id, state: l.state }))
      : r.per === "owner" && subject.kind === "organization" ? subject.owners.map((o) => ({ id: o.id, state: "OK" }))
      : [{ id: null, state: "OK" }];
    return targets.map((t) => ({ requirementId: r.id, target: t.id, source: r.source!(subject, t.state) }));
  });
}

/** What in this answer needs a person. Actions the committee already knew about when it approved do not count again. */
export function readHits(check: SourceCheck, since: string): string[] {
  const name = SOURCE_NAMES[check.source];
  if (check.outcome === "down") return [`${name} did not answer.`];
  const answer = check.answer!;
  const requirement = REQUIREMENTS.find((r) => r.id === check.requirementId)!;
  if (requirement.shape === "list") return answer.found ? [`Possible match on the ${name}.`] : [];
  if (answer.status && !/^active$/i.test(answer.status)) return [`${requirement.title}: ${answer.status.toLowerCase()}, according to the ${name}.`];
  // Data Bank content stays out of this list. Only the fact that there is something to open is shown.
  if (requirement.restricted) return (answer.actions ?? []).some((a) => a.on > since) ? [`New report in the ${name}.`] : [];
  return (answer.actions ?? []).filter((a) => a.on > since).map((a) => `${name}, ${longDate(a.on)}: ${a.text}`);
}

/** Is this the same listing someone already looked at and cleared? */
export const sameHit = (a: SourceAnswer, b: SourceAnswer) => {
  const key = (answer: SourceAnswer) => JSON.stringify((answer.matches ?? []).map((m) => [m.name, m.birthDate ?? null, m.text]).sort());
  return (a.matches?.length ?? 0) > 0 && key(a) === key(b);
};
