// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, longDate } from "./dates";
import { evaluate } from "./evaluate";
import type { ListEntry } from "./evaluate/checks";
import { namedAtWork, stillRuledOut } from "./evaluate/confirmed";
import type { Line } from "./evaluate/line";
import { sawSale } from "./evaluate/signed-form";
import { sha256 } from "./hash";
import type { Moment } from "./notices";
import { CLOCK, SOURCE_NAMES, isGroup, licensingBoard } from "./policy";
import { has, later, presenceAt, without, type Closed, type Host } from "./presence";
import { reachedOn, type Known, type RosterLine } from "./roster";
import { confirmedIn, lapseOf, openNames, type Confirmed } from "./stops";
import { taxonomyOf } from "./taxonomy";
import type { CaseFile, Membership, Subject } from "./types";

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
  /** The part of the name that is the last name. Not there until somebody has said it. */
  lastName?: string;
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
  /** What the plan knows about people, by their number. */
  known: Map<string, Pick<Known, "places" | "licensedIn">>;
  /** Every line there ever was. */
  roster: RosterLine[];
  places: Map<string, Place>;
  listings: Map<string, Listing>;
}

/** A file with what it says, whatever the age of its proof. A stop that nobody has lifted is still there when the proof is too old. */
export const momentOf = (file: CaseFile, today: string): Moment => ({ file, state: evaluate(file, today, { ageless: true }) });

/** The lists that say nobody may pay this provider. An excluded owner is another matter, see below. */
const NO_PAY = ["exclusion", "preclusion", "opt_out", "facility_exclusion", "facility_preclusion"];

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

/** What was confirmed about a provider and still counts, the days on which the rest of it ended, and all the days on a list. */
function confirmedAbout(files: CaseFile[], atWork: Confirmed[]) {
  const approvals = files.flatMap((file) => (file.decision?.outcome === "approved" ? [{ file, day: file.decision.decidedOn }] : [])).sort((a, b) => a.day.localeCompare(b.day));
  const sold = (file: CaseFile, { requirementId, target }: Confirmed) => requirementId === "owner_exclusion" && target !== null && sawSale(file, target);
  /** Only an approval from a later day ends it. For an owner one from the same day does too, if somebody had seen proof there that they sold. */
  const endOf = (found: Confirmed) => approvals.find(({ file, day }) => day > found.on || (day === found.on && sold(file, found)))?.day;
  const onFile = files.flatMap(confirmedIn);
  const lists = [...onFile.filter((one) => NO_PAY.includes(one.requirementId)), ...atWork];
  const owners = onFile.filter((one) => one.requirementId === "owner_exclusion");
  const [never = null] = lists.filter((one) => !endOf(one)).sort((a, b) => a.since.localeCompare(b.since));
  return {
    never,
    owner: owners.find((one) => !endOf(one)),
    ended: [...lists, ...owners].flatMap((one) => endOf(one) ?? []),
    /** The last day on which somebody confirmed it. What was compared until then does not count. */
    lastOn: lists.map((one) => one.on).reduce(later, ""),
    onLists: lists.map((one): Closed => ({ from: one.since, to: endOf(one) ?? null, heardOn: one.on })),
  };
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
  const works = all.flatMap((s) => (s.kind === "organization" ? s.staff.filter((one) => one.id === npi && one.excluded) : []));
  return works.length > 0 ? confirmedAbout([], atWork).never : null;
}

/** The name is the same, and so is the birth date or the NPI number. A person still has to compare the Social Security number. */
const isLikely = (entry: ListEntry, subject: Subject) => entry.npi === subject.npi || (subject.kind === "practitioner" && entry.birthDate === subject.birthDate);

/** Where a provider stands with the plan. At one place it can be different from another, because a license is for one state. */
function standingAt({ today, place, subject, member, files, atWork }: About): Standing {
  const { never, owner, ended, lastOn } = confirmedAbout(files.map(({ file }) => file), atWork);

  // Payment ends on the first day on the list, which can be long before anybody here noticed (42 CFR 1001.1901(b)).
  if (never) return { status: "do_not_pay", since: never.since, listed: false, why: `There is a confirmed match on the ${SOURCE_NAMES[never.source]}.` };
  if (member.status === "ended") return { status: "out", since: member.endedOn!, listed: false, why: "The committee removed them from the network." };

  if (owner) {
    const who = files.flatMap(({ state }) => state.lines).find((line) => line.requirement.id === "owner_exclusion" && line.target === owner.target)?.targetName ?? "Someone who";
    return { status: "on_hold", since: later(member.since, owner.seenOn), listed: false, why: `${who} is an owner and is on the ${SOURCE_NAMES[owner.source]}.` };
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
  if (lapse) return { status: "on_hold", since: later(member.since, lapse.since!), listed: false, why: `${lapse.says}, according to the ${SOURCE_NAMES[lapse.source]}.${lapse.back ? " It is active again, and the file still needs a decision." : ""}` };

  const listed = !isGroup(subject);
  // One that was ruled out on an earlier file is someone else on this one too, also before anybody has said so again.
  const ruledOut = new Set(files.flatMap(({ file }) => file.resolutions.filter((r) => r.outcome === "not_the_same_person" && stillRuledOut(r.resolvedOn, lastOn)).map((r) => r.sameAs)));
  const onFile = files
    .filter(({ file }) => !file.decision)
    .flatMap(({ state }) => state.lines)
    .filter((line) => NO_PAY.includes(line.requirement.id))
    .map((line) => ({ ...line, findings: line.findings.filter((f) => f.kind === "possible_match" && !f.resolution && !ruledOut.has(f.sameAs)) }))
    .filter((line) => line.findings.length > 0)
    .map((line) => ({ source: line.check!.source, names: openNames(line, subject.name), checkedOn: line.check!.checkedOn }))
    .map(({ source, names, checkedOn }) => ({ source, since: names[0]?.on ?? checkedOn, likely: names.some(({ what }) => isLikely(what, subject)) }));
  // What the list said about them for a place where they work counts as well, with or without a file of their own.
  const names = [...onFile, ...namedAtWork(subject).map(({ on, what }) => ({ source: "oig_exclusions" as const, since: on, likely: isLikely(what, subject) }))].sort((a, b) => a.since.localeCompare(b.since));
  const [named] = names;
  if (named) {
    // Most matches are someone else, so members can still find them until a coordinator has had time to compare the number.
    const compareBy = addDays(named.since, CLOCK.compareName);
    const isFound = listed && today <= compareBy && !names.some((one) => one.likely);
    const next = isFound ? `Someone has to compare the Social Security number by ${longDate(compareBy)}. After that day, members cannot find them in the directory until it is done.`
      : listed ? "Members cannot find them in the directory until someone has compared the Social Security number."
      : "The Social Security number has not been compared yet.";
    return { status: "on_hold", since: later(member.since, named.since), listed: isFound, why: `Their name matches an entry on the ${SOURCE_NAMES[named.source]}. ${next}` };
  }

  // Nobody pays for the days of a stop once it is over. They are back from the day the board or a decision says so.
  const back = lapses.flatMap((one) => (one.since === null ? [one.back!] : one.decision?.outcome === "approved" ? [one.decision.decidedOn] : []));
  return { status: "in_network", since: [member.since, ...ended, ...back].reduce(later), listed, why: listed ? "In the network." : "In the network. The directory lists its doctors instead of the group." };
}

/** The days on which people could work for the plan at this organization. The table only has its last place in the network. The decisions have the ones before. */
function hostOf(subject: Subject, member: Membership | undefined, files: CaseFile[]): Host {
  if (!member) return { name: subject.name, open: [], closed: [] };
  const decided = (outcome: "approved" | "declined") => files.flatMap(({ record, decision }) => (decision?.outcome === outcome && (outcome === "approved" || record.reason !== "initial") ? [decision.decidedOn] : [])).sort();
  const approved = decided("approved");
  const ends = [...new Set([...decided("declined"), ...(member.endedOn ? [member.endedOn] : [])])];
  const out = ends.map((from): Closed => ({ from, to: approved.find((day) => day > from) ?? (member.status === "active" ? member.since : null), heardOn: from }));
  const closed = [...out, ...confirmedAbout(files, []).onLists];
  // If it was in the network before, nobody has to know exactly since when.
  const [first] = ends.filter((day) => day < member.since).sort();
  // Only a first application says that there was nothing before. A later review does not.
  const began = files.find(({ record, decision }) => record.reason === "initial" && decision?.outcome === "approved" && first !== undefined && decision.decidedOn <= first);
  const from = first === undefined ? member.since : (began?.decision!.decidedOn ?? "");
  return { name: subject.name, open: closed.reduce(without, [{ from, to: null }]), closed };
}

/** Everybody who has, or had, a place in the network, at each place they work. */
export function entriesOf(world: World): Entry[] {
  const { today, subjects, memberships, moments, known, roster, places, listings } = world;
  const memberOf = new Map(memberships.map((m) => [m.providerId, m]));
  const filesOf = (id: string) => moments.map(({ file }) => file).filter((file) => file.record.subject.id === id);
  const hosts = new Map([...subjects.values()].filter((s) => s.kind === "organization").map((s) => [s.id, hostOf(s, memberOf.get(s.id), filesOf(s.id))]));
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
    const reach = reachedOn(known.get(subject.npi)!, places.get(placeId)!);
    if (reach === null) return null;
    const lines = roster.filter((l) => l.npi === subject.npi && l.locationId === placeId);
    // The days on which somebody here looked at all of it, with the places where they work. A finding of the monthly check is no such look.
    const reviews = filesOf(subject.id).flatMap(({ record, decision }) => (record.reason !== "monitoring" && decision?.outcome === "approved" ? [decision.decidedOn] : []));
    const presence = presenceAt({ today, own, reviews: [member.since, ...reviews], reach, lines, hosts });
    if (!presence) return null;
    if ("goneOn" in presence) return gone(stands, presence.goneOn, presence.why);

    const now = lines.filter((l) => l.endedOn === null && l.startedOn <= today && hosts.get(l.organizationId)!.open.some((days) => has(days, today)));
    // The organization says itself whether members can make an appointment with them there. In a building that members cannot find, they cannot.
    const isFound = ({ organizationId, listed }: RosterLine) => listed && (isGroup(subjects.get(organizationId)!) || standing(memberOf.get(organizationId)!, placeId).listed);
    const listed = stands.listed && (now.length === 0 || now.some(isFound));
    return { ...stands, listed, ...(OPEN.includes(stands.status) && { since: later(stands.since, presence.since) }) };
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

/** They have stopped at this place, and may go on at others. If they are out everywhere, it counts from the first of the two days. What is worse than that stays as it is. */
const gone = (stands: Standing, since: string, why: string): Standing =>
  OPEN.includes(stands.status) || (stands.status === "out" && since < stands.since) ? { status: "out", since, listed: false, why } : stands;

/** Finds out whether somebody may be paid at all, see `neverPaid`. */
type Never = (npi: string) => Confirmed | null;

/** Where somebody stands who has no place here. Out could still be paid as a visit outside the network, so a list goes on counting. */
export const outside = (stop: Confirmed | null, today: string, why: string): Standing =>
  stop ? { status: "do_not_pay", since: stop.since, listed: false, why: `Not in the network, with a confirmed match on the ${SOURCE_NAMES[stop.source]}.` } : { status: "out", since: today, listed: false, why };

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
    const stands = outside(stop, today, entry.status === "do_not_pay" ? "No longer on the list, and not in the network." : `No longer works at ${entry.place.name} for this plan.`);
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
  if (!claims) return `The claims system has no record. Should be: ${inWords(ours!)}.`;
  if (!ours) return `This provider is not in the network at this location, but the claims system lists them as “${STATUS_NAMES[claims.status]}” with a start date of ${longDate(claims.since)}.`;
  if (claims.status !== ours.status || claims.since !== ours.since) return `Claims system: ${inWords(claims)}. Should be: ${inWords(ours)}.`;
  return `The claims system has the name ${claims.name}, ${claims.placeName}. It should be ${ours.name}, ${ours.placeName}.`;
}

export const STATUS_NAMES: Record<Status, string> = { in_network: "In network", on_hold: "On hold", do_not_pay: "Do not pay", out: "Out of network" };

/** What claims does with a bill, in one sentence. */
export const inWords = ({ status, since }: Pick<Entry, "status" | "since">) =>
  ({
    in_network: `Pays for care starting ${longDate(since)}`,
    on_hold: `Holds bills for care starting ${longDate(since)}`,
    do_not_pay: `Does not pay for care starting ${longDate(since)}`,
    out: `Out of network starting ${longDate(since)}`,
  })[status];
