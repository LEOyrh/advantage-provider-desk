// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Membership } from "@/db/load";
import { longDate } from "./dates";
import { evaluate, type Line } from "./evaluate";
import { sha256 } from "./hash";
import type { Moment } from "./notices";
import { MEDICAL_GROUP, SOURCE_NAMES, licensingBoard } from "./policy";
import type { Colleague, RosterLine } from "./roster";
import { confirmedIn, lapseOf, namedSince, type Confirmed } from "./stops";
import { taxonomyOf } from "./taxonomy";
import type { CaseFile, Subject } from "./types";

/**
 * What the member directory and the claims system have to know, worked out from decisions, rosters and findings. Nobody
 * types it in, so it cannot say anything else than the files do. A stop that protects members is immediate. Ending a
 * place in the network for good takes a decision.
 */

export type Status = "in_network" | "on_hold" | "do_not_pay" | "out";

/** A place the way a letter would need it. An empty street means that nobody has written it down yet. */
export interface Place {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
}

/** What members ask about, apart from where. Null where nobody has said. */
export interface Listing {
  accepting: boolean | null;
  languages: string[];
  sex: "Female" | "Male" | null;
}

/** One provider at one place. */
export interface Entry {
  npi: string;
  name: string;
  /** Null for a number that claims has and we do not. */
  providerId: string | null;
  person: boolean;
  /** National codes for the kind of provider. */
  taxonomy: string[];
  place: Place;
  status: Status;
  /** The first day the status counts for. */
  since: string;
  /** Members find them in the directory. */
  listed: boolean;
  listing: Listing;
  /** For people here. Neither system gets it. */
  why: string;
}

export const keyOf = ({ npi, place }: Pick<Entry, "npi" | "place">) => `${npi} ${place.id}`;

type Standing = Pick<Entry, "status" | "since" | "listed" | "why">;

export interface World {
  today: string;
  subjects: Map<string, Subject>;
  memberships: Membership[];
  /** Every file, from `momentOf`. */
  moments: Moment[];
  /** Whoever works at an organization today, by the organization. */
  colleagues: Map<string, Colleague[]>;
  roster: RosterLine[];
  places: Map<string, Place>;
  listings: Map<string, Listing>;
}

/** A file with what it says, whatever the age of its proof. A stop that nobody has lifted is still there when the proof is too old. */
export const momentOf = (file: CaseFile, today: string): Moment => ({ file, state: evaluate(file, today, { ageless: true }) });

/** The lists that say nobody may pay this provider. An excluded owner is another matter, see below. */
const NO_PAY = ["exclusion", "preclusion", "opt_out", "facility_exclusion", "facility_preclusion"];
const later = (a: string, b: string) => (a > b ? a : b);
const isGroup = (subject: Subject) => subject.kind === "organization" && subject.facilityType === MEDICAL_GROUP;

interface About {
  today: string;
  place: Place;
  subject: Subject;
  member: Membership;
  /** Their own files. */
  files: Moment[];
  /** What was confirmed about them on the files of the places where they work. */
  atWork: Confirmed[];
}

/** What was confirmed about a provider and still counts, and the days on which the rest of it ended. */
function confirmedAbout(files: CaseFile[], atWork: Confirmed[]) {
  const approvals = files.flatMap(({ decision }) => (decision?.outcome === "approved" ? [decision.decidedOn] : [])).sort();
  /** Only an approval from a later day ends it. */
  const endOf = (found: Confirmed) => approvals.find((day) => day > found.on);
  const onFile = files.flatMap(confirmedIn);
  const lists = [...onFile.filter((one) => NO_PAY.includes(one.requirementId)), ...atWork];
  const owners = onFile.filter((one) => one.requirementId === "owner_exclusion");
  const [never = null] = lists.filter((one) => !endOf(one)).sort((a, b) => a.since.localeCompare(b.since));
  return { never, owner: owners.find((one) => !endOf(one)), ended: [...lists, ...owners].flatMap((one) => endOf(one) ?? []) };
}

/** What was confirmed on the files of the places where somebody works. */
const atWorkIn = (files: CaseFile[], npi: string) => files.flatMap(confirmedIn).filter((one) => one.requirementId === "staff_exclusion" && one.target === npi);

/** Why nobody may pay the bills under this number, whether there is a place in the network for it or not. Null when nobody has confirmed anything. */
export function neverPaid(npi: string, { subjects, files }: Pick<World, "subjects"> & { files: CaseFile[] }): Confirmed | null {
  const all = [...subjects.values()];
  const self = all.find((s) => s.npi === npi);
  const atWork = atWorkIn(files, npi);
  if (self) return confirmedAbout(files.filter((file) => file.record.subject.id === self.id), atWork).never;
  // Without a file of their own, the list itself says when it is over. The database keeps those answers.
  const still = all.some((s) => s.kind === "organization" && s.staff.some((one) => one.id === npi && one.excluded));
  return still ? confirmedAbout([], atWork).never : null;
}

/** Where a provider stands with the plan. At one place it can be different from another, because a license is for one state. */
function standingAt({ today, place, subject, member, files, atWork }: About): Standing {
  const { never, owner, ended } = confirmedAbout(files.map(({ file }) => file), atWork);

  // Payment ends on the first day on the list, which can be long before anybody here noticed (42 CFR 1001.1901(b)).
  if (never) return { status: "do_not_pay", since: never.since, listed: false, why: `Confirmed on the ${SOURCE_NAMES[never.source]}.` };
  if (member.status === "ended") return { status: "out", since: member.endedOn!, listed: false, why: "The committee ended their place in the network." };

  if (owner) {
    const who = files.flatMap(({ state }) => state.lines).find((line) => line.requirement.id === "owner_exclusion" && line.target === owner.target)?.targetName ?? "Someone who";
    return { status: "on_hold", since: later(member.since, owner.seenOn), listed: false, why: `${who} owns part of it and is on the ${SOURCE_NAMES[owner.source]}.` };
  }

  // Their license for another place counts here as well when the same board gave it out. Which board that is, the file says
  // if it has asked about this place: a tribal clinic can have a doctor with a license from another state.
  const askedOf = files.flatMap(({ state }) => state.lines).flatMap((line) => (line.requirement.id === "license" && line.target === place.id ? line.tries : [])).at(-1)?.source;
  const board = subject.kind === "practitioner" ? (askedOf ?? licensingBoard(subject, place.state)) : null;
  const isFor = (line: Line) => line.target === null || line.target === place.id || (board !== null && line.tries.at(-1)?.source === board);
  const lapses = files.flatMap(({ file, state }) =>
    state.lines.filter(isFor).flatMap((line) => {
      const lapse = lapseOf(line, file.decision?.decidedOn ?? today);
      return lapse ? [{ ...lapse, decision: file.decision }] : [];
    }),
  );
  const [lapse] = lapses.filter((one) => one.since && !one.decision).sort((a, b) => a.since!.localeCompare(b.since!));
  if (lapse) return { status: "on_hold", since: later(member.since, lapse.since!), listed: false, why: `${lapse.says}, according to the ${SOURCE_NAMES[lapse.source]}.${lapse.back ? " It is in effect again, and nobody has decided the file yet." : ""}` };

  // Members can still find them. A name alone has nothing to do with their care, and most such matches are someone else.
  const listed = !isGroup(subject);
  const [named] = files
    .filter(({ file }) => !file.decision)
    .flatMap(({ file, state }) => state.lines.map((line) => ({ file, line })))
    .filter(({ line }) => NO_PAY.includes(line.requirement.id) && line.findings.some((f) => f.kind === "possible_match" && !f.resolution));
  if (named) return { status: "on_hold", since: later(member.since, namedSince(named.line, named.file.record.subject.name)), listed, why: `Their name is on the ${SOURCE_NAMES[named.line.check!.source]}. Nobody has compared the number yet.` };

  // Nobody pays for the days of a stop once it is over. They are back from the day the board or a decision says so.
  const back = lapses.flatMap((one) => (one.since === null ? [one.back!] : one.decision?.outcome === "approved" ? [one.decision.decidedOn] : []));
  return { status: "in_network", since: [member.since, ...ended, ...back].reduce(later), listed, why: listed ? "In the network." : "In the network. Members look for its doctors, not for the group." };
}

/** Everybody who has, or had, a place in the network, at each place they work. */
export function entriesOf(world: World): Entry[] {
  const { today, subjects, memberships, moments, colleagues, roster, places, listings } = world;
  const memberOf = new Map(memberships.map((m) => [m.providerId, m]));
  const standing = (member: Membership, placeId: string) => {
    const subject = subjects.get(member.providerId)!;
    return standingAt({
      today, subject, member,
      place: places.get(placeId)!,
      files: moments.filter(({ file }) => file.record.subject.id === subject.id),
      atWork: subject.kind === "practitioner" ? atWorkIn(moments.map(({ file }) => file), subject.npi) : [],
    });
  };

  const entry = (member: Membership, placeId: string, stands: Standing): Entry => {
    const subject = subjects.get(member.providerId)!;
    return {
      npi: subject.npi,
      name: subject.name,
      providerId: subject.id,
      person: subject.kind === "practitioner",
      taxonomy: taxonomyOf(subject),
      place: places.get(placeId)!,
      listing: listings.get(subject.id) ?? { accepting: null, languages: [], sex: null },
      ...stands,
    };
  };

  /** Where one person stands at one place, or null when nobody has to know of the two together. */
  const personAt = (member: Membership, subject: Subject, placeId: string): Standing | null => {
    const stands = standing(member, placeId);
    const own = subject.locations.some((l) => l.id === placeId);
    // The last time that somebody here looked at all of it, with the places where they work. A finding of the monthly check is no such look.
    const reviewed = moments.flatMap(({ file }) => (file.record.subject.id === subject.id && file.record.reason !== "monitoring" && file.decision?.outcome === "approved" ? [file.decision.decidedOn] : [])).reduce(later, member.since);
    const from = (day: string) => (OPEN.includes(stands.status) ? { since: later(stands.since, day) } : {});
    const lines = roster.filter((l) => l.npi === subject.npi && l.locationId === placeId);
    const leaving = lines.filter((l) => l.endedWhy === "left").map((l) => l.endedOn!).sort();
    // Somebody had said that they left, and a later list says that they were there all along. They are back from the day we
    // heard it. Nobody knows what was true in between, and the first list may have been the right one.
    const startOf = ({ startedOn, addedOn }: RosterLine) => {
      const left = addedOn && leaving.findLast((day) => day < addedOn);
      return left && startedOn <= left ? addedOn : startedOn;
    };
    // Whoever starts next month changes nothing today.
    const now = lines.filter((l) => l.endedOn === null && l.startedOn <= today).map((line) => {
      const organization = memberOf.get(line.organizationId);
      return { ...line, organization, there: organization && { ...standing(organization, placeId), group: isGroup(subjects.get(organization.providerId)!) } };
    });
    const open = now.filter((line) => {
      const works = colleagues.get(line.organizationId)?.find((c) => c.npi === subject.npi)?.lines.find((l) => l.id === line.id);
      return line.there && OPEN.includes(line.there.status) && works?.not === null;
    });
    if (open.length > 0) {
      // Two organizations can have them there. The first one is enough.
      const [first] = open.map((l) => later(startOf(l), l.organization!.since)).sort();
      // At a place of their own the list does not say since when, unless they had left it in between.
      const away = leaving.at(-1);
      const back = away && first > away ? [first, ...(reviewed > away ? [reviewed] : [])].sort()[0] : member.since;
      // The organization says itself whether members can make an appointment with them there. In a building that members cannot find, they cannot.
      return { ...stands, listed: stands.listed && open.some((l) => l.listed && (l.there!.listed || l.there!.group)), ...from(own ? back : first) };
    }
    // An organization takes its people along when it goes.
    const closed = now.find((l) => l.there && !OPEN.includes(l.there.status));
    // For a place of their own only a list that says they left counts. A corrected line says nothing about them.
    const left = now.length === 0 ? lines.filter((l) => l.endedOn !== null && (!own || l.endedWhy === "left")).at(-1) : undefined;
    const end = closed
      ? { on: closed.there!.since, why: `${subjects.get(closed.organizationId)!.name} has no place in the network any more.` }
      : left && { on: left.endedOn!, why: `${subjects.get(left.organizationId)!.name} says they left on ${longDate(left.endedOn!)}.` };
    // Their own review was about this place. If it came later, it is the last word.
    if (end && own && end.on < reviewed) return { ...stands, ...from(reviewed) };
    if (end) return gone(stands, end.on, end.why);
    // Without a line, nobody but they themselves ever said that they work there.
    return own ? stands : null;
  };

  return memberships.flatMap((member) => {
    const subject = subjects.get(member.providerId)!;
    const own = subject.locations.map((l) => l.id);
    if (subject.kind === "organization") return own.map((placeId) => entry(member, placeId, standing(member, placeId)));
    const all = new Set([...own, ...roster.filter((l) => l.npi === subject.npi).map((l) => l.locationId)]);
    return [...all].flatMap((placeId) => {
      const stands = personAt(member, subject, placeId);
      return stands ? [entry(member, placeId, stands)] : [];
    });
  });
}

/** Members can be seen there, or could be once somebody has looked. */
const OPEN: Status[] = ["in_network", "on_hold"];

/** They have stopped at this place, and may go on at others. What is worse than that stays as it is. */
const gone = (stands: Standing, since: string, why: string): Standing => (OPEN.includes(stands.status) ? { status: "out", since, listed: false, why } : stands);

/** Finds out whether somebody may be paid at all, see `neverPaid`. */
type Never = (npi: string) => Confirmed | null;

/** Where somebody stands who has no place here. Out could still be paid as a visit outside the network, so a list goes on counting. */
export const outside = (stop: Confirmed | null, today: string, why: string): Standing =>
  stop ? { status: "do_not_pay", since: stop.since, listed: false, why: `Not in the network, and confirmed on the ${SOURCE_NAMES[stop.source]}.` } : { status: "out", since: today, listed: false, why };

/** What the two systems have not been told yet. `told` is the last thing they were told, by `keyOf`. */
export function newsFor(told: Map<string, Entry>, now: Entry[], today: string, never: Never): Entry[] {
  const keys = new Set(now.map(keyOf));
  const changed = now.filter((entry) => {
    const before = told.get(keyOf(entry));
    // Nobody has to hear that someone is out who was never in.
    return before ? sha256(before) !== sha256(entry) : entry.status !== "out";
  });
  // Once we have said something about somebody, we go on saying what is true, also if they are not here any more or never were.
  const others = [...told].flatMap(([key, entry]) => {
    if (keys.has(key)) return [];
    const stop = never(entry.npi);
    const stands = outside(stop, today, entry.status === "do_not_pay" ? "Off the list again, and not in the network." : `Does not work at ${entry.place.name} for this plan any more.`);
    const same = stands.status === entry.status && (stop === null || stands.since === entry.since);
    return same ? [] : [{ ...entry, ...stands }];
  });
  return [...changed, ...others];
}

/** Does claims have to hear it? Whether somebody takes new patients is only for the directory. */
export const concernsClaims = (before: Entry | undefined, now: Entry) => !before || !sameForClaims(before, now);
const forClaims = ({ npi, name, place, status, since }: Entry) => [npi, name, place.name, place.street, place.city, place.state, place.zip, status, since];
const sameForClaims = (a: Entry, b: Entry) => JSON.stringify(forClaims(a)) === JSON.stringify(forClaims(b));

/** Can members see a difference? It is what a directory has to date its records by. */
export const concernsMembers = (before: Entry | undefined, now: Entry) => sha256(forMembers(before)) !== sha256(forMembers(now));
const forMembers = (entry: Entry | undefined) => (entry?.listed ? [entry.name, entry.taxonomy, entry.place, entry.listing] : null);

// Comparing with what claims has ----------------------------------------------------

/** One line in the claims system, as it gives it back. */
export interface ClaimsRecord {
  npi: string;
  name: string;
  placeId: string;
  placeName: string;
  status: Status;
  since: string;
  /** The number of the last message it took over. 0 for a line that did not come from here. */
  version: number;
}

type Says = Pick<ClaimsRecord, "name" | "placeName" | "status" | "since">;
export interface Difference {
  key: string;
  name: string;
  placeName: string;
  claims: Says | null;
  /** What it should say. Null when it should have nothing on this provider at this place. */
  ours: Says | null;
}

/** Everything the claims system has wrong. A line for someone who is out is fine without a line for them there. */
export function differences(told: Map<string, Entry>, records: ClaimsRecord[], never: Never): Difference[] {
  const theirs = new Map(records.map((r) => [`${r.npi} ${r.placeId}`, r]));
  const wrong: Difference[] = [];
  for (const [key, { name, place, status, since }] of told) {
    const claims = theirs.get(key) ?? null;
    const ours: Says = { name, placeName: place.name, status, since };
    const same = claims ? (Object.keys(ours) as (keyof Says)[]).every((what) => claims[what] === ours[what]) : status === "out";
    if (!same) wrong.push({ key, name, placeName: place.name, claims, ours });
  }
  // If claims pays nothing to someone nobody here knows, somebody there had a reason. Ending that could only let money out.
  for (const [key, claims] of theirs) {
    const { npi, name, placeName, status } = claims;
    if (told.has(key) || status === "do_not_pay") continue;
    const stop = never(npi);
    if (stop || OPEN.includes(status)) wrong.push({ key, name, placeName, claims, ours: stop && { name, placeName, status: "do_not_pay", since: stop.since } });
  }
  return wrong;
}

/** The difference in words, for whoever has to correct it. */
export function sayDifference({ claims, ours }: Pick<Difference, "claims" | "ours">): string {
  if (!claims) return `Claims has nothing. It should have: ${inWords(ours!)}.`;
  if (!ours) return `Claims has: ${inWords(claims)}. Nobody by that number has a place in this network.`;
  if (claims.status !== ours.status || claims.since !== ours.since) return `Claims has: ${inWords(claims)}. It should have: ${inWords(ours)}.`;
  return `Claims has the name ${claims.name}, ${claims.placeName}. It should be ${ours.name}, ${ours.placeName}.`;
}

export const STATUS_NAMES: Record<Status, string> = { in_network: "In network", on_hold: "On hold", do_not_pay: "Do not pay", out: "Out of network" };

/** What claims does with a bill, in one sentence. */
export const inWords = ({ status, since }: Pick<Entry, "status" | "since">) =>
  ({
    in_network: `Pays for care from ${longDate(since)} on`,
    on_hold: `Holds bills for care from ${longDate(since)} on`,
    do_not_pay: `Pays nothing for care from ${longDate(since)} on`,
    out: `Out of network from ${longDate(since)} on`,
  })[status];
