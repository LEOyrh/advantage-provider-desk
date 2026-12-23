// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import type { RosterLine } from "./roster";

/**
 * On which days somebody is at a place, from everything that was ever said about it. Every stretch of days is worked out
 * for itself, and never from what is left today. So a gap stays a gap, whoever has them there later.
 */

/** From a day on, until the day before another one. Null goes on. */
export interface Days {
  from: string;
  to: string | null;
}
/** Days on which nobody works anywhere for an organization, and the day the plan heard of it. */
export interface Closed extends Days {
  heardOn: string;
}
/** An organization, and the days of its place in the network. One that never had any has no days at all. */
export interface Host {
  name: string;
  open: Days[];
  closed: Closed[];
}

/** They are there since a day, or they are not there any more. */
export type Presence = { since: string } | { goneOn: string; why: string };

export interface AtPlace {
  today: string;
  /** Is it in their own profile? Then they say themselves that they work there. */
  own: boolean;
  /** The days on which the plan looked at them with all their places: the first day in the network, and every full review since. */
  reviews: string[];
  /** The first day on which their license reached this place. */
  reach: string;
  /** What every organization has said about them at this place. */
  lines: RosterLine[];
  hosts: Map<string, Host>;
}

export const later = (a: string, b: string) => (a > b ? a : b);
export const has = ({ from, to }: Days, day: string) => from <= day && (to === null || day < to);
/** The days that are in both. */
export function shared(a: Days, b: Days): Days[] {
  const from = later(a.from, b.from);
  const to = [a.to, b.to].filter((day) => day !== null).sort()[0] ?? null;
  return to === null || from < to ? [{ from, to }] : [];
}
/** What is left of these days without some others. */
export const without = (days: Days[], { from, to }: Days): Days[] => days.flatMap((d) => [...shared(d, { from: "", to: from }), ...(to === null ? [] : shared(d, { from: to, to: null }))]);

/** Null when nobody who counts has ever had them there. */
export function presenceAt({ today, own, reviews, reach, lines, hosts }: AtPlace): Presence | null {
  // Whoever starts next month changes nothing today, and neither does somebody who never started.
  const started = lines.filter((l) => l.startedOn <= today && (l.endedOn === null || l.startedOn <= l.endedOn));

  // Somebody said that they left, or the organization there lost its place and took its people along.
  const ends = started.flatMap((l) => {
    const { name, closed } = hosts.get(l.organizationId)!;
    const known = closed.filter((c) => l.addedOn === null || l.addedOn <= c.heardOn);
    return [
      ...known.flatMap((c) => shared(c, { from: l.startedOn, to: l.endedOn }).map(({ from }) => ({ on: from, heardOn: c.heardOn, isClosed: true, why: `${name} has no place in the network any more.` }))),
      ...(l.endedWhy === "left" ? [{ on: l.endedOn!, heardOn: l.endedOn!, isClosed: false, why: `${name} says they left on ${longDate(l.endedOn!)}.` }] : []),
    ];
  });
  // After that somebody says that they were there all along, or from a day that claims has heard to be unpaid. They are back
  // from the day we heard it. Nobody knows what was true in between, and whoever said it first may have been right. What an
  // organization says about the past while it has no place itself opens no day either.
  const heardGone = ends.map((end) => end.heardOn);
  /** An organization has said "not before this day" about somebody who was gone. It cannot fill in the days before that later. */
  const notBefore: { by: string; saidOn: string; day: string }[] = [];
  const opens = ({ startedOn, organizationId }: RosterLine, saidOn: string | null) => {
    if (!saidOn) return startedOn;
    const isOut = hosts.get(organizationId)!.closed.some((c) => c.heardOn <= saidOn && has(c, saidOn));
    const isUnpaid = heardGone.some((day) => day < saidOn && startedOn <= day) || notBefore.some((one) => one.by === organizationId && one.saidOn < saidOn && startedOn < one.day);
    return isOut || isUnpaid ? later(startedOn, saidOn) : startedOn;
  };
  // The first day that counts, line by line. The one after a corrected line was said on the day of the correction. If it
  // names an earlier day, that is something new about the past, and what the line before had opened stays open.
  const starts = new Map<RosterLine, string>();
  for (const [i, l] of lines.entries()) {
    const was = lines.slice(0, i).findLast((one) => one.organizationId === l.organizationId);
    const isCorrected = was?.endedWhy === "changed";
    const saidOn = isCorrected ? was.endedOn : l.addedOn;
    const before = isCorrected ? starts.get(was)! : null;
    starts.set(l, before === null ? opens(l, saidOn) : l.startedOn >= before ? l.startedOn : [before, opens(l, saidOn)].sort()[0]);
    if (saidOn === null || l.startedOn <= saidOn) continue;
    // They are not there yet after all, so claims has heard that day that nobody pays.
    if (before !== null && before <= saidOn) heardGone.push(saidOn);
    if (heardGone.some((day) => day <= saidOn)) notBefore.push({ by: l.organizationId, saidOn, day: l.startedOn });
  }

  // Only an organization in the network can have them there for the plan.
  const all = started.flatMap((l) => hosts.get(l.organizationId)!.open.flatMap((days) => shared(days, { from: later(starts.get(l)!, reach), to: l.endedOn })).map((days) => ({ ...days, line: l })));
  // A corrected line has another one in its place, which knows better.
  const there = all.filter(({ line }) => line.endedWhy !== "changed");

  if (own) {
    // They say themselves that they work there. That counts until somebody says otherwise, and again from their next review.
    const gaps = ends
      .filter((end) => !there.some((days) => has(days, end.on)))
      .map((end) => ({ ...end, from: end.on, to: [...there.map((d) => d.from).filter((day) => day > end.on), ...reviews.filter((day) => day > end.heardOn)].sort()[0] ?? null }));
    const [now] = gaps.filter((gap) => has(gap, today)).sort((a, b) => a.from.localeCompare(b.from));
    return now ? { goneOn: now.from, why: now.why } : { since: gaps.map((gap) => gap.to!).reduce(later, "") };
  }

  if (there.some((days) => has(days, today))) {
    // Two organizations can have them there. The time counts from the first one, as long as there is no gap.
    let since = today;
    for (let before; (before = there.find((d) => d.from < since && (d.to === null || d.to >= since))); ) since = before.from;
    return { since };
  }
  if (all.length > 0) {
    const last = all.reduce((a, b) => (a.to! > b.to! ? a : b));
    return { goneOn: last.to!, why: ends.find((end) => end.on === last.to)?.why ?? `${hosts.get(last.line.organizationId)!.name} does not have them there any more.` };
  }
  // It had lost its place before their first day there counted.
  const [first] = ends.filter((end) => end.isClosed).sort((a, b) => a.on.localeCompare(b.on));
  return first ? { goneOn: first.on, why: first.why } : null;
}
