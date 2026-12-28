// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, longDate } from "./dates";
import { OIG_LISTS, exclusionOf, type Entry, type Exclusion, type Status } from "./feed";
import type { Moment } from "./evaluate/line";
import { REQUIREMENTS } from "./policy";
import type { RosterLine } from "./roster";
import type { Subject } from "./types";

/**
 * What a tribal Purchased/Referred Care (PRC) program needs to know about a provider. A PRC program buys care from
 * outside providers with federal money and pays after the health plan. An exclusion from federal programs therefore
 * stops its payment too (42 CFR 1001.1901(b)), and so does a suspended state license (25 U.S.C. 1647a(b)(2)). The
 * other reasons for a stop only concern the health plan.
 */

/** What the exclusion list says. "unfinished" doesn't say why, because most matching names are someone else's. */
export type ListResult = "excluded" | "unfinished" | "not_listed" | "too_old";

export interface PrcRecord {
  npi: string;
  name: string;
  place: Pick<Entry["place"], "id" | "name" | "city" | "state">;
  /** How the health plan pays this provider at this location, and since when. */
  plan: Status;
  planSince: string;
  list: ListResult;
  /** The earliest one first. */
  exclusions: Exclusion[];
  /** Someone still has to compare a name. This can also be true for a provider who is on the list with another entry. */
  isUnfinished: boolean;
  /** The day of the last result from the exclusion list. */
  checkedOn: string | null;
}

/** A monthly run. `hits` is empty if every source responded and found nothing. */
interface Run {
  ranOn: string;
  results: { providerId: string; asked: number; hits: string[] }[];
}

interface World {
  today: string;
  subjects: Map<string, Subject>;
  moments: Moment[];
  /** Every roster entry, including ended ones. */
  roster: Pick<RosterLine, "organizationId" | "npi" | "name" | "locationId">[];
  runs: Run[];
}

/** A provider of the plan, or someone who only works for one and has no file. They have a null `id`. */
interface Who {
  id: string | null;
  npi: string;
  name: string;
}

export const LIST_DAYS = REQUIREMENTS.find((r) => r.id === "exclusion")!.maxAgeDays!;

/**
 * A monthly run stores a result on a file only if a person has to look at it. A run without hits therefore counts as a
 * check, and for a run with hits only the results on the file count.
 */
function lastCheck({ id, npi }: Who, { moments, runs }: World): string | null {
  const onFile = moments.flatMap(({ file }) =>
    file.checks
      .filter((c) => (file.record.subject.id === id ? OIG_LISTS.includes(c.requirementId) : c.requirementId === "staff_exclusion" && c.target === npi))
      .filter((c) => c.answer !== null && !c.copyOf)
      .map((c) => c.checkedOn),
  );
  const monthly = runs.filter((run) => run.results.some((r) => r.providerId === id && r.asked > 0 && r.hits.length === 0)).map((run) => run.ranOn);
  return [...onFile, ...monthly].sort().at(-1) ?? null;
}

function recordOf(who: Who, place: PrcRecord["place"], stands: Pick<PrcRecord, "plan" | "planSince"> | null, world: World): PrcRecord | null {
  const { exclusions, isUnfinished } = exclusionOf(who.npi, world);
  const running = exclusions.find(({ to }) => to === null);
  // Someone without a place in the network only matters here if federal money can't pay them.
  const plan = stands ?? (running ? { plan: "do_not_pay" as const, planSince: running.from } : null);
  if (!plan) return null;
  const checkedOn = lastCheck(who, world);
  const isOld = checkedOn === null || addDays(checkedOn, LIST_DAYS) < world.today;
  const list: ListResult = running ? "excluded" : isUnfinished ? "unfinished" : isOld ? "too_old" : "not_listed";
  return { npi: who.npi, name: who.name, place: { id: place.id, name: place.name, city: place.city, state: place.state }, ...plan, list, exclusions, isUnfinished, checkedOn };
}

/**
 * One record for each provider and location in the network, now or earlier. People with a confirmed exclusion who were
 * never in the network also get one, with the locations on their own file and on the rosters that name them.
 */
export function prcRecords(entries: Entry[], world: World): PrcRecord[] {
  const known = entries.flatMap(({ npi, name, providerId, place, status, since }) =>
    providerId !== null && world.subjects.has(providerId) ? (recordOf({ id: providerId, npi, name }, place, { plan: status, planSince: since }, world) ?? []) : [],
  );
  const all = [...world.subjects.values()];
  const applicants = all.flatMap((s) => s.locations.map((place) => ({ who: { id: s.id, npi: s.npi, name: s.name }, place })));
  const staff = world.roster.flatMap(({ organizationId, npi, name, locationId }) => {
    const places = world.subjects.get(organizationId)?.locations ?? [];
    const place = places.find(({ id }) => id === locationId) ?? places[0];
    const self = all.find((s) => s.npi === npi);
    return place ? [{ who: { id: self?.id ?? null, npi, name: self?.name ?? name }, place }] : [];
  });
  const members = new Set(known.map(({ npi }) => npi));
  const others = new Map([...applicants, ...staff].filter(({ who }) => !members.has(who.npi)).map((one) => [`${one.who.npi} ${one.place.id}`, one]));
  return [...known, ...[...others.values()].flatMap(({ who, place }) => recordOf(who, place, null, world) ?? [])];
}

export type Step = "do_not_pay" | "wait" | "check_first" | "go_on";
export const STEP_NAMES: Record<Step, string> = { do_not_pay: "Do not pay", wait: "Wait", check_first: "Check first", go_on: "Continue" };

export interface Advice {
  step: Step;
  says: string;
}

const NEXT = "Next, check the referral, the health plan’s explanation of benefits (EOB) and the rate.";
/** For days when the provider was not in the network. The plan doesn't check licenses then, and it keeps the reason for a stop to itself. */
const LICENSE = "The provider file does not say whether the state license was in effect on the day of the care, so look the license up before paying.";

/**
 * What a PRC program should do about a claim, given the day of the care. Exclusions come first, because they apply to
 * the program itself. A person at the program still decides.
 */
export function adviseOn(record: PrcRecord | null, careOn: string): Advice {
  if (!record) return { step: "check_first", says: "The health plan’s provider file does not include this provider, so it does not show whether they are on the exclusion list. Look the provider up on that list before paying." };
  const { list, exclusions, isUnfinished, checkedOn, plan, planSince } = record;
  const wasIn = plan === "in_network" && planSince <= careOn;
  const license = wasIn ? "" : ` ${LICENSE}`;
  const running = exclusions.find(({ to }) => to === null);
  if (running && running.from <= careOn) {
    return { step: "do_not_pay", says: `The provider has been on the exclusion list since ${longDate(running.from)}. Federal money cannot be used for care from that day on, except for some emergencies. This also applies to the part of the bill that the health plan did not pay.` };
  }
  const ended = exclusions.find(({ from, to }) => to !== null && from <= careOn && careOn < to);
  if (ended) return { step: "check_first", says: `The provider was on the exclusion list from ${longDate(ended.from)}, and the health plan approved them again on ${longDate(ended.to!)}. Ask the Office of Inspector General for the day they were reinstated.` };
  if (isUnfinished && plan === "out") return { step: "check_first", says: "The health plan has not finished checking this provider against the exclusion list, and the provider is no longer in its network at this location. Look the provider up on that list before paying." + license };
  if (isUnfinished) return { step: "wait", says: "The health plan has not finished checking this provider against the exclusion list. Wait for the result before paying." };
  if (plan === "on_hold" && planSince <= careOn) return { step: "wait", says: "The health plan is holding this provider’s bills, so its explanation of benefits (EOB) will come later. The program pays after the plan and needs the EOB first." };
  if (list === "too_old") return { step: "check_first", says: `The health plan has no clear result from the exclusion list for the last ${LIST_DAYS} days. Look the provider up on that list before paying.${license}` };
  if (plan === "do_not_pay" && planSince <= careOn) return { step: "check_first", says: "The health plan cannot pay this provider because of a rule that only applies to Medicare. The program has to decide whether it can pay." + license };
  if (running) return { step: "check_first", says: `The provider has been on the exclusion list since ${longDate(running.from)}. The care was before that day, so the exclusion does not apply to it. ${LICENSE}` };
  const checked = `The provider was not on the exclusion list at the last check on ${longDate(checkedOn!)}.`;
  if (wasIn) return { step: "go_on", says: `${checked} ${NEXT}` };
  const day = longDate(planSince);
  const why = plan === "out" ? `The provider left the health plan’s network at this location on ${day}.` : plan === "in_network" ? `The health plan only pays this provider for care from ${day} on.` : `The health plan has stopped payment for care from ${day} on. The care was before that day.`;
  return { step: "check_first", says: `${checked} ${why}${license}` };
}

/** The codes in the provider file. Another system reads them, so they stay the same when the words on the page change. */
const PLAN_CODES: Record<Status, string> = { in_network: "in_network", on_hold: "on_hold", do_not_pay: "do_not_pay", out: "out_of_network" };
const LIST_CODES: Record<ListResult, string> = { excluded: "excluded", unfinished: "check_not_finished", not_listed: "not_on_list", too_old: "no_recent_result" };

export const PRC_COLUMNS = ["npi", "provider", "location", "city", "state", "plan_status", "plan_status_since", "exclusion_list", "excluded_from", "approved_again_on", "exclusion_list_checked_on", "file_date"];

/** The rows of the provider file. It has no reasons and nothing from the Data Bank. */
export const prcRows = (records: PrcRecord[], today: string): string[][] =>
  records.map(({ npi, name, place, plan, planSince, list, exclusions, checkedOn }) => {
    // Someone can have been on the list more than once. The program needs the time that is still running, or the last one.
    const last = exclusions.find(({ to }) => to === null) ?? exclusions.at(-1);
    return [npi, name, place.name, place.city, place.state, PLAN_CODES[plan], planSince, LIST_CODES[list], last?.from ?? "", last?.to ?? "", checkedOn ?? "", today];
  });
