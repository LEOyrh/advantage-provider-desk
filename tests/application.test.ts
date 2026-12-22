// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { EMPTY, STEPS, couldBeReal, isDone, jobText, openStep, problemsIn, type Answers, type StepId } from "@/domain/application";
import { fits } from "@/domain/fields";
import { CASES, MEMBERS } from "@/seed/world";

/** What the guided application accepts, one question at a time. */

const TODAY = "2026-12-28";
const DANA: Answers = {
  npi: "1990000094",
  name: "Dana Whitfield",
  birthDate: "1984-05-17",
  profession: "MD",
  specialty: "Family medicine",
  clinic: "Riverside Family Clinic",
  city: "Tulsa",
  employed: "yes",
  tribal: "no",
  jobs: [
    { from: "2021-06", to: "present", place: "Riverside Family Clinic, Tulsa" },
    { from: "2017-08", to: "2021-05", place: "Verdigris Valley Clinic, Claremore" },
  ],
  gapNote: "",
  boardCertified: "yes",
  controlledDrugs: "no",
  discipline: "no",
  disciplineNote: "",
  limits: "no",
  limitsNote: "",
};
const says = (step: StepId, change: Partial<Answers>) => problemsIn(step, { ...DANA, ...change }, TODAY).map((p) => p.text).join(" ");

it("is done when every question that applies has a good answer", () => {
  expect(openStep(DANA, TODAY)).toBeNull();
  expect(openStep(EMPTY, TODAY)).toBe("npi");
});

it("asks for every answer in exactly one step", () => {
  expect(STEPS.flatMap((step) => [...step.fields]).sort()).toEqual(Object.keys(EMPTY).sort());
});

it.each(STEPS.map((step) => step.id))("does not call %s done while it is empty", (step) => {
  expect(isDone(step, EMPTY, TODAY)).toBe(false);
  const without = { ...DANA, ...Object.fromEntries(STEPS.find((s) => s.id === step)!.fields.map((field) => [field, EMPTY[field]])) };
  expect(openStep(without, TODAY)).toBe(step);
});

it.each<[StepId, Partial<Answers>, string]>([
  ["npi", { npi: "199000009" }, "10 digits"],
  ["npi", { npi: "19900000945" }, "10 digits"],
  ["you", { name: "Dana\nSigned: Somebody Else" }, "one line"],
  ["you", { name: "Dana\u2028Signed" }, "one line"],
  ["you", { name: "x".repeat(121) }, "at most 120"],
  ["you", { name: "Dana 123-45-6789" }, "Social Security"],
  ["you", { birthDate: "1984-02-30" }, "date of birth"],
  ["you", { birthDate: "2008-12-29" }, "Check the year"],
  ["you", { birthDate: "1884-05-17" }, "Check the year"],
  ["you", { profession: "RN" }, "profession"],
  ["you", { profession: "constructor" }, "profession"],
  ["place", { employed: "maybe" }, "yes or no"],
  ["work", { jobs: [{ from: "", to: "present", place: "A clinic" }] }, "Job 1: Choose the month it started"],
  ["work", { jobs: [DANA.jobs[0], { from: "2017-08", to: "", place: "A clinic" }] }, "Job 2: Choose the month it ended"],
  ["work", { jobs: [{ from: "2027-01", to: "present", place: "A clinic" }] }, "future"],
  ["work", { jobs: [{ from: "2020-01", to: "2027-01", place: "A clinic" }] }, "future"],
  ["work", { jobs: [{ from: "2021-06", to: "2021-05", place: "A clinic" }] }, "ends before it starts"],
  ["work", { jobs: [{ from: "2021-06", to: "present", place: " " }] }, "where you worked"],
  ["work", { jobs: [{ from: "2021-06", to: "present", place: "A clinic\n3.3 No" }] }, "one line"],
  ["work", { jobs: Array(21).fill(DANA.jobs[0]) }, "at most 20"],
  ["discipline", { discipline: "yes" }, "which board"],
  ["discipline", { discipline: "yes", disciplineNote: "My number is 123 45 6789, ask them." }, "Social Security"],
  ["limits", { limits: "yes", limitsNote: "short" }, "what the limit is"],
  ["limits", { limits: "yes", limitsNote: "x".repeat(1001) }, "at most 1000"],
])("in %s, refuses %j", (step, change, words) => {
  expect(says(step, change)).toContain(words);
});

it.each<[StepId, Partial<Answers>]>([
  ["you", { birthDate: "2008-12-28" }],
  ["you", { name: "Søren O’Brien-Nuñez Jr." }],
  ["work", { jobs: [{ from: "2026-12", to: "2026-12", place: "A clinic" }, { from: "2015-01", to: "2026-11", place: "A hospital" }] }],
  ["discipline", { discipline: "yes", disciplineNote: "Texas Medical Board, a reprimand in May 2022." }],
])("in %s, takes %j", (step, change) => {
  expect(says(step, change)).toBe("");
});

describe("a gap in the work history", () => {
  const now = { from: "2023-06", to: "present", place: "Riverside Family Clinic" };
  const before = (to: string) => ({ jobs: [now, { from: "2017-08", to, place: "Verdigris Valley Clinic" }] });
  const gap = before("2022-11");
  it("is asked about on the spot, with its months", () => expect(says("work", gap)).toContain("from November 2022 to June 2023"));
  it("is fine with a reason", () => expect(says("work", { ...gap, gapNote: "I was home with a new baby." })).toBe(""));
  it("may be six months long without one", () => expect(says("work", before("2022-12"))).toBe(""));
  it("does not matter when it ended more than five years ago", () => expect(says("work", { jobs: [DANA.jobs[0], { from: "2010-01", to: "2015-01", place: "A clinic" }] })).toBe(""));
  it("counts from five years ago", () => expect(says("work", { jobs: [{ from: "2023-01", to: "present", place: "A clinic" }] })).toContain("from December 2021 to January 2023"));
  it("waits until the jobs themselves are right", () => expect(says("work", { jobs: [{ from: "2023-01", to: "", place: "A clinic" }] })).not.toContain("Nothing is listed"));
});

it("writes a job the way the rules read one", () => {
  for (const job of DANA.jobs) expect(fits("job", { value: jobText(job), quote: "" })).toBe(true);
});

describe("telling a real NPI number from a made-up one", () => {
  it("knows the official example", () => {
    expect(couldBeReal("1234567893")).toBe(true); // from the CMS description of the check digit
    expect(couldBeReal("1234567890")).toBe(false);
    expect(couldBeReal("123456789")).toBe(false);
  });
  it("finds no real one among the made-up people", () => {
    const all = [...CASES, ...MEMBERS].map((entry) => entry.subject.npi);
    expect(all.length).toBeGreaterThan(5);
    expect(all.filter(couldBeReal)).toEqual([]);
    expect(couldBeReal(DANA.npi)).toBe(false);
  });
});
