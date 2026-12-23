// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Membership } from "@/db/load";
import { longDate } from "./dates";
import type { Finding, Line } from "./evaluate";
import { sha256 } from "./hash";
import type { Moment } from "./notices";
import { MEDICAL_GROUP, MUST_BE_IN_EFFECT, SOURCE_NAMES } from "./policy";
import type { Colleague, RosterLine } from "./roster";
import { taxonomyOf } from "./taxonomy";
import type { Subject } from "./types";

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
  subjects: Map<string, Subject>;
  memberships: Membership[];
  /** Every file, with what it says today. */
  moments: Moment[];
  /** Whoever works at an organization today, by the organization. */
  colleagues: Map<string, Colleague[]>;
  roster: RosterLine[];
  places: Map<string, Place>;
  listings: Map<string, Listing>;
}

/** The lists that say nobody may pay this provider. An excluded owner is another matter, see below. */
const NO_PAY = ["exclusion", "preclusion", "opt_out", "facility_exclusion", "facility_preclusion"];
const later = (a: string, b: string) => (a > b ? a : b);

const matchesOn = (line: Line, wanted: (f: Finding) => boolean) => line.findings.filter((f) => f.kind === "possible_match" && wanted(f));

/** The first day on the list, which can be long before anybody here noticed. Payment ends on that day (42 CFR 1001.1901(b)). */
const onListSince = (line: Line) => line.check!.answer!.matches!.map((m) => m.since).filter((day) => day !== undefined).sort()[0] ?? line.check!.checkedOn;

/** Confirmed on a list, and not approved again since then. */
function confirmedOn(files: Moment[], lists: string[]): Line | null {
  const approvedAfter = (day: string) => files.some(({ file }) => file.decision?.outcome === "approved" && file.decision.decidedOn > day);
  const found = files.flatMap(({ state }) => state.lines).filter((line) => lists.includes(line.requirement.id) && matchesOn(line, (f) => f.resolution?.outcome === "same_person" && !approvedAfter(f.resolution.resolvedOn)).length > 0);
  return found.at(-1) ?? null;
}

/** Where a provider stands with the plan. At one place it can be different from another, because a license is for one state. */
function standingAt(placeId: string, subject: Subject, member: Membership, files: Moment[]): Standing {
  const never = confirmedOn(files, NO_PAY);
  if (never) return { status: "do_not_pay", since: onListSince(never), listed: false, why: `Confirmed on the ${SOURCE_NAMES[never.check!.source]}.` };
  if (member.status === "ended") return { status: "out", since: member.endedOn!, listed: false, why: "The committee ended their place in the network." };

  const owner = confirmedOn(files, ["owner_exclusion"]);
  if (owner) return { status: "on_hold", since: owner.check!.checkedOn, listed: false, why: `${owner.targetName} owns part of it and is on the ${SOURCE_NAMES[owner.check!.source]}.` };

  // An open file is the only place where something can be wrong that no decision has dealt with.
  const open = files.filter(({ file }) => !file.decision).flatMap(({ state }) => state.lines);
  const ended = open.find((line) => MUST_BE_IN_EFFECT.has(line.requirement.id) && (line.target === null || line.target === placeId) && line.findings.some((f) => f.kind === "not_in_effect"));
  if (ended) return { status: "on_hold", since: ended.check!.checkedOn, listed: false, why: `${ended.findings.find((f) => f.kind === "not_in_effect")!.title}, according to the ${SOURCE_NAMES[ended.check!.source]}.` };
  const name = open.find((line) => NO_PAY.includes(line.requirement.id) && matchesOn(line, (f) => !f.resolution).length > 0);
  // Members can still find them. A name alone has nothing to do with their care, and most such matches are someone else.
  const listed = !(subject.kind === "organization" && subject.facilityType === MEDICAL_GROUP);
  if (name) return { status: "on_hold", since: name.check!.checkedOn, listed, why: `Their name is on the ${SOURCE_NAMES[name.check!.source]}. Nobody has compared the number yet.` };
  return { status: "in_network", since: member.since, listed, why: listed ? "In the network." : "In the network. Members look for its doctors, not for the group." };
}

/** Everybody who has, or had, a place in the network, at each place they work. */
export function entriesOf(world: World): Entry[] {
  const { subjects, memberships, moments, colleagues, roster, places, listings } = world;
  const memberOf = new Map(memberships.map((m) => [m.providerId, m]));
  const standing = (member: Membership, placeId: string) =>
    standingAt(placeId, subjects.get(member.providerId)!, member, moments.filter(({ file }) => file.record.subject.id === member.providerId));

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
    const lines = roster.filter((l) => l.npi === subject.npi && l.locationId === placeId);
    const now = lines.filter((l) => l.endedOn === null);
    if (now.length === 0) {
      // Nobody but the organization ever said that they work there, or nobody at all.
      const left = lines.filter((l) => l.endedWhy === "left").at(-1);
      return !own ? null : left ? gone(stands, left.endedOn!, `${subjects.get(left.organizationId)!.name} says they left on ${longDate(left.endedOn!)}.`) : stands;
    }
    const open = now.filter((line) => {
      const organization = memberOf.get(line.organizationId);
      const works = colleagues.get(line.organizationId)?.find((c) => c.npi === subject.npi)?.lines.find((l) => l.id === line.id);
      return organization && OPEN.includes(standing(organization, placeId).status) && works?.not === null;
    });
    if (open.length > 0) {
      const since = own ? stands.since : [stands.since, ...open.map((l) => later(l.startedOn, memberOf.get(l.organizationId)!.since))].reduce(later);
      // The organization says itself whether members can make an appointment with them there.
      return { ...stands, listed: stands.listed && open.some((l) => l.listed), ...(stands.status === "in_network" && { since }) };
    }
    // An organization takes its people along when it goes.
    const closed = now.flatMap((l) => memberOf.get(l.organizationId) ?? []).map((m) => ({ name: subjects.get(m.providerId)!.name, ...standing(m, placeId) })).find((s) => !OPEN.includes(s.status));
    return closed ? gone(stands, closed.since, `${closed.name} has no place in the network any more.`) : null;
  };

  return memberships.flatMap((member) => {
    const subject = subjects.get(member.providerId)!;
    const own = subject.locations.map((l) => l.id);
    if (subject.kind === "organization") return own.map((placeId) => entry(member, placeId, standing(member, placeId)));
    const all = new Set([...own, ...roster.filter((l) => l.npi === subject.npi && l.endedOn === null).map((l) => l.locationId)]);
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

/** What the two systems have not been told yet. `told` is the last thing they were told, by `keyOf`. */
export function newsFor(told: Map<string, Entry>, now: Entry[], today: string): Entry[] {
  const keys = new Set(now.map(keyOf));
  const changed = now.filter((entry) => {
    const before = told.get(keyOf(entry));
    // Nobody has to hear that someone is out who was never in.
    return before ? sha256(before) !== sha256(entry) : entry.status !== "out";
  });
  const vanished = [...told].flatMap(([key, entry]) =>
    keys.has(key) || entry.status === "out" || entry.providerId === null ? [] : [{ ...entry, status: "out" as const, since: today, listed: false, why: `Does not work at ${entry.place.name} for this plan any more.` }],
  );
  return [...changed, ...vanished];
}

/** Does claims have to hear it? Whether somebody takes new patients is only for the directory. */
export const concernsClaims = (before: Entry | undefined, now: Entry) => !before || !sameForClaims(before, now);
const forClaims = ({ npi, name, place, status, since }: Entry) => [npi, name, place.name, place.street, place.city, place.state, place.zip, status, since];
const sameForClaims = (a: Entry, b: Entry) => JSON.stringify(forClaims(a)) === JSON.stringify(forClaims(b));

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

export interface Difference {
  key: string;
  name: string;
  placeName: string;
  claims: Pick<ClaimsRecord, "status" | "since"> | null;
  /** What it should say. Null when it should have nothing on this provider at this place. */
  ours: Pick<Entry, "status" | "since"> | null;
}

/** Everything the claims system has wrong. A line for someone who is out is fine without a line for them there. */
export function differences(told: Map<string, Entry>, records: ClaimsRecord[]): Difference[] {
  const theirs = new Map(records.map((r) => [`${r.npi} ${r.placeId}`, r]));
  const wrong: Difference[] = [];
  for (const [key, { name, place, status, since }] of told) {
    const claims = theirs.get(key) ?? null;
    if (claims ? claims.status !== status || claims.since !== since : status !== "out") wrong.push({ key, name, placeName: place.name, claims, ours: { status, since } });
  }
  for (const [key, claims] of theirs) if (!told.has(key) && claims.status !== "out") wrong.push({ key, name: claims.name, placeName: claims.placeName, claims, ours: null });
  return wrong;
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
