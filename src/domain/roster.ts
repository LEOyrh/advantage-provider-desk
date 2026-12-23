// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import { stateName } from "./describe";
import type { Location } from "./types";

/**
 * Who works at an organization, and what the plan has to do about each of them. A hospital or a medical group sends its
 * list. Being on it does not let anyone see members: everybody who practices on their own needs a review of their own.
 */

/** The last three need none (Medicare Managed Care Manual, chapter 6, section 60.3). */
export const WORKS_AS = {
  independent: "Sees members on their own",
  supervised: "Works only under someone's direct supervision",
  hospital: "Works only as part of hospital care",
  trainee: "Student, resident or fellow",
} as const;
export type WorksAs = keyof typeof WORKS_AS;

/** One person at one place. A change ends the line and starts a new one, so nothing the roster ever said is lost. */
export interface RosterLine {
  id: string;
  organizationId: string;
  npi: string;
  name: string;
  profession: string;
  locationId: string;
  worksAs: WorksAs;
  /** Can members find them in the plan's directory? */
  listed: boolean;
  /** What the organization says. */
  startedOn: string;
  /** The day the plan heard that they are there. A correction does not change it. Null for lines from before version 0.15. */
  addedOn: string | null;
  endedOn: string | null;
  endedWhy: "left" | "changed" | null;
}

/** Whoever members can find in the directory needs a review, whatever else they do there. */
export const needsOwnReview = ({ worksAs, listed }: Pick<RosterLine, "worksAs" | "listed">) => worksAs === "independent" || listed;

/** What the plan knows about someone from their own file. */
export interface Known {
  providerId: string;
  name: string;
  formerNames: string[];
  profession: string;
  /** In the network since. */
  since: string | null;
  /** The file that is open now. */
  openCase: string | null;
  /** When the plan last said no, or took them out of the network. */
  outSince: string | null;
  /** The places in their profile. Their own review was about these. */
  places: string[];
  /** The states of the licenses the plan has checked, each with the first day of the reviews in a row that had it. */
  licensedIn: Record<string, string>;
}

/** Their name is on the exclusion list, and nobody has found that it means someone else. */
export interface Held {
  caseId: string;
  /** The line of that file where it stands. */
  line: string;
  /** Somebody compared the number, and it is them. */
  confirmed: boolean;
}

/** What the exclusion list said when the plan last asked it about someone. */
export interface StaffAnswer {
  name: string;
  on: string;
  found: boolean;
}

export type Standing = "held" | "in_network" | "applying" | "out" | "no_review" | "no_answer" | "invited" | "nobody";

export interface Colleague {
  npi: string;
  name: string;
  profession: string;
  /** `not` says why they cannot see members at this one place, whatever is true elsewhere. */
  lines: (RosterLine & { not: string | null })[];
  needsReview: boolean;
  standing: Standing;
  says: string;
  /** What that means. */
  more: string;
  /** May see members today, at one of these places or more. */
  may: boolean;
  known: Known | null;
  held: Held | null;
}

/** Names and titles without accents, capitals or punctuation. */
export const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Only these two may see members. */
const MAY: Standing[] = ["in_network", "no_review"];

interface About {
  held: Held | null;
  known: Known | null;
  needsReview: boolean;
  answer: StaffAnswer | null;
  invitedOn: string | null;
  how: string;
}

function standingOf({ held, known, needsReview, answer, invitedOn, how }: About): Pick<Colleague, "standing" | "says" | "more"> {
  if (held?.confirmed) return { standing: "held", says: "Excluded from federal health programs", more: "Cannot see members, and cannot work there." };
  if (held) return { standing: "held", says: "Their name is on the exclusion list", more: "Cannot see members until somebody has compared the Social Security number." };
  if (known?.since) return { standing: "in_network", says: `In network since ${longDate(known.since)}`, more: "" };
  if (known?.openCase) return { standing: "applying", says: "Applying", more: "Cannot see members before the decision." };
  // Somebody the plan turned down stays out, whatever the list says they do there now.
  if (known?.outSince) return { standing: "out", says: `Not in the network since ${longDate(known.outSince)}`, more: "Cannot see members. Tell the organization." };
  if (needsReview && invitedOn) return { standing: "invited", says: `Invited on ${longDate(invitedOn)}`, more: "Cannot see members yet." };
  if (needsReview) return { standing: "nobody", says: "Has never applied", more: "Cannot see members. Recruiting has them on its list." };
  if (!answer) return { standing: "no_answer", says: "The exclusion list has not answered yet", more: "Cannot see members until it does." };
  return { standing: "no_review", says: "Needs no review of their own", more: `${how}. ${answer.found ? "The exclusion list has their name, and it is someone else." : `Not on the exclusion list on ${longDate(answer.on)}.`}` };
}

/**
 * The first day on which somebody could see members at a place, as far as their license goes. Empty for a place in their
 * profile, which was part of their review. Any other one is reached only by a license from the same state. Null if there is none.
 */
export const reachedOn = ({ places, licensedIn }: Pick<Known, "places" | "licensedIn">, place: Pick<Location, "id" | "state">): string | null => (places.includes(place.id) ? "" : (licensedIn[place.state] ?? null));

function whyNotHere(line: RosterLine, known: Known | null, places: Map<string, Location>, today: string): string | null {
  if (line.startedOn > today) return `Starts on ${longDate(line.startedOn)}.`;
  const place = places.get(line.locationId)!;
  if (!known?.since || reachedOn(known, place) !== null) return null;
  const states = Object.keys(known.licensedIn);
  return `Cannot see members here. ${states.length > 0 ? `Their license is from ${states.map(stateName).join(" and ")}` : "We have no license from them"}, and this is ${stateName(place.state)}.`;
}

/** Everything the plan knows that a roster does not say, by the number of the person. */
export interface Around {
  known: Map<string, Known>;
  invited: Map<string, string>;
  held: Map<string, Held>;
  answers: Map<string, StaffAnswer>;
  /** By the id of the place. */
  places: Map<string, Location>;
  today: string;
}

/** Everybody who works there now, those who need something first. */
export function colleagues(lines: RosterLine[], around: Around): Colleague[] {
  const by = Map.groupBy(lines.filter((l) => l.endedOn === null), (l) => l.npi);
  const order: Standing[] = ["held", "out", "nobody", "no_answer", "invited", "applying", "in_network", "no_review"];
  return [...by.entries()]
    .map(([npi, mine]): Colleague => {
      const { name, profession, worksAs } = mine[0];
      const known = around.known.get(npi) ?? null;
      const held = around.held.get(npi) ?? null;
      const needsReview = mine.some(needsOwnReview);
      // An answer about another name says nothing about this one.
      const last = around.answers.get(npi);
      const answer = last && plain(last.name) === plain(name) ? last : null;
      const here = mine.map((line) => ({ ...line, not: whyNotHere(line, known, around.places, around.today) }));
      const stands = standingOf({ held, known, needsReview, answer, invitedOn: around.invited.get(npi) ?? null, how: WORKS_AS[worksAs] });
      return { npi, name, profession, lines: here, needsReview, known, held, ...stands, may: MAY.includes(stands.standing) && here.some((l) => l.not === null) };
    })
    .sort((a, b) => order.indexOf(a.standing) - order.indexOf(b.standing) || a.name.localeCompare(b.name));
}
