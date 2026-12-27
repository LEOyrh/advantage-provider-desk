// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "./dates";
import { stateName } from "./labels";
import { plain } from "./names";
import type { Location } from "./types";

/**
 * Who works at an organization, and what the plan still has to do about each person. A hospital or medical group sends
 * its roster. Being on it doesn't allow a person to see members, because everyone who practices independently needs
 * their own review.
 */

/**
 * The last three don't need their own review unless they are in the directory (Medicare Managed Care Manual, chapter 6,
 * section 60.3).
 */
export const WORKS_AS = {
  independent: "Sees members on their own",
  supervised: "Works only under someone's direct supervision",
  hospital: "Works only as part of hospital care",
  trainee: "Student, resident or fellow",
} as const;
export type WorksAs = keyof typeof WORKS_AS;

/** One person at one location. A change ends the entry and adds a new one, so the roster keeps its full history. */
export interface RosterLine {
  id: string;
  organizationId: string;
  npi: string;
  name: string;
  profession: string;
  locationId: string;
  worksAs: WorksAs;
  /** Whether members can find the person in the directory. */
  listed: boolean;
  /** The start date that the organization reported. */
  startedOn: string;
  /**
   * The day the plan was told that the person works there. A correction doesn't change it. Null for entries from before
   * version 0.15.
   */
  addedOn: string | null;
  endedOn: string | null;
  endedWhy: "left" | "changed" | null;
}

/** Anyone listed in the directory needs their own review, whatever their role is. */
export const needsOwnReview = ({ worksAs, listed }: Pick<RosterLine, "worksAs" | "listed">) => worksAs === "independent" || listed;

/** What the plan knows about a person from their own files. */
export interface Known {
  providerId: string;
  name: string;
  formerNames: string[];
  profession: string;
  since: string | null;
  /** The ID of the open file. */
  openCase: string | null;
  /** The day the plan last declined the person or removed them from the network. */
  outSince: string | null;
  /** The locations in their profile, which their own review covered. */
  places: string[];
  /**
   * The states of the licenses on the last full review. The date is the start of the unbroken series of reviews that
   * included that state.
   */
  licensedIn: Record<string, string>;
}

/** The person's name matches an entry on the exclusion list, and it hasn't been ruled out. */
export interface Held {
  caseId: string;
  /** The item on that file with the match. */
  line: string;
  /** A person compared the Social Security number and confirmed the match. */
  confirmed: boolean;
}

/** The last result from the exclusion list for a person on the roster. */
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
  /** `not` says why the person can't see members at this location, or null if they can. */
  lines: (RosterLine & { not: string | null })[];
  needsReview: boolean;
  standing: Standing;
  says: string;
  more: string;
  /** Whether the person can see members today at one or more of these locations. */
  may: boolean;
  known: Known | null;
  held: Held | null;
}

/** The only two statuses that allow a person to see members. */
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
  if (held) return { standing: "held", says: "Same name as someone on the exclusion list", more: "Cannot see members until the Social Security number has been compared." };
  if (known?.since) return { standing: "in_network", says: `In network since ${longDate(known.since)}`, more: "" };
  if (known?.openCase) return { standing: "applying", says: "Applying", more: "Cannot see members until they are approved." };
  // A person the plan declined stays out, whatever role the roster gives them now.
  if (known?.outSince) return { standing: "out", says: `Not in the network since ${longDate(known.outSince)}`, more: "Cannot see members. Notify the organization." };
  if (needsReview && invitedOn) return { standing: "invited", says: `Invited on ${longDate(invitedOn)}`, more: "Cannot see members yet." };
  if (needsReview) return { standing: "nobody", says: "Has not applied", more: "Cannot see members. They are on the recruiting list." };
  if (!answer) return { standing: "no_answer", says: "Exclusion check pending", more: "Cannot see members until the check is complete." };
  return { standing: "no_review", says: "No separate review needed", more: `${how}. ${answer.found ? "The match on the exclusion list is a different person." : `Not on the exclusion list on ${longDate(answer.on)}.`}` };
}

/**
 * The first day on which the person's license covers a location. Empty for a location in their profile, because their
 * own review covered it. Any other location needs a license from the same state. Null if there is none.
 */
export const reachedOn = ({ places, licensedIn }: Pick<Known, "places" | "licensedIn">, place: Pick<Location, "id" | "state">): string | null => (places.includes(place.id) ? "" : (licensedIn[place.state] ?? null));

function whyNotHere(line: RosterLine, known: Known | null, places: Map<string, Location>, today: string): string | null {
  if (line.startedOn > today) return `Starts on ${longDate(line.startedOn)}.`;
  const place = places.get(line.locationId)!;
  if (!known?.since || reachedOn(known, place) !== null) return null;
  const states = Object.keys(known.licensedIn);
  return `Cannot see members here. ${states.length > 0 ? `Their license is from ${states.map(stateName).join(" and ")}` : "We do not have a license on file"}, and this is ${stateName(place.state)}.`;
}

/** What the plan knows beyond the roster, by NPI. */
export interface Around {
  known: Map<string, Known>;
  invited: Map<string, string>;
  held: Map<string, Held>;
  answers: Map<string, StaffAnswer>;
  places: Map<string, Location>;
  today: string;
}

/** Everyone who works there now, sorted so that people who need action come first. */
export function colleagues(lines: RosterLine[], around: Around): Colleague[] {
  const by = Map.groupBy(lines.filter((l) => l.endedOn === null), (l) => l.npi);
  const order: Standing[] = ["held", "out", "nobody", "no_answer", "invited", "applying", "in_network", "no_review"];
  return [...by.entries()]
    .map(([npi, mine]): Colleague => {
      const { name, profession, worksAs } = mine[0];
      const known = around.known.get(npi) ?? null;
      const held = around.held.get(npi) ?? null;
      const needsReview = mine.some(needsOwnReview);
      // A result for a different name doesn't count for this person.
      const last = around.answers.get(npi);
      const answer = last && plain(last.name) === plain(name) ? last : null;
      const here = mine.map((line) => ({ ...line, not: whyNotHere(line, known, around.places, around.today) }));
      const stands = standingOf({ held, known, needsReview, answer, invitedOn: around.invited.get(npi) ?? null, how: WORKS_AS[worksAs] });
      return { npi, name, profession, lines: here, needsReview, known, held, ...stands, may: MAY.includes(stands.standing) && here.some((l) => l.not === null) };
    })
    .sort((a, b) => order.indexOf(a.standing) - order.indexOf(b.standing) || a.name.localeCompare(b.name));
}
