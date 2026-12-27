// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate } from "./dates";
import type { Entry } from "./feed";
import { plain } from "./names";

/**
 * Builds the directory file that Medicare's own site imports from a plan. The format is the one for plan year 2027,
 * from the CMS guide of September 4, 2026. Problems use CMS's codes, so they match the letters that CMS sends.
 */

/** Fictional. A real ID has the contract, plan and segment numbers from CMS. */
export const PLAN_ID = "H9999-001-000";
const PLAN_YEAR = "2027";
const NETWORK = "Advantage Provider Desk sample network";

export interface DirectoryRecord {
  npi: string;
  type: "Individual" | "Facility";
  name?: { prefix?: string; first: string; middle?: string; last: string; suffix?: string };
  facilityName?: string;
  facilityType?: string[];
  sex?: string;
  languages?: string[];
  lastUpdatedOn: string;
  plans: {
    maPlanId: string;
    accepting?: "accepting" | "not accepting";
    specialty?: string[];
    addresses: { address: string; city: string; state: string; zip: string; phone: string }[];
    networks: string[];
    year: string[];
  }[];
}

export interface Published {
  entry: Entry;
  on: string;
}

/** The only prefixes and suffixes CMS accepts, in its spelling. */
const PREFIXES = ["Mr.", "Mrs.", "Miss", "Ms.", "Dr."];
const SUFFIXES = ["Jr.", "Sr.", "II", "III", "IV"];
const among = (list: string[], word: string) => list.find((one) => plain(one) === plain(word));

/** Splits a name. The application requires the first name first and allows only suffixes such as Jr. after a comma. */
function wordsOf(name: string) {
  const [main, ...rest] = name.split(",").map((part) => part.split(/\s+/).filter(Boolean));
  const words = [...main, ...rest.flat().filter((word) => among(SUFFIXES, word))];
  const prefix = words.length > 2 ? among(PREFIXES, words[0]) : undefined;
  if (prefix) words.shift();
  const at = words.findIndex((word, i) => i > 1 && among(SUFFIXES, word));
  const suffix = at > 0 ? among(SUFFIXES, words[at]) : undefined;
  if (suffix) words.length = at;
  return { prefix, words, suffix };
}

/**
 * An initial can't start a last name, unless it is the final word. That can be the whole last name, or a number as in
 * "John Smith V".
 */
const INITIAL = /^\p{L}\.?$/u;

/**
 * Every possible last name in this name, shortest first. If there is more than one, a person has to choose, because a
 * rule that works for "Maria de la Cruz" fails for "Maria del Carmen Reyes".
 */
export const lastNames = (name: string): string[] => {
  const { words } = wordsOf(name);
  return words.flatMap((word, i) => (i === 0 || (INITIAL.test(word) && i < words.length - 1) ? [] : [words.slice(i).join(" ")])).reverse();
};

/**
 * True if a person still has to say where the last name starts. An earlier answer counts as long as the name still ends
 * with it.
 */
export const asksLastName = ({ person, name, listing }: Pick<Entry, "person" | "name" | "listing">): boolean => {
  const all = lastNames(name);
  return person && all.length > 1 && !all.includes(listing.lastName ?? "");
};

/** Uses the last word as the last name until a person has confirmed it. */
function nameParts(name: string, said = ""): NonNullable<DirectoryRecord["name"]> {
  const { prefix, words, suffix } = wordsOf(name);
  const last = lastNames(name).includes(said) ? said : (words.at(-1) ?? "");
  const middle = words.slice(1, -last.split(" ").length).join(" ");
  return { ...(prefix && { prefix }), first: words[0] ?? "", ...(middle && { middle }), last, ...(suffix && { suffix }) };
}

/** One record for each provider, with every location where members can find them. */
export function directoryOf(published: Published[]): DirectoryRecord[] {
  const byProvider = Map.groupBy(published.filter(({ entry }) => entry.listed), ({ entry }) => entry.npi);
  return [...byProvider.values()].map((mine) => {
    const { entry } = mine.at(-1)!;
    const { listing, taxonomy } = entry;
    return {
      npi: entry.npi,
      ...(entry.person ? { type: "Individual" as const, name: nameParts(entry.name, listing.lastName) } : { type: "Facility" as const, facilityName: entry.name, facilityType: taxonomy }),
      ...(entry.person && listing.sex && { sex: listing.sex }),
      ...(listing.languages.length > 0 && { languages: listing.languages.map((l) => l.toLowerCase()) }),
      lastUpdatedOn: mine.map(({ on }) => on).sort().at(-1)!,
      plans: [
        {
          maPlanId: PLAN_ID,
          ...(listing.accepting !== null && { accepting: listing.accepting ? ("accepting" as const) : ("not accepting" as const) }),
          ...(taxonomy.length > 0 && { specialty: taxonomy }),
          addresses: mine.map(({ entry: { place } }) => ({ address: place.street, city: place.city, state: place.state, zip: place.zip, phone: place.phone })),
          networks: [NETWORK],
          year: [PLAN_YEAR],
        },
      ],
    };
  });
}

export interface Problem {
  code: string;
  /**
   * "hidden" means that Medicare's site leaves the provider out. "remark" also needs a correction, but the provider is
   * still shown.
   */
  weight: "hidden" | "remark";
  npi: string;
  says: string;
}

/** The CMS checks that a plan can run itself before sending the file. */
export function problemsIn(records: DirectoryRecord[], today: string): Problem[] {
  return records.flatMap((record) => {
    const { npi } = record;
    const hidden = (code: string, says: string): Problem => ({ code, weight: "hidden", npi, says });
    const remark = (code: string, says: string): Problem => ({ code, weight: "remark", npi, says });
    const found: (Problem | false)[] = [
      !/^\d{10}$/.test(npi) && hidden("P1001", "The NPI number is missing."),
      record.plans.length === 0 && hidden("P1016", "The plan name is missing."),
      record.type === "Individual" && !record.name?.first && remark("P1006", "The first name is missing."),
      record.type === "Individual" && !record.name?.last && remark("P1007", "The last name is missing."),
      record.type === "Facility" && !record.facilityName && remark("P1008", "The facility name is missing."),
      record.type === "Individual" && !record.sex && remark("P1010", "The provider's sex is missing."),
      record.type === "Individual" && !record.languages?.length && remark("P1011", "The language is missing."),
      !isDate(record.lastUpdatedOn) && remark("P1013", "The date of the last change is not valid."),
      isDate(record.lastUpdatedOn) && record.lastUpdatedOn > today && remark("P1014", "The last change is in the future."),
      ...record.plans.flatMap((plan) => [
        plan.addresses.length === 0 && hidden("A2001", "The address is missing."),
        !plan.specialty?.length && remark("P1009", "The specialty is missing."),
        plan.accepting === undefined && remark("P1012", "There is no record of whether they accept new patients."),
        ...plan.addresses.flatMap(({ address, city, state, zip, phone }) => [
          !city && remark("A2002", "A city is missing."),
          !/^[A-Z]{2}$/.test(state) && remark(state ? "A2004" : "A2003", `The state in ${city} is ${state ? "not two letters" : "missing"}.`),
          !/^\d{5}$/.test(zip) && remark(zip ? "A2006" : "A2005", `The ZIP code in ${city} is ${zip ? "not one" : "missing"}.`),
          !address && remark("A2007", `The street in ${city} is missing.`),
          !/^\d{10}$/.test(phone) && remark(phone ? "A2010" : "A2009", `The phone number in ${city} is ${phone ? "not one" : "missing"}.`),
        ]),
      ]),
    ];
    return found.filter((one) => one !== false);
  });
}

/** A plan has to publish a change within 30 days (42 CFR 422.111(m) and 422.120). */
export const DAYS_TO_PUBLISH = 30;
