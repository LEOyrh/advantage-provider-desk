// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { z } from "zod";
import { oneLine } from "@/domain/application";
import { withoutAccents } from "@/domain/names";
import { facilityTypeOf } from "@/domain/taxonomy";
import type { SourceAnswer } from "@/domain/types";

/**
 * Looks up providers in the real NPI registry. It is public, free and needs no key
 * (https://npiregistry.cms.hhs.gov/api-page). Every other source in this prototype is simulated, so this is the only
 * one that is ever checked for a real person.
 */

/** Details from the registry that fill in the form. */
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

/** The registry also names an authorized signer, but this is often years out of date, so the form asks for it. */
export interface OrganizationFacts {
  orgName: string;
  orgType: string;
}
export type OrganizationReply = { outcome: "answered"; answer: SourceAnswer; facts: OrganizationFacts | null } | { outcome: "person" } | { outcome: "down" };

/** A person found by name. */
export interface Listed extends Facts {
  npi: string;
  /** True for doctors and nurse practitioners. The form doesn't support other professions yet. */
  fits: boolean;
  /** Another last name in the registry, if the search matched that one. */
  alsoKnownAs: string | null;
}

export type SearchReply = { outcome: "answered"; people: Listed[]; more: boolean } | { outcome: "down" };

const WAIT_MS = 4000;
/** The most results the registry returns at once, and how many of them the page shows. */
const ASKED = 200;
const SHOWN = 20;
/**
 * Puts the text on one line, removes invisible characters and limits the length. The application itself accepts 120
 * characters.
 */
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

/** Names in the registry are in capital letters. */
const cased = (name: string) => name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (start) => start.toUpperCase());

const ABBREVIATED = /\b(llc|pllc|pc|lp|llp|dba)\b/gi;
const casedOrganization = (name: string) => cased(name).replace(ABBREVIATED, (word) => word.toUpperCase());

/** The primary taxonomy code, which describes the provider's profession (https://taxonomy.nucc.org). */
const mainOf = ({ taxonomies }: Entry) => taxonomies.find((t) => t.primary) ?? taxonomies[0];

/**
 * Works out the profession. About one in ten entries has no credential, and APRN can also mean a nurse anesthetist, so
 * the taxonomy code is checked first for nurse practitioners. The code doesn't distinguish an MD from a DO.
 */
function professionFrom(entry: Entry): string {
  if (mainOf(entry)?.code.startsWith("363L")) return "NP";
  const words = entry.basic.credential.replace(/\./g, "").toUpperCase().split(/[^A-Z]+/);
  if (words.includes("MD")) return "MD";
  if (words.includes("DO")) return "DO";
  return words.some((word) => /^(C?NP|FNP|FNPC|AGNP)$/.test(word)) ? "NP" : "";
}

/** Taxonomy codes that start with 20 are for doctors. */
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

/**
 * Throws if the registry is slow, unreachable or returns an unknown format. None of these says anything about the
 * person.
 */
async function ask(question: Record<string, string>): Promise<unknown[]> {
  const response = await fetch(`https://npiregistry.cms.hhs.gov/api/?${new URLSearchParams({ version: "2.1", ...question })}`, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
  if (!response.ok) throw new Error("The registry did not respond.");
  return Answer.parse(await response.json()).results;
}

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

/** Keeps only characters that can be part of a name. A star is a wildcard in the registry, so it is always removed. */
const forSearch = (typed: string) => withoutAccents(typed).replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}\p{N}' -]/gu, " ").replace(/ +/g, " ").trim();

/**
 * Finds people with a practice in Oklahoma by last name. The registry also matches former names and returns no useful
 * order. People who can be invited come first, and among them those whose current name matches.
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
