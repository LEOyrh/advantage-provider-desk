// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import type { RosterLine } from "./roster";

/**
 * Works out on which days a person works at a location, from everything organizations have reported about it. Each
 * period is calculated from the full history, so a gap in the past stays a gap even if another organization lists the
 * person there later.
 */

/** A period that starts on `from` and ends the day before `to`. Null means that it hasn't ended. */
export interface Days {
  from: string;
  to: string | null;
}
/** A period in which nobody can work for the plan at an organization, and the day the plan learned about it. */
export interface Closed extends Days {
  heardOn: string;
}
/** An organization and its periods in the network. Both lists are empty if it was never in the network. */
export interface Host {
  name: string;
  open: Days[];
  closed: Closed[];
}

/** The person works there since a day, or stopped on a day. */
export type Presence = { since: string } | { goneOn: string; why: string };

export interface AtPlace {
  today: string;
  /** True if the location is in the person's own profile, which means that they reported it themselves. */
  own: boolean;
  /**
   * The days on which the plan reviewed the person with all their locations: the first day in the network and each full
   * review since.
   */
  reviews: string[];
  /** The first day their license covered this location. */
  reach: string;
  lines: RosterLine[];
  hosts: Map<string, Host>;
}

export const later = (a: string, b: string) => (a > b ? a : b);
export const has = ({ from, to }: Days, day: string) => from <= day && (to === null || day < to);
/** The days that are in both periods. */
export function shared(a: Days, b: Days): Days[] {
  const from = later(a.from, b.from);
  const to = [a.to, b.to].filter((day) => day !== null).sort()[0] ?? null;
  return to === null || from < to ? [{ from, to }] : [];
}
/** The first periods without the days of the second. */
export const without = (days: Days[], { from, to }: Days): Days[] => days.flatMap((d) => [...shared(d, { from: "", to: from }), ...(to === null ? [] : shared(d, { from: to, to: null }))]);

/** Null if no organization that was in the network ever had the person there. */
export function presenceAt({ today, own, reviews, reach, lines, hosts }: AtPlace): Presence | null {
  // Skip entries that start in the future, and entries that ended before they started.
  const started = lines.filter((l) => l.startedOn <= today && (l.endedOn === null || l.startedOn <= l.endedOn));

  // The person's end dates: an organization reported that they left, or the organization itself left the network.
  const ends = started.flatMap((l) => {
    const { name, closed } = hosts.get(l.organizationId)!;
    const known = closed.filter((c) => l.addedOn === null || l.addedOn <= c.heardOn);
    return [
      ...known.flatMap((c) => shared(c, { from: l.startedOn, to: l.endedOn }).map(({ from }) => ({ on: from, heardOn: c.heardOn, isClosed: true, why: `${name} is no longer in the network.` }))),
      ...(l.endedWhy === "left" ? [{ on: l.endedOn!, heardOn: l.endedOn!, isClosed: false, why: `${name} reports that they left on ${longDate(l.endedOn!)}.` }] : []),
    ];
  });
  // After such an end, an organization may report that the person was there all along, or from a day already reported
  // to the claims system as unpaid. The plan can't tell which report was right, so the person counts again only from
  // the day of the new report. The same applies if an organization reports past days while it is out of the network
  // itself.
  const heardGone = ends.map((end) => end.heardOn);
  /** The first day each organization has reported so far. After a gap, it can't add the days before that one later. */
  const given: { by: string; saidOn: string; day: string }[] = [];
  const opens = ({ startedOn, organizationId }: RosterLine, saidOn: string | null) => {
    if (!saidOn) return startedOn;
    const isOut = hosts.get(organizationId)!.closed.some((c) => c.heardOn <= saidOn && has(c, saidOn));
    const theirs = given.filter((one) => one.by === organizationId && one.saidOn < saidOn);
    const isUnpaid = heardGone.some((gone) => gone < saidOn && (startedOn <= gone || theirs.some(({ day }) => startedOn < day)));
    return isOut || isUnpaid ? later(startedOn, saidOn) : startedOn;
  };
  // The first day that counts for each entry. An entry that replaces a corrected one was reported on the day of the
  // correction. If it gives an earlier start, that is a new report about the past, and the days the old entry already
  // covered stay covered.
  const starts = new Map<RosterLine, string>();
  for (const [i, l] of lines.entries()) {
    const was = lines.slice(0, i).findLast((one) => one.organizationId === l.organizationId);
    const isCorrected = was?.endedWhy === "changed";
    const saidOn = isCorrected ? was.endedOn : l.addedOn;
    const before = isCorrected ? starts.get(was)! : null;
    starts.set(l, before === null ? opens(l, saidOn) : l.startedOn >= before ? l.startedOn : [before, opens(l, saidOn)].sort()[0]);
    given.push({ by: l.organizationId, saidOn: saidOn ?? "", day: starts.get(l)! });
    // The correction moves a start that already counted into the future, so the claims system was told that the days
    // from now on are unpaid.
    if (saidOn !== null && l.startedOn > saidOn && before !== null && before <= saidOn) heardGone.push(saidOn);
  }

  // A person can only work for the plan at an organization that is in the network.
  const all = started.flatMap((l) => hosts.get(l.organizationId)!.open.flatMap((days) => shared(days, { from: later(starts.get(l)!, reach), to: l.endedOn })).map((days) => ({ ...days, line: l })));
  // A corrected entry was replaced by a newer one, so it doesn't count.
  const there = all.filter(({ line }) => line.endedWhy !== "changed");

  if (own) {
    // The person reported this location themselves. That counts until an organization reports otherwise, and again from
    // the next full review.
    const gaps = ends
      .filter((end) => !there.some((days) => has(days, end.on)))
      .map((end) => ({ ...end, from: end.on, to: [...there.map((d) => d.from).filter((day) => day > end.on), ...reviews.filter((day) => day > end.heardOn)].sort()[0] ?? null }));
    const [now] = gaps.filter((gap) => has(gap, today)).sort((a, b) => a.from.localeCompare(b.from));
    return now ? { goneOn: now.from, why: now.why } : { since: gaps.map((gap) => gap.to!).reduce(later, "") };
  }

  if (there.some((days) => has(days, today))) {
    // Two organizations can list the person here. Count from the earliest day without a gap.
    let since = today;
    for (let before; (before = there.find((d) => d.from < since && (d.to === null || d.to >= since))); ) since = before.from;
    return { since };
  }
  if (all.length > 0) {
    const last = all.reduce((a, b) => (a.to! > b.to! ? a : b));
    return { goneOn: last.to!, why: ends.find((end) => end.on === last.to)?.why ?? `${hosts.get(last.line.organizationId)!.name} no longer lists them there.` };
  }
  // The organization left the network before the person's first day there counted.
  const [first] = ends.filter((end) => end.isClosed).sort((a, b) => a.on.localeCompare(b.on));
  return first ? { goneOn: first.on, why: first.why } : null;
}
