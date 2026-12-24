// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { z } from "zod";
import { oneLine } from "@/domain/application";
import { withoutAccents } from "@/domain/names";
import { facilityTypeOf } from "@/domain/taxonomy";
import type { SourceAnswer } from "@/domain/types";

/**
 * The NPI registry, for real. It is public, free and needs no key (https://npiregistry.cms.hhs.gov/api-page). Every
 * other source in this prototype is simulated, so this is the only one that is ever asked about a real person.
 */

/** What the registry already knows, so nobody has to type it. */
export interface Facts {
  name: string;
  profession: string;
  specialty: string;
  city: string;
}

export type RegistryReply =
  | { outcome: "answered"; answer: SourceAnswer; facts: Facts | null; fits: boolean }
  | { outcome: "organization" }
  | { outcome: "down" };

/** Who may sign for it is in the registry too, and often years out of date. So that stays a question. */
export interface OrganizationFacts {
  orgName: string;
  orgType: string;
}
export type OrganizationReply = { outcome: "answered"; answer: SourceAnswer; facts: OrganizationFacts | null } | { outcome: "person" } | { outcome: "down" };

/** Someone the registry found by name. */
export interface Listed extends Facts {
  npi: string;
  /** A doctor or a nurse practitioner. The form is for nobody else yet. */
  fits: boolean;
  /** Another last name they are registered under, when that is the one that was searched for. */
  alsoKnownAs: string | null;
}

export type SearchReply = { outcome: "answered"; people: Listed[]; more: boolean } | { outcome: "down" };

const WAIT_MS = 4000;
/** The most the registry gives at once, and how many of those fit on a page. */
const ASKED = 200;
const SHOWN = 20;
/** On one line, without what nobody can see, and never a page long. The application itself takes 120 characters. */
const text = z.string().nullish().transform((value) => oneLine(value ?? "").slice(0, 200));

const Entry = z.object({
  number: z.coerce.string(),
  enumeration_type: z.string(),
  basic: z.object({ first_name: text, middle_name: text, last_name: text, credential: text, status: text, organization_name: text }),
  other_names: z.array(z.object({ last_name: text })).default([]),
  taxonomies: z.array(z.object({ code: text, desc: text, primary: z.boolean().nullish() })).default([]),
  addresses: z.array(z.object({ address_purpose: text, city: text, state: text })).default([]),
});
type Entry = z.infer<typeof Entry>;
const Answer = z.object({ results: z.array(z.unknown()) });

/** The registry writes in capitals. */
const cased = (name: string) => name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (start) => start.toUpperCase());

const ABBREVIATED = /\b(llc|pllc|pc|lp|llp|dba)\b/gi;
const casedOrganization = (name: string) => cased(name).replace(ABBREVIATED, (word) => word.toUpperCase());

/** The main one of the codes that say what someone does (https://taxonomy.nucc.org). */
const mainOf = ({ taxonomies }: Entry) => taxonomies.find((t) => t.primary) ?? taxonomies[0];

/**
 * One in ten leaves the letters after the name out, and APRN can also be a nurse anesthetist. So the code goes first
 * for nurse practitioners. It does not tell an MD from a DO.
 */
function professionFrom(entry: Entry): string {
  if (mainOf(entry)?.code.startsWith("363L")) return "NP";
  const words = entry.basic.credential.replace(/\./g, "").toUpperCase().split(/[^A-Z]+/);
  if (words.includes("MD")) return "MD";
  if (words.includes("DO")) return "DO";
  return words.some((word) => /^(C?NP|FNP|FNPC|AGNP)$/.test(word)) ? "NP" : "";
}

/** Codes that start with 20 are for doctors. */
const fitsForm = (entry: Entry) => professionFrom(entry) !== "" || (mainOf(entry)?.code.startsWith("20") ?? false);

function factsOf(entry: Entry): Facts {
  const { basic, addresses } = entry;
  const practice = addresses.find((a) => a.address_purpose === "LOCATION");
  return {
    name: cased([basic.first_name, basic.middle_name, basic.last_name].filter(Boolean).join(" ")),
    profession: professionFrom(entry),
    specialty: mainOf(entry)?.desc ?? "",
    city: practice?.state === "OK" ? cased(practice.city) : "",
  };
}

/** Throws when it is too slow, unreachable, or in a shape we do not know. None of those says anything about a person. */
async function ask(question: Record<string, string>): Promise<unknown[]> {
  const response = await fetch(`https://npiregistry.cms.hhs.gov/api/?${new URLSearchParams({ version: "2.1", ...question })}`, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
  if (!response.ok) throw new Error("The registry did not respond.");
  return Answer.parse(await response.json()).results;
}

/** Nothing at all when nobody has this number. */
const findNumber = async (npi: string) => z.array(Entry).parse(await ask({ number: npi })).find((entry) => entry.number === npi);

export async function askRegistryForOrganization(npi: string): Promise<OrganizationReply> {
  try {
    const found = await findNumber(npi);
    if (!found) return { outcome: "answered", answer: { found: false }, facts: null };
    if (found.enumeration_type !== "NPI-2") return { outcome: "person" };
    const { status, organization_name } = found.basic;
    const main = mainOf(found);
    const facts = { orgName: casedOrganization(organization_name), orgType: main ? facilityTypeOf(main.code) : "" };
    return { outcome: "answered", answer: { found: true, name: facts.orgName, number: npi, status: status === "A" ? "Active" : status || undefined, detail: main?.desc || undefined }, facts };
  } catch {
    return { outcome: "down" };
  }
}

export async function askRegistry(npi: string): Promise<RegistryReply> {
  try {
    const found = await findNumber(npi);
    if (!found) return { outcome: "answered", answer: { found: false }, facts: null, fits: false };
    if (found.enumeration_type !== "NPI-1") return { outcome: "organization" };
    const facts = factsOf(found);
    const { status } = found.basic;
    return {
      outcome: "answered",
      answer: { found: true, name: facts.name, number: npi, status: status === "A" ? "Active" : status || undefined, detail: facts.specialty || undefined },
      facts,
      fits: fitsForm(found),
    };
  } catch {
    return { outcome: "down" };
  }
}

/** Letters, and what else can be in a name. To the registry a star means "anything", so that never gets through. */
const forSearch = (typed: string) => withoutAccents(typed).replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}\p{N}' -]/gu, " ").replace(/ +/g, " ").trim();

/**
 * People with a practice in Oklahoma, by last name. The registry also finds former names, in no useful order. The ones
 * we can invite come first, and of those the ones who have this name today.
 */
export async function searchRegistry(typed: { last: string; first: string; city: string }): Promise<SearchReply> {
  const [last, first, city] = [typed.last, typed.first, typed.city].map(forSearch);
  if (last.length < 2) return { outcome: "answered", people: [], more: false };
  const same = (name: string) => forSearch(name).toLowerCase() === last.toLowerCase();
  try {
    const found = await ask({ enumeration_type: "NPI-1", state: "OK", address_purpose: "PRIMARY", last_name: last, ...(first && { first_name: first }), ...(city && { city }), limit: String(ASKED) });
    const people = found.flatMap((entry): Listed[] => {
      const read = Entry.safeParse(entry);
      if (!read.success || read.data.enumeration_type !== "NPI-1" || read.data.basic.status !== "A") return [];
      const { number, basic, other_names } = read.data;
      const former = same(basic.last_name) ? undefined : other_names.find((other) => same(other.last_name));
      return [{ ...factsOf(read.data), npi: number, fits: fitsForm(read.data), alsoKnownAs: former ? cased(former.last_name) : null }];
    });
    people.sort((a, b) => Number(b.fits) - Number(a.fits) || Number(a.alsoKnownAs !== null) - Number(b.alsoKnownAs !== null) || a.name.localeCompare(b.name));
    return { outcome: "answered", people: people.slice(0, SHOWN), more: people.length > SHOWN };
  } catch {
    return { outcome: "down" };
  }
}
