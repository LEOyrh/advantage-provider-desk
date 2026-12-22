// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { z } from "zod";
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
  | { outcome: "answered"; answer: SourceAnswer; facts: Facts | null }
  | { outcome: "organization" }
  | { outcome: "down" };

const WAIT_MS = 4000;
const text = z.string().nullish().transform((value) => value?.trim() ?? "");

const Answer = z.object({
  results: z.array(
    z.object({
      number: z.coerce.string(),
      enumeration_type: z.string(),
      basic: z.object({ first_name: text, middle_name: text, last_name: text, credential: text, status: text }),
      taxonomies: z.array(z.object({ desc: text, primary: z.boolean().nullish() })).default([]),
      addresses: z.array(z.object({ address_purpose: text, city: text, state: text })).default([]),
    }),
  ),
});

/** The registry writes in capitals. */
const cased = (name: string) => name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (start) => start.toUpperCase());

function professionFrom(credential: string): string {
  const words = credential.replace(/\./g, "").toUpperCase().split(/[^A-Z]+/);
  if (words.includes("MD")) return "MD";
  if (words.includes("DO")) return "DO";
  return words.some((word) => /^(C?NP|APRN|FNP|FNPC|AGNP|DNP)$/.test(word)) ? "NP" : "";
}

export async function askRegistry(npi: string): Promise<RegistryReply> {
  try {
    const response = await fetch(`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${encodeURIComponent(npi)}`, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
    if (!response.ok) return { outcome: "down" };
    const { results } = Answer.parse(await response.json());
    const found = results.find((result) => result.number === npi);
    if (!found) return { outcome: "answered", answer: { found: false }, facts: null };
    if (found.enumeration_type !== "NPI-1") return { outcome: "organization" };
    const { basic, taxonomies, addresses } = found;
    const name = cased([basic.first_name, basic.middle_name, basic.last_name].filter(Boolean).join(" "));
    const specialty = (taxonomies.find((t) => t.primary) ?? taxonomies[0])?.desc ?? "";
    const practice = addresses.find((a) => a.address_purpose === "LOCATION");
    return {
      outcome: "answered",
      answer: { found: true, name, number: npi, status: basic.status === "A" ? "Active" : basic.status || undefined, detail: specialty || undefined },
      facts: { name, profession: professionFrom(basic.credential), specialty, city: practice?.state === "OK" ? cased(practice.city) : "" },
    };
  } catch {
    // Too slow, unreachable, or an answer in a shape we do not know. None of those says anything about the person.
    return { outcome: "down" };
  }
}
