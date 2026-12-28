// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, longDate } from "./dates";
import { exclusionOf, type Entry, type Status } from "./feed";
import type { Moment } from "./evaluate/line";
import { REQUIREMENTS } from "./policy";
import type { CaseFile, Subject } from "./types";

/**
 * What a tribal Purchased/Referred Care (PRC) program needs to know about a provider. A PRC program buys care from
 * outside providers with federal money and pays after the health plan. An exclusion from federal programs therefore
 * stops its payment too (42 CFR 1001.1901(b)). The other reasons for a stop only concern the health plan.
 */

/** What the exclusion list says. "unfinished" doesn't say why, because most matching names are someone else's. */
export type ListResult = "excluded" | "unfinished" | "not_listed" | "too_old";

/** A time on the exclusion list. `to` is the day the plan approved the provider again, or null if it hasn't. */
export interface Exclusion {
  from: string;
  to: string | null;
}

export interface PrcRecord {
  npi: string;
  name: string;
  place: Pick<Entry["place"], "id" | "name" | "city" | "state">;
  /** How the health plan pays this provider at this location, and since when. */
  plan: Status;
  planSince: string;
  list: ListResult;
  exclusions: Exclusion[];
  /** The last day on which the exclusion list responded about this provider. */
  checkedOn: string | null;
}

/** A monthly run. `hits` is empty if every source responded and found nothing. */
interface Run {
  ranOn: string;
  results: { providerId: string; asked: number; hits: string[] }[];
}

const LISTS = ["exclusion", "facility_exclusion"];
export const LIST_DAYS = REQUIREMENTS.find((r) => r.id === "exclusion")!.maxAgeDays!;

/**
 * A monthly run stores a result on a file only if a person has to look at it. A run without hits therefore counts as a
 * check, and for a run with hits only the results on the file count.
 */
function lastCheck(subject: Subject, files: CaseFile[], runs: Run[]): string | null {
  const onFile = files.filter((file) => file.record.subject.id === subject.id).flatMap((file) => file.checks.filter((c) => LISTS.includes(c.requirementId) && c.answer !== null && !c.copyOf).map((c) => c.checkedOn));
  const monthly = runs.filter((run) => run.results.some((r) => r.providerId === subject.id && r.asked > 0 && r.hits.length === 0)).map((run) => run.ranOn);
  return [...onFile, ...monthly].sort().at(-1) ?? null;
}

interface World {
  today: string;
  subjects: Map<string, Subject>;
  moments: Moment[];
  runs: Run[];
}

/** One record for each provider and location that the claims system also has. */
export function prcRecords(entries: Entry[], { today, subjects, moments, runs }: World): PrcRecord[] {
  const files = moments.map(({ file }) => file);
  return entries.flatMap(({ npi, name, providerId, place, status, since }) => {
    const subject = providerId === null ? undefined : subjects.get(providerId);
    if (!subject) return [];
    const { exclusions, unfinished } = exclusionOf(subject, moments);
    const checkedOn = lastCheck(subject, files, runs);
    const isOld = checkedOn === null || addDays(checkedOn, LIST_DAYS) < today;
    const list: ListResult = exclusions.some(({ to }) => to === null) ? "excluded" : unfinished ? "unfinished" : isOld ? "too_old" : "not_listed";
    return [{ npi, name, place: { id: place.id, name: place.name, city: place.city, state: place.state }, plan: status, planSince: since, list, exclusions, checkedOn }];
  });
}

export type Step = "do_not_pay" | "wait" | "check_first" | "go_on";
export const STEP_NAMES: Record<Step, string> = { do_not_pay: "Do not pay", wait: "Wait", check_first: "Check first", go_on: "Continue" };

export interface Advice {
  step: Step;
  says: string;
}

/**
 * What a PRC program should do about a claim, given the day of the care. Exclusions come first, because they apply to
 * the program itself. A person at the program still decides.
 */
export function adviseOn(record: PrcRecord | null, careOn: string): Advice {
  if (!record) return { step: "check_first", says: "The health plan has no record of this provider, so it has not checked them. Look them up on the exclusion list before paying." };
  const { list, exclusions, checkedOn, plan, planSince } = record;
  const during = exclusions.find(({ from, to }) => from <= careOn && (to === null || careOn < to));
  if (during?.to === null) {
    return { step: "do_not_pay", says: `The provider has been on the exclusion list since ${longDate(during.from)}. Federal money cannot pay for care from that day on, except for some emergencies. If the health plan paid nothing, the program cannot pay the rest either.` };
  }
  if (during) return { step: "check_first", says: `The provider was on the exclusion list from ${longDate(during.from)}, and the health plan approved them again on ${longDate(during.to!)}. Ask the Office of Inspector General for the day they were reinstated.` };
  if (list === "unfinished") return { step: "wait", says: "The health plan has not finished checking this provider against the exclusion list. Wait for the result before paying." };
  if (list === "too_old") return { step: "check_first", says: `The health plan has no result from the exclusion list for the last ${LIST_DAYS} days. Look the provider up before paying.` };
  if (plan === "do_not_pay") return { step: "check_first", says: "The health plan cannot pay this provider because of a Medicare rule. The provider is not on the exclusion list, so the program has to decide whether it can pay." };
  if (plan === "on_hold" && planSince <= careOn) return { step: "wait", says: "The health plan is holding this provider’s bills, so its explanation of benefits (EOB) will come later. The program pays after the plan and needs the EOB first." };
  const checked = `The provider was not on the exclusion list on ${longDate(checkedOn!)}.`;
  const unpaid = plan === "in_network" && careOn < planSince ? `it pays this provider for care from ${longDate(planSince)} on` : plan === "out" && planSince <= careOn ? `the provider left its network on ${longDate(planSince)}` : null;
  if (unpaid) return { step: "go_on", says: `${checked} The health plan may have paid nothing, because ${unpaid}. Look at its explanation of benefits (EOB) first.` };
  return { step: "go_on", says: `${checked} Continue with the referral, the health plan’s explanation of benefits (EOB) and the rate.` };
}

/** The codes in the provider file. Another system reads them, so they stay the same when the words on the page change. */
const PLAN_CODES: Record<Status, string> = { in_network: "in_network", on_hold: "on_hold", do_not_pay: "do_not_pay", out: "out_of_network" };
const LIST_CODES: Record<ListResult, string> = { excluded: "excluded", unfinished: "check_not_finished", not_listed: "not_on_list", too_old: "no_current_check" };

export const PRC_COLUMNS = ["npi", "provider", "location", "city", "state", "plan_status", "plan_status_since", "exclusion_list", "excluded_from", "approved_again_on", "exclusion_list_checked_on", "file_date"];

/** The rows of the provider file. It has no reasons and nothing from the Data Bank. */
export const prcRows = (records: PrcRecord[], today: string): string[][] =>
  records.map(({ npi, name, place, plan, planSince, list, exclusions, checkedOn }) => {
    // Someone can have been on the list more than once. The program needs the time that is still running, or the last one.
    const times = [...exclusions].sort((a, b) => a.from.localeCompare(b.from));
    const last = times.find(({ to }) => to === null) ?? times.at(-1);
    return [npi, name, place.name, place.city, place.state, PLAN_CODES[plan], planSince, LIST_CODES[list], last?.from ?? "", last?.to ?? "", checkedOn ?? "", today];
  });
