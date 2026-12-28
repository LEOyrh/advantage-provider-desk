// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, longDate } from "./dates";
import { evaluate } from "./evaluate";
import type { ListEntry } from "./evaluate/checks";
import { namedAtWork, stillRuledOut } from "./evaluate/confirmed";
import type { Line, Moment } from "./evaluate/line";
import { sawSale } from "./evaluate/signed-form";
import { sha256 } from "./hash";
import { CLOCK, SOURCE_NAMES, isGroup, licensingBoard } from "./policy";
import { has, later, presenceAt, without, type Closed, type Host } from "./presence";
import { reachedOn, type Known, type RosterLine } from "./roster";
import { confirmedIn, lapseOf, openNames, type Confirmed } from "./stops";
import { taxonomyOf } from "./taxonomy";
import type { CaseFile, Membership, Subject } from "./types";

/**
 * Works out what the member directory and the claims system need to know from decisions, rosters and findings. Nobody
 * enters it manually, so it always matches the files. A stop that protects members takes effect immediately, but ending
 * a provider's place in the network needs a decision.
 */

export type Status = "in_network" | "on_hold" | "do_not_pay" | "out";

/** A location with its mailing address. The street is empty if nobody has entered it yet. */
export interface Place {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
}

/** Details that members search for. Null means that nobody has provided them yet. */
export interface Listing {
  accepting: boolean | null;
  languages: string[];
  sex: "Female" | "Male" | null;
  /** The last name, as confirmed by a person. Missing until then. */
  lastName?: string;
}

export interface Entry {
  npi: string;
  name: string;
  /** Null for an NPI that is in the claims system but unknown to the plan. */
  providerId: string | null;
  person: boolean;
  taxonomy: string[];
  place: Place;
  status: Status;
  /** The first day this status applies. */
  since: string;
  listed: boolean;
  listing: Listing;
  /** The reason, for staff. It isn't sent to the directory or the claims system. */
  why: string;
}

export const keyOf = ({ npi, place }: Pick<Entry, "npi" | "place">) => `${npi} ${place.id}`;

type Standing = Pick<Entry, "status" | "since" | "listed" | "why">;

export interface World {
  today: string;
  subjects: Map<string, Subject>;
  memberships: Membership[];
  moments: Moment[];
  /** What the plan knows about people, by NPI. */
  known: Map<string, Pick<Known, "places" | "licensedIn">>;
  /** Every roster entry, including ended ones. */
  roster: RosterLine[];
  places: Map<string, Place>;
  listings: Map<string, Listing>;
}

/**
 * Evaluates a file without checking the age of its evidence, because a stop that hasn't been lifted still applies after
 * the check expires.
 */
export const momentOf = (file: CaseFile, today: string): Moment => ({ file, state: evaluate(file, today, { ignoreAge: true }) });

/**
 * The lists that stop all payment to a provider. An excluded owner only puts bills on hold, see `standingAt`. For the
 * Preclusion List this is too early: the plan has to pay a contracted provider until 60 days after it notified their
 * members (42 CFR 422.222(a)(1)(ii)), and the app doesn't do that yet.
 */
const NO_PAY = ["exclusion", "preclusion", "opt_out", "facility_exclusion", "facility_preclusion"];
/** Checks of a provider against the federal exclusion list. It applies to every federal health program, and the other lists only to Medicare. */
export const OIG_LISTS = ["exclusion", "facility_exclusion"];
const FEDERAL = [...OIG_LISTS, "staff_exclusion"];

interface About {
  today: string;
  place: Place;
  subject: Subject;
  member: Membership;
  files: Moment[];
  /** Matches for this person that were confirmed on the files of the organizations where they work. */
  atWork: Confirmed[];
}

/**
 * The confirmed matches for a provider: the first one still in effect, the days on which the others ended, and all
 * periods on a list.
 */
function confirmedAbout(files: CaseFile[], atWork: Confirmed[]) {
  const approvals = files.flatMap((file) => (file.decision?.outcome === "approved" ? [{ file, day: file.decision.decidedOn }] : [])).sort((a, b) => a.day.localeCompare(b.day));
  const sold = (file: CaseFile, { requirementId, target }: Confirmed) => requirementId === "owner_exclusion" && target !== null && sawSale(file, target);
  /**
   * A match ends with an approval on a later day. For an owner, an approval on the same day is enough if a person had
   * reviewed proof of the sale.
   */
  const endOf = (found: Confirmed) => approvals.find(({ file, day }) => day > found.on || (day === found.on && sold(file, found)))?.day;
  const onFile = files.flatMap(confirmedIn);
  const lists = [...onFile.filter((one) => NO_PAY.includes(one.requirementId)), ...atWork];
  const owners = onFile.filter((one) => one.requirementId === "owner_exclusion");
  const [never = null] = lists.filter((one) => !endOf(one)).sort((a, b) => a.since.localeCompare(b.since));
  return {
    never,
    owner: owners.find((one) => !endOf(one)),
    ended: [...lists, ...owners].flatMap((one) => endOf(one) ?? []),
    /** The last day a match was confirmed. Names ruled out on or before that day don't count. */
    lastOn: lists.map((one) => one.on).reduce(later, ""),
    onLists: lists.map((one): Closed => ({ from: one.since, to: endOf(one) ?? null, heardOn: one.on })),
    exclusions: lists.filter((one) => FEDERAL.includes(one.requirementId)).map((one): Exclusion => ({ from: one.since, to: endOf(one) ?? null })).sort((a, b) => a.from.localeCompare(b.from)),
  };
}

const atWorkIn = (confirmed: Confirmed[], npi: string) => confirmed.filter((one) => one.requirementId === "staff_exclusion" && one.target === npi);

/**
 * Why bills under this NPI can't be paid, whether or not the provider is in the network. Null if there is no confirmed
 * match.
 */
export function neverPaid(npi: string, { subjects, files }: Pick<World, "subjects"> & { files: CaseFile[] }): Confirmed | null {
  const all = [...subjects.values()];
  const self = all.find((s) => s.npi === npi);
  const atWork = atWorkIn(files.flatMap(confirmedIn), npi);
  if (self) return confirmedAbout(files.filter((file) => file.record.subject.id === self.id), atWork).never;
  // A person without their own file is no longer excluded once a later check of the list shows it. The database stores
  // that in `Staff.excluded`.
  const works = all.flatMap((s) => (s.kind === "organization" ? s.staff.filter((one) => one.id === npi && one.excluded) : []));
  return works.length > 0 ? confirmedAbout([], atWork).never : null;
}

/** The birth date or NPI matches in addition to the name. A person still has to compare the Social Security number. */
const isLikely = (entry: ListEntry, subject: Subject) => entry.npi === subject.npi || (subject.kind === "practitioner" && entry.birthDate === subject.birthDate);

/**
 * The names on exclusion lists that nobody has compared with this provider yet, the oldest first. `lastOn` is the last
 * day on which a match was confirmed.
 */
function namesToCompare(files: Moment[], subject: Subject, lastOn: string) {
  // A name that was ruled out on an earlier file is also ruled out on this one.
  const ruledOut = new Set(files.flatMap(({ file }) => file.resolutions.filter((r) => r.outcome === "not_the_same_person" && stillRuledOut(r.resolvedOn, lastOn)).map((r) => r.sameAs)));
  const onFile = files
    .filter(({ file }) => !file.decision)
    .flatMap(({ state }) => state.lines)
    .filter((line) => NO_PAY.includes(line.requirement.id))
    .map((line) => ({ ...line, findings: line.findings.filter((f) => f.kind === "possible_match" && !f.resolution && !ruledOut.has(f.sameAs)) }))
    .filter((line) => line.findings.length > 0)
    .map((line) => ({ source: line.check!.source, names: openNames(line, subject.name), checkedOn: line.check!.checkedOn }))
    .map(({ source, names, checkedOn }) => ({ source, since: names[0]?.on ?? checkedOn, likely: names.some(({ what }) => isLikely(what, subject)) }));
  // Names found while checking a place where the person works also count, whether or not they have their own file.
  return [...onFile, ...namedAtWork(subject).map(({ on, what }) => ({ source: "oig_exclusions" as const, since: on, likely: isLikely(what, subject) }))].sort((a, b) => a.since.localeCompare(b.since));
}

/**
 * A provider's status at one location. It can differ between locations, because a license is only valid in one state.
 */
function standingAt({ today, place, subject, member, files, atWork }: About): Standing {
  const { never, owner, ended, lastOn } = confirmedAbout(files.map(({ file }) => file), atWork);

  // Payment stops on the provider's first day on the list, which can be long before the plan found out (42 CFR
  // 1001.1901(b)).
  if (never) return { status: "do_not_pay", since: never.since, listed: false, why: `There is a confirmed match on the ${SOURCE_NAMES[never.source]}.` };
  if (member.status === "ended") return { status: "out", since: member.endedOn!, listed: false, why: "The committee removed them from the network." };

  if (owner) {
    const who = files.flatMap(({ state }) => state.lines).find((line) => line.requirement.id === "owner_exclusion" && line.target === owner.target)?.targetName ?? "Someone who";
    return { status: "on_hold", since: later(member.since, owner.seenOn), listed: false, why: `${who} is an owner and is on the ${SOURCE_NAMES[owner.source]}.` };
  }

  // A lapsed license for another location counts here too if the same board issued it. If the file has a license check
  // for this location, use the board from that check, because a tribal clinic's doctor can be licensed in another
  // state.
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
  const names = namesToCompare(files, subject, lastOn);
  const [named] = names;
  if (named) {
    // A name alone doesn't prove a match, so the provider stays in the directory until the coordinator's time to
    // compare the number is over.
    const compareBy = addDays(named.since, CLOCK.compareName);
    const isFound = listed && today <= compareBy && !names.some((one) => one.likely);
    const next = isFound ? `Someone has to compare the Social Security number by ${longDate(compareBy)}. After that day, members cannot find them in the directory until it is done.`
      : listed ? "Members cannot find them in the directory until someone has compared the Social Security number."
      : "The Social Security number has not been compared yet.";
    return { status: "on_hold", since: later(member.since, named.since), listed: isFound, why: `Their name matches an entry on the ${SOURCE_NAMES[named.source]}. ${next}` };
  }

  // The days of a stop are never paid later. The provider is back from the day the board or a decision says so.
  const back = lapses.flatMap((one) => (one.since === null ? [one.back!] : one.decision?.outcome === "approved" ? [one.decision.decidedOn] : []));
  return { status: "in_network", since: [member.since, ...ended, ...back].reduce(later), listed, why: listed ? "In the network." : "In the network. The directory lists its doctors instead of the group." };
}

/** A time on the exclusion list. `to` is the day the plan approved the provider again, or null if it hasn't. */
export interface Exclusion {
  from: string;
  to: string | null;
}

/**
 * What the federal exclusion list says about someone: the times on it that a person confirmed, and whether a name still
 * has to be compared. Leaves out the lists that only apply to Medicare.
 */
export function exclusionOf(npi: string, { subjects, moments }: Pick<World, "subjects" | "moments">): { exclusions: Exclusion[]; isUnfinished: boolean } {
  const files = moments.map(({ file }) => file);
  const subject = [...subjects.values()].find((s) => s.npi === npi);
  if (!subject) {
    const stop = neverPaid(npi, { subjects, files });
    return { exclusions: stop ? [{ from: stop.since, to: null }] : [], isUnfinished: false };
  }
  const own = moments.filter(({ file }) => file.record.subject.id === subject.id);
  const { exclusions, lastOn } = confirmedAbout(own.map(({ file }) => file), atWorkIn(files.flatMap(confirmedIn), npi));
  const lastAnswer = ({ file }: Moment) => file.checks.filter((c) => OIG_LISTS.includes(c.requirementId) && c.answer !== null).map((c) => c.checkedOn).reduce(later, "");
  const newest = own.map(lastAnswer).reduce(later, "");
  // A provider can be declined for another reason before anyone has compared the name. The name then stays open until the
  // list is checked again.
  const open = own.map((one) => (one.file.decision?.outcome === "declined" && lastAnswer(one) === newest ? { ...one, file: { ...one.file, decision: null } } : one));
  return { exclusions, isUnfinished: namesToCompare(open, subject, lastOn).some(({ source }) => source === "oig_exclusions") };
}

/**
 * The periods in which people could work for the plan at this organization. The membership table only has the current
 * period, so earlier ones come from the decisions.
 */
function hostOf(subject: Subject, member: Membership | undefined, files: CaseFile[]): Host {
  if (!member) return { name: subject.name, open: [], closed: [] };
  const decided = (outcome: "approved" | "declined") => files.flatMap(({ record, decision }) => (decision?.outcome === outcome && (outcome === "approved" || record.reason !== "initial") ? [decision.decidedOn] : [])).sort();
  const approved = decided("approved");
  const ends = [...new Set([...decided("declined"), ...(member.endedOn ? [member.endedOn] : [])])];
  const out = ends.map((from): Closed => ({ from, to: approved.find((day) => day > from) ?? (member.status === "active" ? member.since : null), heardOn: from }));
  const closed = [...out, ...confirmedAbout(files, []).onLists];
  // An earlier period is known to exist, even if its start date isn't.
  const [first] = ends.filter((day) => day < member.since).sort();
  // Only the approval of a first application shows when the first period started.
  const began = files.find(({ record, decision }) => record.reason === "initial" && decision?.outcome === "approved" && first !== undefined && decision.decidedOn <= first);
  const from = first === undefined ? member.since : (began?.decision!.decidedOn ?? "");
  return { name: subject.name, open: closed.reduce(without, [{ from, to: null }]), closed };
}

/** Every provider who is or was in the network, at each location where they work. */
export function entriesOf(world: World): Entry[] {
  const { today, subjects, memberships, moments, known, roster, places, listings } = world;
  const memberOf = new Map(memberships.map((m) => [m.providerId, m]));
  const momentsOf = Map.groupBy(moments, ({ file }) => file.record.subject.id);
  const filesOf = (id: string) => (momentsOf.get(id) ?? []).map(({ file }) => file);
  const confirmed = moments.flatMap(({ file }) => confirmedIn(file));
  const hosts = new Map([...subjects.values()].filter((s) => s.kind === "organization").map((s) => [s.id, hostOf(s, memberOf.get(s.id), filesOf(s.id))]));
  const standing = (member: Membership, placeId: string) => {
    const subject = subjects.get(member.providerId)!;
    return standingAt({
      today, subject, member,
      place: places.get(placeId)!,
      files: momentsOf.get(subject.id) ?? [],
      atWork: subject.kind === "practitioner" ? atWorkIn(confirmed, subject.npi) : [],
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

  /** A person's status at one location, or null if this combination doesn't have to be reported. */
  const personAt = (member: Membership, subject: Subject, placeId: string): Standing | null => {
    const stands = standing(member, placeId);
    const own = subject.locations.some((l) => l.id === placeId);
    const reach = reachedOn(known.get(subject.npi)!, places.get(placeId)!);
    if (reach === null) return null;
    const lines = roster.filter((l) => l.npi === subject.npi && l.locationId === placeId);
    // The days on which the plan approved the provider together with all their locations. Files opened by monthly
    // monitoring don't count as full reviews.
    const reviews = filesOf(subject.id).flatMap(({ record, decision }) => (record.reason !== "monitoring" && decision?.outcome === "approved" ? [decision.decidedOn] : []));
    const presence = presenceAt({ today, own, reviews: [member.since, ...reviews], reach, lines, hosts });
    if (!presence) return null;
    if ("goneOn" in presence) return gone(stands, presence.goneOn, presence.why);

    const now = lines.filter((l) => l.endedOn === null && l.startedOn <= today && hosts.get(l.organizationId)!.open.some((days) => has(days, today)));
    // The organization decides whether members can book the person there. If the organization isn't in the directory,
    // neither is the person.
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

/** The provider is in the network, or may be again after a review. */
export const OPEN: Status[] = ["in_network", "on_hold"];

/**
 * The person left this location but may still work at others. If they are out of the network everywhere, use the
 * earlier date. A payment stop isn't changed.
 */
const gone = (stands: Standing, since: string, why: string): Standing =>
  OPEN.includes(stands.status) || (stands.status === "out" && since < stands.since) ? { status: "out", since, listed: false, why } : stands;

export type Never = (npi: string) => Confirmed | null;

/**
 * The status of a provider who has no place in the network. A confirmed match still has to be reported, because an
 * out-of-network visit could otherwise be paid.
 */
export const outside = (stop: Confirmed | null, today: string, why: string): Standing =>
  stop ? { status: "do_not_pay", since: stop.since, listed: false, why: `Not in the network, with a confirmed match on the ${SOURCE_NAMES[stop.source]}.` } : { status: "out", since: today, listed: false, why };

/**
 * The changes that the directory and the claims system haven't received yet. `told` holds the last entry sent for each
 * `keyOf`.
 */
export function changesFor(told: Map<string, Entry>, now: Entry[], today: string, never: Never): Entry[] {
  const keys = new Set(now.map(keyOf));
  const changed = now.filter((entry) => {
    const before = told.get(keyOf(entry));
    // A provider who was never reported and is out of the network doesn't need to be reported.
    return before ? sha256(before) !== sha256(entry) : entry.status !== "out";
  });
  // Keep sending updates about a provider the claims system already knows, even after they leave the network.
  const others = [...told].flatMap(([key, entry]) => {
    if (keys.has(key)) return [];
    const stop = never(entry.npi);
    const stands = outside(stop, today, entry.status === "do_not_pay" ? "No longer on the list, and not in the network." : `No longer works at ${entry.place.name} for this plan.`);
    const same = stands.status === entry.status && (stop === null || stands.since === entry.since);
    return same ? [] : [{ ...entry, ...stands }];
  });
  return [...changed, ...others];
}

/** True if the claims system needs this change. For example, accepting new patients only matters to the directory. */
export const concernsClaims = (before: Entry | undefined, now: Entry) => !before || !sameForClaims(before, now);
const forClaims = ({ npi, name, place, status, since }: Entry) => [npi, name, place.name, place.street, place.city, place.state, place.zip, status, since];
const sameForClaims = (a: Entry, b: Entry) => JSON.stringify(forClaims(a)) === JSON.stringify(forClaims(b));

/** True if members can see the change. A directory has to date its records by such changes. */
export const concernsMembers = (before: Entry | undefined, now: Entry) => sha256(forMembers(before)) !== sha256(forMembers(now));
const forMembers = (entry: Entry | undefined) => (entry?.listed ? [entry.name, entry.taxonomy, entry.place, entry.listing] : null);

export const STATUS_NAMES: Record<Status, string> = { in_network: "In network", on_hold: "On hold", do_not_pay: "Do not pay", out: "Out of network" };

export const inWords = ({ status, since }: Pick<Entry, "status" | "since">) =>
  ({
    in_network: `Pays for care starting ${longDate(since)}`,
    on_hold: `Holds bills for care starting ${longDate(since)}`,
    do_not_pay: `Does not pay for care starting ${longDate(since)}`,
    out: `Out of network starting ${longDate(since)}`,
  })[status];
