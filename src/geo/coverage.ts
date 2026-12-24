// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isGroup } from "@/domain/policy";
import type { Subject } from "@/domain/types";
import { countyOf } from "./towns";

/** A provider in one county. Someone who works in two counties is there twice, and at two places in one county once. */
export interface Spot {
  id: string;
  kind: string;
  county: string;
}

/** What members look for: a specialty, or a kind of facility. */
export const kindOf = (subject: Subject) => (subject.kind === "practitioner" ? subject.specialty : subject.facilityType);
export const countiesOf = (subject: Subject) => [...new Set(subject.locations.map(countyOf).filter((county) => county !== null))];

/** Where members can see somebody today. A medical group is not counted, because its doctors are. */
export function spotsOf(subjects: Subject[], inNetwork: ReadonlySet<string>): { spots: Spot[]; notPlaced: string[] } {
  const counted = subjects.filter((subject) => inNetwork.has(subject.id) && !isGroup(subject));
  return {
    spots: counted.flatMap((subject) => countiesOf(subject).map((county) => ({ id: subject.id, kind: kindOf(subject), county }))),
    notPlaced: [...new Set(counted.flatMap(({ locations }) => locations.filter((one) => countyOf(one) === null).map(({ city, state }) => `${city}, ${state}`)))],
  };
}

/** How many different providers there are for each county or each specialty, the most first. */
export function countBy(spots: Spot[], by: "county" | "kind"): [string, number][] {
  const who = Map.groupBy(spots, (spot) => spot[by]);
  return [...who].map(([name, list]): [string, number] => [name, new Set(list.map(({ id }) => id)).size]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"));
}
