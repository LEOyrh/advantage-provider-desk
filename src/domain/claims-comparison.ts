// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import { OPEN, STATUS_NAMES, inWords, type Entry, type Never, type Status } from "./feed";

/** Compares the records in the claims system with what was sent to it, and lists the differences. */

export interface ClaimsRecord {
  npi: string;
  name: string;
  placeId: string;
  placeName: string;
  status: Status;
  since: string;
  /** The number of the last message the claims system applied. 0 for a record that didn't come from this app. */
  version: number;
}

type Says = Pick<ClaimsRecord, "name" | "placeName" | "status" | "since">;
export interface Difference {
  key: string;
  name: string;
  placeName: string;
  claims: Says | null;
  /**
   * What the record should be. Null when the claims system shouldn't have a record for this provider at this location.
   */
  ours: Says | null;
}

/** Everything that is wrong in the claims system. A provider who is out of the network doesn't need a record there. */
export function differences(told: Map<string, Entry>, records: ClaimsRecord[], never: Never): Difference[] {
  const theirs = new Map(records.map((r) => [`${r.npi} ${r.placeId}`, r]));
  const wrong: Difference[] = [];
  for (const [key, { name, place, status, since }] of told) {
    const claims = theirs.get(key) ?? null;
    const ours: Says = { name, placeName: place.name, status, since };
    const same = claims ? (Object.keys(ours) as (keyof Says)[]).every((what) => claims[what] === ours[what]) : status === "out";
    if (!same) wrong.push({ key, name, placeName: place.name, claims, ours });
  }
  // Leave a payment stop for an unknown provider in place. The claims team may have a reason for it, and removing it
  // could only cause wrong payments.
  for (const [key, claims] of theirs) {
    const { npi, name, placeName, status } = claims;
    if (told.has(key) || status === "do_not_pay") continue;
    const stop = never(npi);
    if (stop || OPEN.includes(status)) wrong.push({ key, name, placeName, claims, ours: stop && { name, placeName, status: "do_not_pay", since: stop.since } });
  }
  return wrong;
}

export function sayDifference({ claims, ours }: Pick<Difference, "claims" | "ours">): string {
  if (!claims) return `The claims system has no record. Should be: ${inWords(ours!)}.`;
  if (!ours) return `This provider is not in the network at this location, but the claims system lists them as “${STATUS_NAMES[claims.status]}” with a start date of ${longDate(claims.since)}.`;
  if (claims.status !== ours.status || claims.since !== ours.since) return `Claims system: ${inWords(claims)}. Should be: ${inWords(ours)}.`;
  return `The claims system has the name ${claims.name}, ${claims.placeName}. It should be ${ours.name}, ${ours.placeName}.`;
}
