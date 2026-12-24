// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DATA_BANK_A_YEAR, EVERY_YEAR, EXAMPLE, FIRST_FILE, HAIKU_LONG_REQUEST, MODELS, OKLAHOMA, REGISTERED,
  dollars, firstYear, laterYear, toRead, tokensIn, type Model, type Network,
} from "@/domain/cost";

const page = readFileSync(path.resolve(import.meta.dirname, "../docs/version-2/costs.md"), "utf8").replace(/\r\n/g, "\n");
/** The rows of the table under a heading, without its header. */
const table = (heading: string) => {
  const [, under] = page.split(`\n## ${heading}\n`);
  return under.split("\n## ")[0].split("\n").filter((line) => line.startsWith("|")).slice(2).map((line) => line.split("|").slice(1, -1).map((cell) => cell.replaceAll("**", "").trim()));
};
const whole = (n: number) => n.toLocaleString("en-US");
const pagesOf = (papers: Record<string, number>) => Object.values(papers).reduce((a, b) => a + b, 0);

describe("the cost of reading", () => {
  it("is right for one document, worked out by hand", () => {
    // One page: (4,806 + 2,000) tokens in at $0.11 and 600 out at $0.55, for a million, and a fifth more for second tries.
    expect(toRead({ license: 1 }, "Claude Haiku 5.5")).toBeCloseTo((1.2 * (6806 * 0.11 + 600 * 0.55)) / 1e6, 12);
  });

  it("is right for a whole network, worked out by hand", () => {
    const one = { clinicians: 3, facilities: 0 };
    const first = 3 * toRead(FIRST_FILE.clinician, "Claude Haiku 5.5");
    expect(firstYear(one, "Claude Haiku 5.5")).toBeCloseTo(first, 12);
    expect(laterYear(one, "Claude Haiku 5.5")).toBeCloseTo(first / 3 + 3 * toRead(EVERY_YEAR.clinician, "Claude Haiku 5.5"), 12);
    expect(firstYear({ clinicians: 0, facilities: 2 }, "Claude Haiku 5.5")).toBeCloseTo(2 * toRead(FIRST_FILE.facility, "Claude Haiku 5.5"), 12);
  });

  it("never sends a request long enough for Haiku's higher price", () => {
    const longest = Math.max(...[FIRST_FILE, EVERY_YEAR].flatMap((set) => Object.values(set)).flatMap((papers) => Object.values(papers)));
    expect(tokensIn(longest)).toBeLessThan(HAIKU_LONG_REQUEST);
    expect(page).toContain(`${whole(tokensIn(longest))} tokens`);
  });

  it("leaves out the papers the model must not get", () => {
    expect(Object.values(FIRST_FILE).flatMap((papers) => Object.keys(papers)).filter((name) => /w-9|photo/i.test(name))).toEqual([]);
  });

  it("shows an estimate with two digits that count", () => {
    expect([0.0302, 1.21, 82.3, 788, 15768].map(dollars)).toEqual(["$0.03", "$1.20", "$82", "$790", "$16,000"]);
  });
});

describe("the costs page", () => {
  const networks: Record<string, Network> = { "Example network": EXAMPLE, "All of Oklahoma": OKLAHOMA, "Everyone with a provider number": REGISTERED };

  it("has the bill that the functions work out", () => {
    const expected = Object.entries(networks).flatMap(([name, network]) =>
      (Object.keys(MODELS) as Model[]).map((model) => [name, model, dollars(firstYear(network, model)), dollars(laterYear(network, model)), dollars(laterYear(network, model) / 12)]),
    );
    expect(table("Estimated reading cost")).toEqual(expected);
  });

  it("has the counts that the functions use", () => {
    const counts = table("How many providers").map(([, count]) => count);
    expect(counts).toEqual([REGISTERED.clinicians, OKLAHOMA.clinicians, OKLAHOMA.facilities].map(whole));
    expect(page).toContain(`${whole(EXAMPLE.clinicians)} clinicians and ${EXAMPLE.facilities} facilities`);
  });

  it("has the pages that the functions use", () => {
    const rows = [["A clinician joins", FIRST_FILE.clinician], ["A clinician, every year", EVERY_YEAR.clinician], ["A facility joins", FIRST_FILE.facility], ["A facility, every year", EVERY_YEAR.facility]] as const;
    expect(table("Documents per provider").map(([who, documents, pages]) => [who, documents, pages])).toEqual(rows.map(([who, papers]) => [who, String(Object.keys(papers).length), String(pagesOf(papers))]));
  });

  it("has the prices that the functions use", () => {
    expect(table("What a page costs").map(([model, , , price]) => [model, price])).toEqual((Object.keys(MODELS) as Model[]).map((model) => [model, dollars(toRead(FIRST_FILE.clinician, model))]));
  });

  it("has the rest of its numbers right too", () => {
    expect(page).toContain(`${dollars(OKLAHOMA.clinicians * DATA_BANK_A_YEAR)} a year`);
    expect(page).toContain(`${dollars(10 * firstYear(OKLAHOMA, "Claude Haiku 5.5"))} in the first year`);
    // Ten minutes for each file, in years of 2,080 working hours.
    expect(page).toContain(`${whole(Math.round(OKLAHOMA.clinicians / 6))} hours`);
    expect((OKLAHOMA.clinicians / 6 / 2080).toFixed(1)).toBe("1.9");
  });
});
