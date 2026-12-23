// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate } from "./dates";
import { differAbout, stopsWork, type Line } from "./evaluate";
import { fingerprintOf } from "./hash";
import { MUST_BE_IN_EFFECT } from "./policy";
import type { CaseFile, Outcome, SourceAnswer, SourceCheck, SourceId } from "./types";

/**
 * What keeps a provider from being paid or found. A proof on a file gets too old to decide on after a month or four, and
 * then it is asked for again. A stop does not get old. So it is read here from what people and sources have said, whatever
 * became of the proof since. And every stop has an end: somebody decides, or a source shows that it is over.
 */

/** Somebody compared the number, and it is them. */
export interface Confirmed {
  requirementId: string;
  /** An owner, or someone on a roster. Null when it is about the provider. */
  target: string | null;
  source: SourceId;
  /** The day somebody confirmed it. */
  on: string;
  /** The day the plan first saw the name there. */
  seenOn: string;
  /** The first day on the list, which can be long before that. */
  since: string;
}

const hasNames = ({ answer }: SourceCheck) => answer !== null && (answer.found || (answer.matches?.length ?? 0) > 0);

/** The way evaluate.ts writes the id of a match: the requirement, whom it is about, and which one if there are several. */
const MATCH = /^(\w+)(?::(.+?))?(?:\/(\d+))?\/possible_match$/;

type Names = Pick<CaseFile, "resolutions" | "checks">;
type Entry = NonNullable<SourceAnswer["matches"]>[number];

/** Everybody on a list who was compared with somebody here, and what came of it. */
function comparedIn({ resolutions, checks }: Names): (Confirmed & { outcome: Outcome; entry: Entry | undefined })[] {
  return resolutions.flatMap((r) => {
    const [, requirementId, target = null, nth = "1"] = MATCH.exec(r.findingId) ?? [];
    if (!requirementId) return [];
    const seen = checks.filter((c) => c.requirementId === requirementId && c.target === target && c.checkedOn <= r.resolvedOn && hasNames(c));
    const seenOn = seen[0]?.checkedOn ?? r.resolvedOn;
    // Several people on the list can have the name. Only the one who was compared says since when.
    const entry = seen.at(-1)?.answer!.matches?.[Number(nth) - 1];
    return [{ requirementId, target, source: seen.at(-1)?.source ?? "oig_exclusions", on: r.resolvedOn, seenOn, since: entry?.since ?? seenOn, outcome: r.outcome, entry }];
  });
}

export const confirmedIn = (file: Names): Confirmed[] => comparedIn(file).filter((one) => one.outcome === "same_person");

/**
 * The first of the answers in a row that had a name nobody had ruled out yet. Asking again does not start it anew, and the
 * days on which there was only somebody else's name are none of it.
 */
export function namedSince(file: Names, { requirement, target, tries }: Pick<Line, "requirement" | "target" | "tries">): string {
  const others = new Set(
    comparedIn(file)
      .filter((one) => one.outcome === "not_the_same_person" && one.requirementId === requirement.id && one.target === target)
      .map((one) => fingerprintOf(one.entry)),
  );
  const isOpen = ({ answer }: SourceCheck) => (answer!.matches?.length ? answer!.matches.some((entry) => !others.has(fingerprintOf(entry))) : answer!.found === true);
  const answers = tries.filter((c) => c.answer);
  // When something new is on the list, the page asks about all of it again, also about names that were ruled out before.
  return (answers[answers.findLastIndex((c) => !isOpen(c)) + 1] ?? answers.at(-1)!).checkedOn;
}

/** A license or an agreement that was not in effect at some time. */
export interface Lapse {
  /** Since when. Null once it is over. */
  since: string | null;
  /** The day we heard that it is in effect again. That ends a lapse only if no board had taken it away. */
  back: string | null;
  says: string;
  source: SourceId;
}

const ended = ({ expires }: SourceAnswer, on: string) => expires !== undefined && isDate(expires) && expires < on;
/** What one person wrote down by hand counts once somebody else has written down the same. */
const counts = (check: SourceCheck, tries: SourceCheck[]) =>
  check.answer !== null && (check.method === "automatic" || tries.some((other) => other.method === "by_hand" && other.checkedBy !== check.checkedBy && other.answer !== null && differAbout(check.answer!, other.answer).length === 0));

/**
 * Null if it always was in effect. One that ran out is back when the source shows a later end. One that a board took away
 * stays away until somebody has decided the file, even if the board gives it back.
 */
export function lapseOf({ requirement, tries }: Pick<Line, "requirement" | "tries">, today: string): Lapse | null {
  if (!MUST_BE_IN_EFFECT.has(requirement.id)) return null;
  // "No record" says nothing about how long the last license was good for.
  const answers = tries.filter((c) => counts(c, tries) && (c.answer!.status !== undefined || c.answer!.expires !== undefined));
  let lapse = null as Lapse | null;
  let takenAway = "";
  for (const [i, { answer, checkedOn, source }] of answers.entries()) {
    const { status, expires } = answer!;
    const stopped = status !== undefined && stopsWork(status);
    // The last answer is the only one that can have run out since.
    const over = ended(answer!, i === answers.length - 1 ? today : checkedOn);
    if (stopped || over) {
      // A status counts from the day we heard of it, and an end date from the day after.
      if (stopped) takenAway = status.toLowerCase();
      lapse = { since: lapse?.since ?? (stopped ? checkedOn : addDays(expires!, 1)), back: null, says: `${requirement.title}: ${takenAway || "expired"}`, source };
    } else if (lapse && status !== undefined) {
      lapse = { ...lapse, since: takenAway ? lapse.since : null, back: lapse.back ?? checkedOn };
    }
  }
  return lapse;
}
