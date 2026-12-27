// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { problemsIn, sameName, sampleOrganization } from "@/domain/application";
import { isGrounded } from "@/domain/ground";
import { wrongWith } from "@/domain/lesson";
import { normalizePersonName, plain, withoutAccents, wordsIn } from "@/domain/names";
import { ask } from "@/sources";
import type { Organization } from "@/domain/types";

/** One way to compare names for the whole app. Two people must never become one, and one person must stay one. */

/** Written with escapes, because the two look almost the same. They are Mona Rao and Mina Rao in Hindi. */
const MONA = "\u092e\u094b\u0928\u093e \u0930\u093e\u0935";
const MINA = "\u092e\u0940\u0928\u093e \u0930\u093e\u0935";

describe("a name", () => {
  it("is the same with accents, capitals and punctuation, and without", () => {
    for (const [one, other] of [["José Núñez", "jose nunez"], ["O\u2019Brien", "O'Brien"], ["Kessler-Boyd", "KESSLER BOYD"], ["Zo\u0308e", "Zöe"], ["Ngu\u1ec5n", "Nguyen".replace("ye", "e")], ["Dana\u200b Reed", "Dana Reed"]])
      expect(plain(one), one).toBe(plain(other));
  });
  it("is the same with something in it that nobody can see", () => {
    for (const nothing of ["\u200b", "\u200d", "\u00ad", "\ufe0f"]) expect(plain(`Ana Ru${nothing}iz`), nothing.codePointAt(0)!.toString(16)).toBe("ana ruiz");
  });
  it("is another one when only a vowel sign differs, wherever it is compared", () => {
    expect(plain(MONA)).not.toBe(plain(MINA));
    expect(sameName(MONA, MINA), "one cannot sign for the other").toBe(false);
    expect(sameName(MINA, MINA)).toBe(true);
    expect(isGrounded(`Name: ${MONA}`, { value: MINA, quote: `Name: ${MONA}` }), "the page has the other one").toBe(false);
    expect(isGrounded(`Name: ${MINA}`, { value: MINA, quote: `Name: ${MINA}` })).toBe(true);
    const owners = (names: string[]) => problemsIn("owners", { ...sampleOrganization(), owners: names.map((name) => ({ name, share: "50" })) }, "2026-12-28");
    expect(owners([MONA, MINA]), "two owners").toEqual([]);
    expect(owners([MINA, MINA])).not.toEqual([]);
    expect(wrongWith(`Look for ${MINA.split(" ")[0]} at the top.`, [MONA]), "a note about somebody else").toBeNull();
    expect(wrongWith(`Look for ${MINA} at the top.`, [MINA])).not.toBeNull();
  });
  it("keeps the letters of every script together as words", () => {
    expect(wordsIn(MINA)).toHaveLength(2);
    expect(withoutAccents("\u0439\u0451"), "Cyrillic letters lose their accents too").toBe("\u0438\u0435");
  });
  it("of a person is the same with a title and without, and that of a company is not", () => {
    for (const one of ["Dr. Ana Ruiz", "DR ANA RUIZ", "Ana Ruiz, MD", "Dr. Ana Ruiz, M.D., Ph.D.", "Ana Ruiz, MD, MPH"]) expect(normalizePersonName(one), one).toBe("ana ruiz");
    expect(normalizePersonName("Ana Ruiz, Jr.")).toBe("ana ruiz jr");
    expect(plain("Reyes, MD, PLLC")).not.toBe(plain("Reyes, MD, Family Trust"));
    expect(plain("Dr. Ana Ruiz")).not.toBe(plain("Ana Ruiz"));
  });
  it("needs a letter or a number", () => {
    for (const name of ["\u2605\u2605\u2605", "...", " "]) {
      expect(plain(name)).toBe("");
      expect(sameName(name, name)).toBe(false);
      expect(problemsIn("owners", { ...sampleOrganization(), owners: [{ name, share: "50" }] }, "2026-12-28"), name).not.toEqual([]);
    }
  });
});

describe("the made-up exclusion list", () => {
  const of = (name: string, npi = "1990000367"): Organization => ({ kind: "organization", id: "application-x", name: "Ashgrove", npi, facilityType: "Hospital", locations: [], owners: [{ id: "one", name, share: 60 }], staff: [] });
  const found = (subject: Organization, target = "one", name?: string) => ask({ source: "oig_exclusions", requirementId: "owner_exclusion", subject, target, name, attempt: 0, on: "2026-12-28" });

  it("finds a name in any spelling, and by the name on the form for somebody the plan does not know yet", () => {
    for (const name of ["Victor Stroud", "victor  stroud", "Dr. Victor Stroud", "Victor Stroud, MD"]) expect(found(of(name)), name).toMatchObject({ answer: { found: true } });
    expect(found(of("Delia Farrow"))).toEqual({ outcome: "answered", answer: { found: false } });
    expect(found(of("Delia Farrow"), "owner-7", "Victor Stroud")).toMatchObject({ answer: { found: true } });
  });
  it("has nothing to say about a number that can be real, whoever asks", () => {
    expect(found(of("Victor Stroud", "1234567893"))).toEqual({ outcome: "down" });
    expect(ask({ source: "oig_exclusions", requirementId: "staff_exclusion", subject: of("Delia Farrow"), target: "1234567893", attempt: 0, on: "2026-12-28" })).toEqual({ outcome: "down" });
  });
});
