// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isGroup } from "@/domain/policy";
import type { Subject } from "@/domain/types";
import { countyOf } from "./towns";

/**
 * A provider in one county. A provider with locations in two counties has two of these, and only one for several
 * locations in the same county.
 */
export interface Spot {
  id: string;
  kind: string;
  county: string;
}

/** The specialty of a person or the type of a facility. */
export const kindOf = (subject: Subject) => (subject.kind === "practitioner" ? subject.specialty : subject.facilityType);
export const countiesOf = (subject: Subject) => [...new Set(subject.locations.map(countyOf).filter((county) => county !== null))];

/**
 * The counties where members can see each provider in the network. Medical groups are left out, because their doctors
 * are counted individually.
 */
export function spotsOf(subjects: Subject[], inNetwork: ReadonlySet<string>): { spots: Spot[]; notPlaced: string[] } {
  const counted = subjects.filter((subject) => inNetwork.has(subject.id) && !isGroup(subject));
  return {
    spots: counted.flatMap((subject) => countiesOf(subject).map((county) => ({ id: subject.id, kind: kindOf(subject), county }))),
    notPlaced: [...new Set(counted.flatMap(({ locations }) => locations.filter((one) => countyOf(one) === null).map(({ city, state }) => `${city}, ${state}`)))],
  };
}

/** The number of different providers for each county or specialty, highest first. */
export function countBy(spots: Spot[], by: "county" | "kind"): [string, number][] {
  const who = Map.groupBy(spots, (spot) => spot[by]);
  return [...who].map(([name, list]): [string, number] => [name, new Set(list.map(({ id }) => id)).size]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"));
}
