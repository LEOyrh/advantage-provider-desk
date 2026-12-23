// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { couldBeReal } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { monthlyQuestions } from "@/domain/monitor";
import { MEDICAL_GROUP, REQUIREMENTS, isFor } from "@/domain/policy";
import { MOST_ROWS, colleagues, compareRoster, markOf, maySeeMembers, needsOwnReview, readRoster, sumUp, type Known, type RosterLine, type Row } from "@/domain/roster";
import type { Organization, SourceCheck } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { COTTONWOOD, DEMO_DATE, PERSIMMON, ROSTERS, SAMPLE_LIST } from "@/seed/world";

/** Reading a list, comparing it, and what the rules make of the people on it. No database. */

const HOSPITAL = { hospital: true, places: PERSIMMON.locations };
const GROUP = { hospital: false, places: COTTONWOOD.locations };
const read = (rows: string, organization: Parameters<typeof readRoster>[1] = GROUP, head = "NPI,Name,Title,Location,Role,Directory,Start") => readRoster(`${head}\n${rows}`, organization);
const PAT = "1990000805,Pat Doe,NP,Riverside Family Clinic";

describe("reading a list", () => {
  it("reads the sample the way it comes out of a spreadsheet", () => {
    const { rows, problems } = readRoster(SAMPLE_LIST, GROUP);
    expect(problems).toEqual([]);
    expect(rows).toHaveLength(8);
    expect(rows[1]).toEqual({ npi: "1990000110", name: "Colleen Rusk", profession: "NP", locationId: "riverside", worksAs: "independent", listed: true, startedOn: "2026-01-26" });
    expect(rows[7]).toMatchObject({ name: "Carla Dunmore", worksAs: "supervised", listed: false });
  });

  it.each([
    ["a comma in quotes", `1990000805,"Doe, Pat, NP",,Riverside Family Clinic`, { name: "Pat Doe", profession: "NP" }],
    ["letters after the name", `1990000805,Pat Doe NP,,riverside family clinic`, { name: "Pat Doe", profession: "NP", locationId: "riverside" }],
    ["a number with spaces", `1990 000 805,Pat Doe,NP,Riverside Family Clinic`, { npi: "1990000805" }],
    ["no role at all, which needs a review", `${PAT}`, { worksAs: "independent", listed: true }],
    ["a resident", `${PAT},Resident,no`, { worksAs: "trainee", listed: false }],
  ])("understands %s", (_, row, expected) => {
    const { rows, problems } = read(row);
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject(expected);
  });

  it("takes first and last names from two columns", () => {
    expect(read("1990000805,Doe,Pat,Riverside Family Clinic", GROUP, "NPI;Last name;First name;Place".replaceAll(";", ",")).rows[0].name).toBe("Pat Doe");
  });

  it("takes the only place there is, when the list does not say", () => {
    expect(read("1990000805,Pat Doe", { hospital: false, places: [{ id: "one", name: "The one" }] }, "NPI,Name").rows[0].locationId).toBe("one");
  });

  it.each([
    ["a number that is too short", "199000080,Pat Doe,NP,Riverside Family Clinic", "an NPI number has 10 digits, and this one has 9"],
    ["a row without a number", ",Pat Doe,NP,Riverside Family Clinic", "there is no NPI number"],
    ["a row without a name", "1990000805,,NP,Riverside Family Clinic", "there is no name"],
    ["a place we do not know", "1990000805,Pat Doe,NP,Somewhere Else", '"Somewhere Else" is not one of its places'],
    ["no place", "1990000805,Pat Doe,NP,", "does not say where Pat Doe works"],
    ["a role we do not know", `${PAT},boss`, 'we do not know "boss"'],
    ["a physician listed as supervised, which would skip the review", "1990000805,Pat Doe,MD,Riverside Family Clinic,supervised", "Every physician needs a review"],
    ["hospital staff at a clinic, which would skip it too", `${PAT},hospital,no`, "This is not a hospital"],
    ["a directory column that says maybe", `${PAT},independent,maybe`, 'the directory column says "maybe"'],
    ["a date in words", `${PAT},independent,yes,last spring`, '"last spring" is not a date'],
    ["a day that does not exist", `${PAT},independent,yes,2/30/2026`, '"2/30/2026" is not a date'],
    ["a Social Security number", "1990000805,Pat Doe 123-45-6789,NP,Riverside Family Clinic", "looks like a Social Security number"],
  ])("stops at %s, and takes nothing over", (_, row, says) => {
    const { rows, problems } = read(`1990000813,Sam Roe,NP,Riverside Family Clinic\n${row}`);
    expect(rows).toEqual([]);
    expect(problems).toEqual([expect.stringMatching(/^Row 3: /)]);
    expect(problems[0]).toContain(says);
  });

  it("does not repeat a Social Security number, whichever column it is in", () => {
    for (const row of ["1990000805,Pat Doe 123-45-6789,NP,Riverside Family Clinic", "123-45-6789,Pat Doe,NP,Riverside Family Clinic"]) expect(read(row).problems[0]).not.toContain("6789");
  });

  it("asks whether hospital staff are in the directory, because then they need a review", () => {
    expect(read("1990000805,Pat Doe,MD,Persimmon Creek main hospital,hospital,", HOSPITAL).problems[0]).toContain("say whether Pat Doe is in the directory");
    expect(needsOwnReview(read("1990000805,Pat Doe,MD,Persimmon Creek main hospital,hospital,yes", HOSPITAL).rows[0])).toBe(true);
    expect(needsOwnReview(read("1990000805,Pat Doe,MD,Persimmon Creek main hospital,hospital,no", HOSPITAL).rows[0])).toBe(false);
  });

  it("takes one person at two places, and not twice at one", () => {
    expect(read(`${PAT}\n1990000805,Pat Doe,NP,Okmulgee Community Clinic`).rows).toHaveLength(2);
    expect(read(`${PAT}\n${PAT}`).problems).toEqual(["Row 3: the same number and place as in row 2."]);
  });

  it("wants the row that names the columns, and not more rows than it can look at", () => {
    expect(readRoster("", GROUP).problems[0]).toContain("first row");
    expect(read(PAT, GROUP, "Number,Who").problems).toEqual(["The first row has no column for the NPI or the name."]);
    expect(read(Array.from({ length: MOST_ROWS + 1 }, () => PAT).join("\n")).problems[0]).toContain(`more than ${MOST_ROWS} rows`);
  });
});

const line = (change: Partial<RosterLine> = {}): RosterLine => ({
  id: `${change.npi ?? "1990000805"}-${change.locationId ?? "riverside"}`, organizationId: "cottonwood", npi: "1990000805", name: "Pat Doe", profession: "NP", locationId: "riverside",
  worksAs: "independent", listed: true, startedOn: "2025-01-01", endedOn: null, endedWhy: null, ...change,
});
const row = (change: Partial<Row> = {}): Row => ({ npi: "1990000805", name: "Pat Doe", profession: "NP", locationId: "riverside", worksAs: "independent", listed: true, startedOn: null, ...change });
const nobody = new Map<string, Known>();
const known = (change: Partial<Known> = {}): Known => ({ providerId: "doe", name: "Pat Doe", formerNames: [], since: null, openCase: null, outSince: null, ...change });

describe("comparing it with the roster", () => {
  const other = line({ npi: "1990000813", name: "Sam Roe" });

  it("says who is new, who left and who stays", () => {
    const result = compareRoster([line(), other], [row(), row({ npi: "1990000821", name: "Kim Low" })], true, nobody);
    expect(result).toMatchObject({ added: [{ name: "Kim Low" }], left: [{ name: "Sam Roe" }], changed: [], same: 1, look: [] });
    expect(sumUp(result)).toBe("1 new, 1 left");
  });
  it("says when someone leaves one place and stays at another", () => {
    const both = [line(), line({ locationId: "okmulgee" })];
    expect(compareRoster(both, [row()], true, nobody).left).toMatchObject([{ locationId: "okmulgee", stillAt: ["riverside"] }]);
    expect(compareRoster([line(), other], [row()], true, nobody).left).toMatchObject([{ name: "Sam Roe", stillAt: [] }]);
  });
  it("lets nobody go when it is only a list of changes", () => expect(compareRoster([line(), other], [row()], false, nobody).left).toEqual([]));
  it("does not bring back somebody who left before", () => {
    const gone = line({ endedOn: "2026-01-01", endedWhy: "left" });
    expect(compareRoster([gone], [row()], true, nobody)).toMatchObject({ added: [{ name: "Pat Doe" }], left: [], same: 0 });
  });
  it.each([
    ["a name", { name: "Pat Doe-Hill" }, "name was Pat Doe"],
    ["a role", { worksAs: "supervised" as const }, "Works only under someone's direct supervision. Before: Sees members on their own"],
    ["the directory", { listed: false }, "no longer in the directory"],
    ["the start date", { startedOn: "2025-02-01" }, "start date was Jan 1, 2025"],
  ])("notices a change of %s", (_, change, says) => expect(compareRoster([line()], [row(change)], true, nobody).changed).toMatchObject([{ what: [says] }]));
  it("sees no change in capitals, or in a column the list does not have", () => {
    expect(compareRoster([line()], [row({ name: "PAT DOE", profession: "" })], true, nobody)).toMatchObject({ changed: [], same: 1 });
  });

  it("asks to look when the number belongs to someone else here", () => {
    const by = new Map([["1990000805", known({ name: "Pat Hill", since: "2024-01-01" })]]);
    expect(compareRoster([], [row()], true, by).look).toEqual(["NPI 1990000805 belongs to Pat Hill here, and the list says Pat Doe."]);
    by.get("1990000805")!.formerNames.push("Pat Doe");
    expect(compareRoster([], [row()], true, by).look).toEqual([]);
  });
  it("asks to look when somebody comes back under another number", () => {
    expect(compareRoster([line()], [row({ npi: "1990000850" })], true, nobody).look[0]).toContain("One of the two may be a typing mistake");
  });
  it("asks to look when most of them would be gone", () => {
    const three = [line(), other, line({ npi: "1990000821", name: "Kim Low" })];
    expect(compareRoster(three, [row()], true, nobody).look).toEqual(["2 of 3 lines would end. Make sure this is the whole list."]);
  });
  it("asks to look when the plan has turned somebody down", () => {
    expect(compareRoster([], [row()], true, new Map([["1990000805", known({ outSince: "2026-05-05" })]])).look[0]).toContain("not in the network since May 5, 2026");
  });

  it("gives another mark once anything is different", () => {
    const comparison = compareRoster([line()], [row({ listed: false })], true, nobody);
    const mark = markOf("cottonwood", [line()], comparison);
    expect(markOf("cottonwood", [line()], comparison)).toBe(mark);
    expect(markOf("persimmon", [line()], comparison)).not.toBe(mark);
    expect(markOf("cottonwood", [line(), other], comparison)).not.toBe(mark);
    expect(markOf("cottonwood", [line()], { ...comparison, left: [{ ...other, stillAt: [] }] })).not.toBe(mark);
  });
});

describe("where somebody stands", () => {
  const stand = (l: Partial<RosterLine>, k: Partial<Known> | null, invited = false) =>
    colleagues([line(l)], k ? new Map([["1990000805", known(k)]]) : nobody, invited ? new Map([["1990000805", "2026-12-01"]]) : new Map(), new Map())[0]?.standing;
  const exempt = { worksAs: "supervised" as const };
  it.each([
    ["in the network", {}, { since: "2024-01-01" }, false, "in_network", true],
    ["in the network, with a file open", {}, { since: "2024-01-01", openCase: "doe" }, false, "in_network", true],
    ["applying", {}, { openCase: "doe" }, false, "applying", false],
    ["applying again after a no", {}, { openCase: "doe", outSince: "2026-01-01" }, false, "applying", false],
    ["turned down", {}, { outSince: "2026-01-01" }, false, "out", false],
    ["turned down, and supervised on the new list", exempt, { outSince: "2026-01-01" }, false, "out", false],
    ["supervised", exempt, null, false, "no_review", true],
    ["hospital staff who are in the directory", { worksAs: "hospital" as const, listed: true }, null, false, "nobody", false],
    ["invited", {}, null, true, "invited", false],
    ["never asked", {}, null, false, "nobody", false],
  ])("%s", (_, l, k, invited, standing, may) => {
    expect(stand(l, k, invited)).toBe(standing);
    expect(maySeeMembers(standing as never)).toBe(may);
  });
  it("leaves out whoever has left", () => expect(stand({ endedOn: "2026-01-01", endedWhy: "left" }, null)).toBeUndefined());
  it("wants a review when one of two jobs needs it", () => {
    expect(colleagues([line({ ...exempt }), line({ id: "2", locationId: "okmulgee" })], nobody, new Map(), new Map())[0]).toMatchObject({ standing: "nobody", needsReview: true });
  });
  it("puts whoever needs something first", () => {
    const list = colleagues([line({ worksAs: "trainee" }), line({ npi: "1990000813", name: "Sam Roe" })], nobody, new Map(), new Map());
    expect(list.map((p) => p.standing)).toEqual(["nobody", "no_review"]);
  });
  it.each([false, true])("keeps someone on the exclusion list away from members, whatever else is true of them (confirmed: %s)", (confirmed) => {
    const held = new Map([["1990000805", { caseId: "c", confirmed }]]);
    for (const l of [line(exempt), line()]) {
      const [person] = colleagues([l], new Map([["1990000805", known({ since: "2024-01-01" })]]), new Map(), held);
      expect(person.standing).toBe("held");
      expect(person.says).toBe(confirmed ? "Excluded from federal health programs" : "Their name is on the exclusion list");
      expect(maySeeMembers(person.standing)).toBe(false);
    }
  });
});

describe("what the rules make of it", () => {
  const { file } = buildCases().find(({ file }) => file.record.id === "persimmon")!;
  const staffLines = (change: Partial<typeof file>, staff = PERSIMMON.staff) =>
    evaluate({ ...file, ...change, record: { ...file.record, ...change.record, subject: { ...PERSIMMON, staff } } }, DEMO_DATE).lines.filter((l) => l.requirement.id === "staff_exclusion");

  it("checks everybody at the hospital who has no file of their own, and nobody twice", () => {
    expect(staffLines({}).map((l) => l.targetName)).toEqual(["Avery Colbert", "Leon Mabry", "Theo Lindgren"]);
  });
  it("names the person on the list, not the hospital", () => {
    const { findings } = staffLines({}).find((l) => l.targetName === "Leon Mabry")!;
    expect(findings).toMatchObject([{ kind: "possible_match" }]);
  });
  it("asks for a license at each place", () => {
    const licenses = evaluate(file, DEMO_DATE).lines.filter((l) => l.requirement.id === "facility_license");
    expect(licenses.map((l) => l.check?.answer?.number)).toEqual(["HO-DEMO-0127", "AS-DEMO-0412"]);
    expect(licenses.map((l) => l.state)).toEqual(["done", "done"]);
  });

  const excluded = (leftOn: string | null) => {
    const mabry = PERSIMMON.staff.find((s) => s.name === "Leon Mabry")!;
    const staff = [{ ...mabry, leftOn }];
    const open = staffLines({}, staff)[0].findings[0];
    const resolutions = [{ id: "r1", findingId: open.id, fingerprint: open.fingerprint, outcome: "same_person" as const, reason: "The Social Security number is the same.", identityCheck: null, resolvedBy: "ike", resolvedOn: DEMO_DATE }];
    return evaluate({ ...file, resolutions, record: { ...file.record, subject: { ...PERSIMMON, staff } } }, DEMO_DATE);
  };
  it("rules out a hospital that employs an excluded person", () => expect(excluded(null).barred).toEqual(["Leon Mabry is on the OIG exclusion list, confirmed by Social Security number."]));
  it("no longer does once that person has left, and still sends it to the committee", () => {
    const state = excluded("2026-12-28");
    expect(state.barred).toEqual([]);
    expect(state.lines.find((l) => l.requirement.id === "staff_exclusion")).toMatchObject({ state: "done", targetName: "Leon Mabry, who left on Dec 28, 2026" });
    expect(state.routeReasons).toContain("Possible match on the OIG exclusion list.");
  });
  it("goes by the day of the decision, not by who works there later", () => {
    const later = { id: "9", name: "New Hire", own: false, leftOn: null };
    const left = PERSIMMON.staff.map((s) => ({ ...s, leftOn: "2026-12-28" }));
    const decision = { decidedOn: "2026-12-28", evidence: { record: file.record } } as never;
    expect(staffLines({ decision }, [...left, later]).map((l) => l.targetName)).toEqual(["Avery Colbert", "Leon Mabry", "Theo Lindgren"]);
  });

  it("asks about a group and its owners, and not for a license a group does not have", () => {
    const asked = monthlyQuestions(COTTONWOOD, null);
    expect([...new Set(asked.map((q) => q.requirementId))].sort()).toEqual(["facility_exclusion", "facility_preclusion", "owner_exclusion", "staff_exclusion"]);
    expect(asked.filter((q) => q.requirementId === "staff_exclusion").map((q) => q.target)).toEqual(["1990000193", "1990000342"]);
    expect(REQUIREMENTS.filter((r) => r.track === "organization" && !isFor(r, COTTONWOOD)).map((r) => r.id)).toEqual(["facility_license", "medicare_agreement", "accreditation"]);
    expect(COTTONWOOD.facilityType).toBe(MEDICAL_GROUP);
  });
  it("asks about the people of today, whoever was there at the full review", () => {
    const review = evaluate(file, DEMO_DATE);
    const today: Organization = { ...PERSIMMON, staff: [{ id: "1990000805", name: "Pat Doe", own: false, leftOn: null }, { id: "1990000813", name: "Sam Roe", own: true, leftOn: null }, { id: "1990000821", name: "Kim Low", own: false, leftOn: "2026-12-01" }] };
    expect(monthlyQuestions(today, review).filter((q) => q.requirementId === "staff_exclusion").map((q) => q.target)).toEqual(["1990000805"]);
  });
  it("still looks at someone who left, when they were found while they worked there", () => {
    const check: SourceCheck = { id: "c", requirementId: "staff_exclusion", target: "1990000177", source: "oig_exclusions", outcome: "answered", answer: { found: false }, checkedOn: DEMO_DATE, method: "automatic", reference: null, checkedBy: null };
    const staff = [{ id: "1990000177", name: "Leon Mabry", own: false, leftOn: "2026-12-20" }, { id: "1990000805", name: "Pat Doe", own: false, leftOn: null }];
    expect(staffLines({ checks: [check], record: { ...file.record, reason: "monitoring" } }, staff).map((l) => l.target)).toEqual(["1990000177"]);
  });
});

it("uses no number that could belong to a real person", () => {
  const numbers = [...Object.values(ROSTERS).flat().map((r) => r.npi), ...readRoster(SAMPLE_LIST, GROUP).rows.map((r) => r.npi)];
  expect(numbers.filter(couldBeReal)).toEqual([]);
});
