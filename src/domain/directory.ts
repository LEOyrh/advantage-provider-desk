// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate } from "./dates";
import type { Entry } from "./feed";
import { plain } from "./names";

/**
 * The file from which Medicare's own site takes a plan's directory. The layout is the one plans publish for plan year
 * 2027, from the guide of CMS of September 4, 2026. The problems have the numbers of CMS, so that a letter from CMS and this page speak of the same thing.
 */

/** Made up. A real one is the contract, the plan and the segment, as CMS gave them out. */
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

/** What was published, and when. */
export interface Published {
  entry: Entry;
  on: string;
}

/** The only ones that CMS takes, and how it writes them. */
const PREFIXES = ["Mr.", "Mrs.", "Miss", "Ms.", "Dr."];
const SUFFIXES = ["Jr.", "Sr.", "II", "III", "IV"];
const among = (list: string[], word: string) => list.find((one) => plain(one) === plain(word));

/** The application takes a name with the first name first, and behind a comma only Jr. and the like. */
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

/** No last name starts with an initial. At the end it can be all of it, or a number as in "John Smith V". */
const INITIAL = /^\p{L}\.?$/u;

/**
 * Every last name that somebody with this name can have, the shortest one first. If there is more than one, only a person
 * can say. A rule that gets "Maria de la Cruz" right gets "Maria del Carmen Reyes" wrong.
 */
export const lastNames = (name: string): string[] => {
  const { words } = wordsOf(name);
  return words.flatMap((word, i) => (i === 0 || (INITIAL.test(word) && i < words.length - 1) ? [] : [words.slice(i).join(" ")])).reverse();
};

/** Nobody has said yet where the last name starts. An answer counts for as long as the name ends with it. */
export const asksLastName = ({ person, name, listing }: Pick<Entry, "person" | "name" | "listing">): boolean => {
  const all = lastNames(name);
  return person && all.length > 1 && !all.includes(listing.lastName ?? "");
};

/** Until somebody has said it, the last word is the last name. */
function nameParts(name: string, said = ""): NonNullable<DirectoryRecord["name"]> {
  const { prefix, words, suffix } = wordsOf(name);
  const last = lastNames(name).includes(said) ? said : (words.at(-1) ?? "");
  const middle = words.slice(1, -last.split(" ").length).join(" ");
  return { ...(prefix && { prefix }), first: words[0] ?? "", ...(middle && { middle }), last, ...(suffix && { suffix }) };
}

/** One record for each provider, with every place where members can find them. */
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
  /** The number CMS uses. */
  code: string;
  /** Hidden means that Medicare's site leaves the provider out. A remark has to be put right as well, but they stay in. */
  weight: "hidden" | "remark";
  npi: string;
  says: string;
}

/** The checks of CMS that a plan can make on its own, before CMS makes them. */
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

/** A plan has 30 days to publish a change (42 CFR 422.111(m) and 422.120). */
export const DAYS_TO_PUBLISH = 30;
