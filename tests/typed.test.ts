// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { STEPS, chaptersFor, isStep, sampleAnswers, stepsFor, type StepId } from "@/domain/application";
import { caution, problemsTyped, readItem, readStep, typedText } from "@/domain/typed";

/** Reading the boxes of a form, which the browser and the server do with the same functions. */

const TODAY = "2026-12-28";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const readJob = (data: FormData) => readItem("work", data);
const wrong = (step: StepId, fields: Record<string, string>, jobs = sampleAnswers(TODAY).jobs) => problemsTyped(step, form(fields), { jobs, sites: [], owners: [] }, TODAY).map((p) => `${p.part ?? p.field}: ${p.text}`);
const JOB = { place: "A clinic", fromMonth: "05", fromYear: "2019", toMonth: "04", toYear: "2021" };

describe("reading a box", () => {
  it("trims it, and takes nothing that no browser sends", () => {
    expect(typedText(form({ name: "  Dana " }), "name")).toBe("Dana");
    expect(typedText(form({}), "name")).toBe("");
    expect(typedText(form({ name: "Da\0na" }), "name")).toBe("");
    expect(typedText(form({ name: "x".repeat(5001) }), "name")).toBe("");
    const file = new FormData();
    file.set("name", new File(["x"], "x.txt"));
    expect(typedText(file, "name")).toBe("");
  });
  it("puts dates together, and leaves an empty one empty", () => {
    expect(readStep("you", form({ birthDateMonth: "05", birthDateDay: "7", birthDateYear: "1984" })).birthDate).toBe("1984-05-07");
    expect(readStep("you", form({})).birthDate).toBe("");
    expect(readJob(form(JOB))).toEqual({ place: "A clinic", from: "2019-05", to: "2021-04" });
    expect(readJob(form({ ...JOB, still: "on" }))).toMatchObject({ to: "present" });
  });
  it("takes only the boxes of that part, and never a list of jobs", () => {
    expect(readStep("felony", form({ felony: "no", discipline: "no", jobs: "x" }))).toEqual({ felony: "no" });
    expect(readStep("work", form({ jobs: "x", gapNote: "I was away." }))).toEqual({ gapNote: "I was away." });
  });
  it("sees a job only when one was typed or asked for", () => {
    expect(readJob(form({}))).toBeNull();
    expect(readJob(form({ still: "on" }))).toBeNull();
    expect(readJob(form({ add: "job" }))).toEqual({ place: "", from: "", to: "" });
    for (const name of Object.keys(JOB)) expect(readJob(form({ [name]: "05" })), name).not.toBeNull();
  });
  it("does the same with a place and an owner", () => {
    expect(readItem("sites", form({}))).toBeNull();
    expect(readItem("sites", form({ siteCity: "Shawnee" }))).toEqual({ name: "", city: "Shawnee" });
    expect(readItem("owners", form({ noOwners: "yes" }))).toBeNull();
    expect(readItem("owners", form({ ownerName: "Delia Farrow", ownerShare: "60%" }))).toEqual({ name: "Delia Farrow", share: "60%" });
    expect(readItem("owners", form({ add: "owner" }))).toEqual({ name: "", share: "" });
  });
  it("takes a box without a tick for no tick", () => {
    expect(readStep("owners", form({ noOwners: "yes", owners: "x" }))).toEqual({ noOwners: "yes" });
    expect(readStep("owners", form({}))).toEqual({ noOwners: "" });
  });
});

describe("what is wrong with it", () => {
  it("says it about the box it is in", () => {
    expect(wrong("work", { ...JOB, place: "", toYear: "2018" })).toEqual(["place: Enter where you worked.", "to: The end date is before the start date."]);
    expect(wrong("work", { add: "job" })).toEqual(["place: Enter where you worked.", "from: Choose the month and enter the year it started.", "to: Choose the month and enter the year it ended, or check the box that says you still work there."]);
    expect(wrong("work", { ...JOB, toYear: "2027" })).toEqual(["to: The end date cannot be in the future. If you still work there, check the box below."]);
    expect(wrong("work", { ...JOB, fromYear: "2027", still: "on" })).toEqual(["from: The start date cannot be in the future."]);
    expect(wrong("work", JOB)).toEqual([]);
    expect(wrong("sites", { siteName: "Main hospital" })).toEqual(["siteCity: Enter the city."]);
    expect(wrong("owners", { ownerName: "Delia Farrow", ownerShare: "sixty" })).toEqual(["ownerShare: Enter the share as a number, such as 35."]);
  });
  it("says it about the list when nothing is on it", () => {
    expect(wrong("sites", {})).toEqual(["sites: Add at least one location where members are seen."]);
    expect(wrong("owners", {})).toEqual(["owners: Add everyone who owns 5% or more, or check the box that says nobody does."]);
    expect(wrong("owners", { noOwners: "yes" })).toEqual([]);
  });
  it("asks about a gap in the jobs that are there", () => {
    expect(wrong("work", { gapNote: "" })).toEqual([expect.stringMatching(/^gapNote: No job is listed from \w+ \d{4} to \w+ \d{4}/)]);
    expect(wrong("work", { gapNote: "I took leave to care for a parent." })).toEqual([]);
    expect(wrong("work", {}, [{ from: "2015-01", to: "present", place: "A clinic" }])).toEqual([]);
  });
  it("counts the digits of a number", () => {
    expect(wrong("npi", { npi: "123 456-78" })).toEqual(["npi: An NPI number has 10 digits. This one has 8."]);
    expect(wrong("npi", { npi: "l234567893" })).toEqual(["npi: An NPI number has 10 digits."]);
    expect(wrong("npi", { npi: "123-456-7893" })).toEqual([]);
  });
  it("tells a day that does not exist from a date that is not finished", () => {
    const you = { name: "Dana Whitfield", profession: "MD", specialty: "Surgery" };
    expect(wrong("you", { ...you, birthDateMonth: "02", birthDateDay: "30", birthDateYear: "1984" })).toEqual(["birthDate: That date does not exist. Check the day and month."]);
    expect(wrong("you", { ...you, birthDateMonth: "02", birthDateYear: "1984" })).toEqual(["birthDate: Enter your date of birth with a four-digit year."]);
  });
});

it("points out a likely slip without holding anyone up", () => {
  expect(caution("npi", "1990000300")).toContain("This is not a valid NPI number");
  expect(wrong("npi", { npi: "1990000300" })).toEqual([]);
  expect([caution("npi", "1234567893"), caution("npi", "199"), caution("name", "Dana Whitfield"), caution("name", ""), caution("city", "Tulsa")]).toEqual([null, null, null, null, null]);
  expect(caution("name", "Dana")).toContain("one word");
  expect(caution("name", "Dana Wh1tfield")).toContain("a digit");
});

it.each(["person", "organization"] as const)("has every part for a %s under one heading, in the order they are asked", (applicant) => {
  expect(chaptersFor({ applicant }).flatMap((chapter) => [...chapter.steps] as StepId[])).toEqual(stepsFor({ applicant }).map((step) => step.id));
});

it("tells a part of an application from anything else", () => {
  expect(new Set(STEPS.map((step) => step.id)).size).toBe(STEPS.length);
  expect([isStep("work"), isStep("check"), isStep("")]).toEqual([true, false, false]);
});
