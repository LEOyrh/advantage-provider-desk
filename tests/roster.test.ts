// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { couldBeReal } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { monthlyQuestions } from "@/domain/monitor";
import { MEDICAL_GROUP, REQUIREMENTS, isFor } from "@/domain/policy";
import { colleagues, needsOwnReview, type Around, type Held, type Known, type RosterLine } from "@/domain/roster";
import { CAN_BE_SUPERVISED, MOST_ROWS, compareRoster, contradictions, markOf, readRoster, sumUp, type ListOf, type Row } from "@/domain/roster-list";
import type { CaseFile, Organization, Outcome, SourceAnswer, SourceCheck, Staff } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { COTTONWOOD, DEMO_DATE, PERSIMMON, ROSTERS, SAMPLE_LIST } from "@/seed/world";
import { knownBy } from "@/server/colleagues";
import { doctor, file as fileOf, member } from "./support/world";

/** Reading a list, comparing it, and what the rules make of the people on it. No database. */

const HOSPITAL: ListOf = { hospital: true, places: PERSIMMON.locations, titles: new Map(), today: DEMO_DATE };
const GROUP: ListOf = { ...HOSPITAL, hospital: false, places: COTTONWOOD.locations };
const read = (rows: string, organization: ListOf = GROUP, head = "NPI,Name,Title,Location,Role,Directory,Start") => readRoster(`${head}\n${rows}`, organization);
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
    expect(read("1990000805,Pat Doe", { ...GROUP, places: [{ id: "one", name: "The one" }] }, "NPI,Name").rows[0].locationId).toBe("one");
  });

  it.each([
    ["a number that is too short", "199000080,Pat Doe,NP,Riverside Family Clinic", "an NPI number has 10 digits, and this one has 9"],
    ["a number that can belong to somebody real", "1234567893,Pat Doe,NP,Riverside Family Clinic", "NPI 1234567893 can belong to a real person"],
    ["a row without a number", ",Pat Doe,NP,Riverside Family Clinic", "the NPI number is missing"],
    ["a row without a name", "1990000805,,NP,Riverside Family Clinic", "the name is missing"],
    ["a place we do not know", "1990000805,Pat Doe,NP,Somewhere Else", '"Somewhere Else" is not one of the organization\'s locations'],
    ["no place", "1990000805,Pat Doe,NP,", "the location for Pat Doe is missing"],
    ["a role we do not know", `${PAT},boss`, 'the role "boss" is not recognized'],
    ["a physician listed as supervised, which would skip the review", "1990000805,Pat Doe,MD,Riverside Family Clinic,supervised", "Every physician needs a review"],
    ["hospital staff at a clinic, which would skip it too", `${PAT},hospital,no`, "This is not a hospital"],
    ["a directory column that says maybe", `${PAT},independent,maybe`, 'the directory column says "maybe"'],
    ["a date in words", `${PAT},independent,yes,last spring`, '"last spring" is not a valid date'],
    ["a day that does not exist", `${PAT},independent,yes,2/30/2026`, '"2/30/2026" is not a valid date'],
    ["a Social Security number", "1990000805,Pat Doe 123-45-6789,NP,Riverside Family Clinic", "looks like a Social Security number"],
    ["a start date with the year typed wrong", `${PAT},independent,yes,1/5/2062`, "cannot have started on Jan 5, 2062. Check the year."],
    ["a start date from another century", `${PAT},independent,yes,1/5/1026`, "Check the year."],
    ["supervised staff whom members can find in the directory", `${PAT},supervised,yes`, "Pat Doe is listed in the directory"],
    ["a resident whom members can find in the directory", `${PAT},resident,yes`, "Pat Doe is listed in the directory"],
    ["a number that has another name further up", "1990000813,Kim Low,NP,Okmulgee Community Clinic", "NPI 1990000813 is Kim Low here and Sam Roe in row 2"],
    ["more columns than the first row has", `${PAT},independent,yes,1/5/2026,extra`, "this row has more columns than the first row"],
    ["a cell nobody would fill like this", `1990000805,"${",".repeat(300)}",NP,Riverside Family Clinic`, "more than 200 characters"],
    ["a title that does not fit", `1990000805,Pat Doe,${"x".repeat(41)},Riverside Family Clinic`, "longer than 40 characters"],
  ])("stops at %s, and takes nothing over", (_, row, says) => {
    const { rows, problems } = read(`1990000813,Sam Roe,NP,Riverside Family Clinic\n${row}`);
    expect(rows).toEqual([]);
    expect(problems).toEqual([expect.stringMatching(/^Row 3: /)]);
    expect(problems[0]).toContain(says);
  });

  // The reader wrote these as "supervised", and only "MD" and "DO" were refused.
  it.each(["M.D.", "MD.", "D.O.", "MD, FACP", "MD/PhD", "MD PhD", "Physician", "Surgeon", "Doctor", "MBBS", "", "ＭＤ", "RN, MD", "Physician in training", "DPM", "Nurse or MD", "PhD"])('does not take someone with the title "%s" as supervised', (title) => {
    const { rows, problems } = read(`1990000805,Pat Doe,"${title}",Riverside Family Clinic,supervised,no`);
    expect(rows).toEqual([]);
    expect(problems).toHaveLength(1);
  });
  it.each(["Pat Doe M.D.", "Pat Doe MD PhD", "Doe, Pat, MD, PhD", "Dr. Pat Doe", "DR PAT DOE", "Doe, Pat MD", "pat doe md"])('sees that "%s" is a physician, whatever the title says', (name) => {
    for (const title of ["RN", ""]) expect(read(`1990000805,"${name}",${title},Riverside Family Clinic,supervised,no`).problems).toEqual([expect.stringMatching(/^Row 2: pat doe is a physician\./i)]);
  });
  it("sees it in a second column for the letters, and in the one for the last name", () => {
    expect(read("1990000805,Pat Doe,RN,MD,Riverside Family Clinic,supervised", GROUP, "NPI,Name,Title,Credentials,Location,Role").problems[0]).toContain("is a physician");
    expect(read("1990000805,Pat,Doe MD,RN,Riverside Family Clinic,supervised", GROUP, "NPI,First name,Last name,Title,Location,Role").problems[0]).toContain("is a physician");
  });
  it.each([["RN", "RN"], ["R.N.", "RN"], ["Registered nurse", "RN"], ["APRN-CNP", "APRN, CNP"], ["P.A.-C", "PA-C"], ["RN, BSN", "RN, BSN"], ["Physician assistant", "PA"], ["lpn", "LPN"]])('takes "%s" as supervised, and writes it as %s', (title, profession) => {
    expect(read(`1990000805,Pat Doe,"${title}",Riverside Family Clinic,supervised,no`).rows).toMatchObject([{ worksAs: "supervised", profession }]);
  });
  it.each(["unsupervised", "not supervised", "Independent, no supervision", "works without supervision", "supervisor", "supervising physician", "residential", "hospital owner"])('does not guess what "%s" means', (role) => {
    expect(read(`1990000805,Pat Doe,NP,Riverside Family Clinic,"${role}",no`).problems[0]).toContain(`the role "${role}" is not recognized`);
  });
  it.each(["supervised", "Supervised", "under supervision", "direct supervision", "under direct supervision"])('knows what "%s" means', (role) => {
    expect(read(`${PAT},${role},no`).rows[0].worksAs).toBe("supervised");
  });
  it("goes by the title on the roster when the list has no column for it", () => {
    const list = (title: string) => read("1990000805,Pat Doe,Riverside Family Clinic,supervised", { ...GROUP, titles: new Map([["1990000805", title]]) }, "NPI,Name,Location,Role");
    expect(list("MD").problems[0]).toContain("is a physician");
    expect(list("RN").rows).toMatchObject([{ profession: "RN" }]);
  });

  it.each([
    ["Linh Do", "Linh Do", ""], ["Do, Linh", "Linh Do", ""], ["LINH DO", "LINH DO", ""], ["ANNA MA", "ANNA MA", ""], ["Rahman, Md", "Md Rahman", ""],
    ["Linh Do, DO", "Linh Do", "DO"], ["Linh Do DO", "Linh Do", "DO"], ["DOE, PAT NP", "PAT DOE", "NP"], ["Doe, Pat, M.D., Ph.D.", "Pat Doe", "MD, PHD"], ["Drew Doe", "Drew Doe", ""],
  ])('reads "%s" as %s', (typed, name, profession) => {
    expect(read(`1990000805,"${typed}",,Riverside Family Clinic`).rows).toMatchObject([{ name, profession }]);
  });
  it("leaves a last name alone that is also a title", () => {
    for (const last of ["Do", "DO", "Pa", "MA"]) expect(read(`1990000805,Linh,${last},Riverside Family Clinic`, GROUP, "NPI,First name,Last name,Place").rows).toMatchObject([{ name: `Linh ${last}`, profession: "" }]);
  });

  it("reads a line break and a comma inside quotes as part of the cell", () => {
    const head = "NPI,Name,Title,Location,Note";
    const { rows, unread } = read(`1990000805,Pat Doe,NP,Riverside Family Clinic,"replaces\r\n1990000813,Sam Roe,Riverside Family Clinic,who ""left"""`, GROUP, head);
    expect(rows).toMatchObject([{ name: "Pat Doe" }]);
    expect(unread).toEqual(['"Note"']);
    expect(read('1990000805,"Pat Doe,NP,Riverside Family Clinic,', GROUP, head).problems).toEqual(["A quotation mark is missing its closing mark."]);
    expect(read('1990000805,Pat "Patty" Doe,NP,Riverside Family Clinic,', GROUP, head).rows).toMatchObject([{ name: 'Pat "Patty" Doe' }]);
  });
  it("is quick with a page of anything", () => {
    for (const of of [`a${'"'.repeat(200_000)}`, ' "" '.repeat(100_000), ",".repeat(200_000), "\n".repeat(200_000), "a ".repeat(100_000)]) {
      const start = performance.now();
      read(of);
      expect(performance.now() - start, `${of.slice(0, 6)}`).toBeLessThan(1500);
    }
  });
  it("says which columns nobody reads, and stops when two could be the same one", () => {
    const head = "NPI,Name,Location,Termination date,Status,Empty,";
    expect(read("1990000805,Pat Doe,Riverside Family Clinic,12/1/2026,Terminated,,left", GROUP, head).unread).toEqual(['"Termination date"', '"Status"', "one without a name"]);
    expect(read("1,2,Pat Doe", GROUP, "NPI,NPI Number,Name").problems).toEqual(['"NPI" and "NPI Number" could both be the NPI. Remove the column that is not.']);
    expect(read("1,Riverside,Pat Doe", GROUP, "NPI,Provider name,Name").problems[0]).toContain("could both be the name");
    expect(read("1,Riverside,Pat,Doe", GROUP, "NPI,Provider name,First name,Last name").problems[0]).toContain("another for part of it");
  });
  it("reads a file with the invisible mark that Excel puts in front", () => expect(readRoster(`${String.fromCharCode(0xfeff)}"NPI";"Name";"Place"\r\n1990000805;Pat Doe;Riverside Family Clinic\r\n`, GROUP).rows).toHaveLength(1));

  it("does not repeat a Social Security number, whichever column it is in", () => {
    for (const row of ["1990000805,Pat Doe 123-45-6789,NP,Riverside Family Clinic", "123-45-6789,Pat Doe,NP,Riverside Family Clinic"]) expect(read(row).problems[0]).not.toContain("6789");
  });

  it("asks whether hospital staff are in the directory, because then they need a review", () => {
    expect(read("1990000805,Pat Doe,MD,Persimmon Creek main hospital,hospital,", HOSPITAL).problems[0]).toContain("enter whether Pat Doe is in the directory");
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
  worksAs: "independent", listed: true, startedOn: "2025-01-01", addedOn: "2025-01-01", endedOn: null, endedWhy: null, ...change,
});
const row = (change: Partial<Row> = {}): Row => ({ npi: "1990000805", name: "Pat Doe", profession: "NP", locationId: "riverside", worksAs: "independent", listed: true, startedOn: null, ...change });
const nobody = new Map<string, Known>();
describe("the states somebody has a license for", () => {
  /** A full review with a copy of a license from each of these states. */
  const review = (decidedOn: string, ...states: string[]) => ({
    ...fileOf(doctor, [], { reason: "initial", decision: { outcome: "approved", decidedOn } }),
    documents: states.map((state, i) => ({ id: `d${state}`, kind: "license" as const, title: "License", target: doctor.locations[i].id, body: "", receivedOn: "2026-01-01", requestId: null })),
    readings: states.map((state) => ({ id: `r${state}`, documentId: `d${state}`, field: "license_state", value: state, quote: state, readBy: "ai" as const, reader: "sample", grounded: true })),
  });
  const since = (...files: CaseFile[]) => knownBy([doctor], [member(doctor.id)], files, DEMO_DATE).get(doctor.npi)!.licensedIn;
  it("are the ones where they work, for someone from the old records", () => expect(since()).toEqual({ OK: "2024-01-01" }));
  it("count from the first review that had them, for as long as every later one has them too", () => {
    expect(since(review("2024-01-01", "TX"))).toEqual({ TX: "2024-01-01" });
    expect(since(review("2024-01-01", "TX"), review("2026-08-08", "TX", "OK"))).toEqual({ TX: "2024-01-01", OK: "2026-08-08" });
    expect(since(review("2024-01-01", "TX"), review("2025-05-05", "OK"), review("2026-08-08", "TX"))).toEqual({ TX: "2026-08-08" });
  });
});

const known = (change: Partial<Known> = {}): Known => ({ providerId: "doe", name: "Pat Doe", formerNames: [], profession: "NP", since: null, openCase: null, outSince: null, places: ["riverside"], licensedIn: { OK: "2020-01-01" }, ...change });

describe("what nobody can say yes to", () => {
  it("does not take the number of an organization for a person", () => {
    expect(contradictions([row({ npi: "1990000144" })], nobody, new Map([["1990000144", "Cottonwood Bend Medical Group"]]))).toEqual(["NPI 1990000144 is the number of Cottonwood Bend Medical Group. Pat Doe needs their own number."]);
  });
  it("does not take a physician in our own files for supervised staff", () => {
    const by = (profession: string) => new Map([["1990000805", known({ profession })]]);
    const supervised = row({ worksAs: "supervised", listed: false, profession: "RN" });
    expect(contradictions([supervised], by("MD"), new Map())[0]).toContain("Pat Doe is a physician");
    expect(contradictions([supervised], by("NP"), new Map())).toEqual([]);
    expect(contradictions([row({ profession: "MD" })], by("MD"), new Map())).toEqual([]);
  });
});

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
    expect(compareRoster([line()], [row({ npi: "1990000850" })], true, nobody).look[0]).toBe("Pat Doe is on the roster here with NPI 1990000805. This row says 1990000850. One of the two may be a typing mistake, or these may be two different people.");
    // Also when only changes are sent, after they left, at another organization, in their own file, and twice on one list.
    expect(compareRoster([line()], [row({ npi: "1990000850" })], false, nobody).look[0]).toContain("on the roster here with NPI 1990000805");
    expect(compareRoster([line({ endedOn: "2026-05-05", endedWhy: "left" })], [row({ npi: "1990000850" })], false, nobody).look[0]).toContain("Pat Doe was on the roster here");
    expect(compareRoster([], [row({ npi: "1990000850" })], false, nobody, { others: [{ ...line(), of: "Another Group" }] }).look[0]).toContain("on the roster at Another Group with NPI 1990000805");
    expect(compareRoster([], [row({ npi: "1990000850" })], false, new Map([["1990000805", known()]])).look[0]).toContain("has a file here with NPI 1990000805");
    expect(compareRoster([], [row(), row({ npi: "1990000850" })], false, nobody).look).toHaveLength(2);
  });
  it("asks to look when a number goes to another name", () => {
    const vega = line({ name: "Marisol Vega" });
    expect(compareRoster([vega], [row()], true, nobody).look).toEqual(["NPI 1990000805 is Marisol Vega on the roster here, and the list says Pat Doe."]);
    expect(compareRoster([{ ...vega, endedOn: "2026-05-05", endedWhy: "left" }], [row()], true, nobody).look).toHaveLength(1);
    expect(compareRoster([{ ...vega, endedOn: "2026-05-05", endedWhy: "changed" }, line()], [row()], true, nobody).look, "corrected since").toEqual([]);
    expect(compareRoster([], [row()], true, nobody, { others: [{ ...vega, of: "Another Group" }] }).look).toEqual(["NPI 1990000805 is Marisol Vega on the roster at Another Group, and the list says Pat Doe."]);
    // Two people whose numbers were swapped.
    expect(compareRoster([line(), other], [row({ name: "Sam Roe" }), row({ npi: "1990000813" })], true, nobody).look).toHaveLength(2);
  });
  it("asks to look when a physician is supervised staff from now on", () => {
    const was = line({ profession: "MD" });
    const now = row({ profession: "RN", worksAs: "supervised", listed: false });
    expect(compareRoster([was], [now], true, nobody).look).toEqual(['Pat Doe was MD on the roster here. A physician needs a review, and "supervised" would remove it.']);
    expect(compareRoster([], [now], true, nobody, { others: [{ ...was, of: "Another Group" }] }).look[0]).toContain("was MD on the roster at Another Group");
    expect(compareRoster([line({ profession: "NP" })], [now], true, nobody).look).toEqual([]);
  });
  it("asks to look when a new number is almost the one of someone else", () => {
    const vega = line({ npi: "1990000193", name: "Marisol Vega" });
    for (const npi of ["1990000194", "1990000139"]) expect(compareRoster([vega, other], [row({ npi, name: "Marysol Vegas" })], false, nobody).look).toEqual([`NPI ${npi} of Marysol Vegas is almost the number of Marisol Vega, 1990000193. One of the two may be a typing mistake.`]);
    expect(compareRoster([vega, other], [row({ npi: "1990000194", name: "Marysol Vegas" }), row({ npi: "1990000193", name: "Marisol Vega" })], false, nobody).look, "both are there").toEqual([]);
    expect(compareRoster([vega, other, line()], [row({ npi: "1990000850", name: "Marisol Vega-Ortiz" }), row(), row({ npi: "1990000813", name: "Sam Roe" })], true, nobody).look).toEqual(["Marisol Vega is leaving and Marisol Vega-Ortiz is new. Confirm that they are two different people."]);
  });
  it("asks to look when the only person would be gone, and when there are columns nobody reads", () => {
    expect(compareRoster([line()], [row({ npi: "1990000821", name: "Kim Low" })], true, nobody).look).toEqual(["1 of 1 entries would be removed. Confirm that this is the complete list."]);
    expect(compareRoster([line()], [row()], true, nobody, { unread: ['"Status"', '"Termination date"'] }).look).toEqual(['The list has columns that the app does not use: "Status" and "Termination date". Check whether they say that someone has left.']);
  });
  it("asks to look when most of them would be gone", () => {
    const three = [line(), other, line({ npi: "1990000821", name: "Kim Low" })];
    expect(compareRoster(three, [row()], true, nobody).look).toEqual(["2 of 3 entries would be removed. Confirm that this is the complete list."]);
  });
  it("asks to look when the plan has turned somebody down", () => {
    expect(compareRoster([], [row()], true, new Map([["1990000805", known({ outSince: "2026-05-05" })]])).look[0]).toContain("has not been in the network since May 5, 2026");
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

const around = (change: Partial<Around> = {}): Around => ({
  known: nobody, invited: new Map(), held: new Map(), answers: new Map([["1990000805", { name: "Pat Doe", on: "2026-11-30", found: false }]]),
  places: new Map(COTTONWOOD.locations.map((l) => [l.id, l])), today: DEMO_DATE, ...change,
});
const inNetwork = (change: Partial<Known> = {}) => new Map([["1990000805", known({ since: "2024-01-01", ...change })]]);

describe("where somebody stands", () => {
  const stand = (l: Partial<RosterLine>, k: Partial<Known> | null, invited = false) =>
    colleagues([line(l)], around({ known: k ? new Map([["1990000805", known(k)]]) : nobody, invited: invited ? new Map([["1990000805", "2026-12-01"]]) : new Map() }))[0];
  const exempt = { worksAs: "supervised" as const, listed: false };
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
    expect(stand(l, k, invited)).toMatchObject({ standing, may });
  });
  it("leaves out whoever has left", () => expect(stand({ endedOn: "2026-01-01", endedWhy: "left" }, null)).toBeUndefined());
  it("wants a review when one of two jobs needs it", () => {
    expect(colleagues([line({ ...exempt }), line({ id: "2", locationId: "okmulgee" })], around())[0]).toMatchObject({ standing: "nobody", needsReview: true });
  });
  it("puts whoever needs something first", () => {
    const list = colleagues([line({ worksAs: "trainee", listed: false }), line({ npi: "1990000813", name: "Sam Roe" })], around());
    expect(list.map((p) => p.standing)).toEqual(["nobody", "no_review"]);
  });
  it("lets nobody see members before the exclusion list has answered about them", () => {
    const asked = (answer: { name: string; found: boolean } | null) => colleagues([line(exempt)], around({ answers: new Map(answer ? [["1990000805", { on: "2026-12-28", ...answer }]] : []) }))[0];
    expect(asked(null)).toMatchObject({ standing: "no_answer", may: false, says: "Exclusion check pending" });
    expect(asked({ name: "Kim Low", found: false }), "an answer about the name they had before").toMatchObject({ standing: "no_answer", may: false });
    expect(asked({ name: "PAT DOE", found: false })).toMatchObject({ standing: "no_review", may: true, more: "Works only under someone's direct supervision. Not on the exclusion list on Dec 28, 2026." });
    expect(asked({ name: "Pat Doe", found: true })).toMatchObject({ standing: "no_review", may: true, more: expect.stringContaining("is a different person") });
  });
  it("lets a license reach only the places in its own state", () => {
    const texas = inNetwork({ places: ["elsewhere"], licensedIn: { TX: "2020-01-01" } });
    const [person] = colleagues([line()], around({ known: texas }));
    expect(person).toMatchObject({ standing: "in_network", may: false, lines: [{ not: "Cannot see members here. Their license is from Texas, and this is Oklahoma." }] });
    // The clinic from their own review stays, even with a license from another state. That review weighed it.
    expect(colleagues([line(), line({ id: "2", locationId: "okmulgee" })], around({ known: inNetwork({ licensedIn: { TX: "2020-01-01" } }) }))[0]).toMatchObject({ may: true, lines: [{ not: null }, { not: expect.stringContaining("Texas") }] });
    expect(colleagues([line({ locationId: "okmulgee" })], around({ known: inNetwork() }))[0]).toMatchObject({ may: true, lines: [{ not: null }] });
    expect(colleagues([line({ locationId: "okmulgee" })], around({ known: inNetwork({ licensedIn: {} }) }))[0].lines[0].not).toContain("We do not have a license on file");
  });
  it("lets nobody see members before their first day", () => {
    expect(colleagues([line({ startedOn: "2026-12-29" })], around({ known: inNetwork() }))[0]).toMatchObject({ may: false, lines: [{ not: "Starts on Dec 29, 2026." }] });
    expect(colleagues([line({ startedOn: DEMO_DATE })], around({ known: inNetwork() }))[0].may).toBe(true);
  });
  it.each([false, true])("keeps someone on the exclusion list away from members, whatever else is true of them (confirmed: %s)", (confirmed) => {
    const held = new Map<string, Held>([["1990000805", { caseId: "c", line: "exclusion", confirmed }]]);
    for (const l of [line(exempt), line()]) {
      const [person] = colleagues([l], around({ known: inNetwork(), held }));
      expect(person).toMatchObject({ standing: "held", may: false, says: confirmed ? "Excluded from federal health programs" : "Same name as someone on the exclusion list" });
    }
  });
});

describe("what the rules make of it", () => {
  const { file } = buildCases().find(({ file }) => file.record.id === "persimmon")!;
  const one = (id: string, name: string, change: Partial<Staff> = {}): Staff => ({ id, name, own: false, excluded: false, confirmedOn: null, clearedOn: null, leftOn: null, ...change });
  const staffLines = (change: Partial<typeof file>, staff = PERSIMMON.staff) =>
    evaluate({ ...file, ...change, record: { ...file.record, ...change.record, subject: { ...PERSIMMON, staff } } }, DEMO_DATE).lines.filter((l) => l.requirement.id === "staff_exclusion");

  it("checks everybody at the hospital who is not in the network, and nobody twice", () => {
    expect(PERSIMMON.staff.filter((s) => s.own).map((s) => s.name)).toEqual(["Grace Lindqvist", "Lena Hartwell"]);
    expect(staffLines({}).map((l) => l.targetName)).toEqual(["Avery Colbert", "Leon Mabry", "Renata Kessler-Boyd", "Theo Lindgren"]);
  });
  it("rules out a hospital while someone works there who is excluded on their own file, whatever this file says", () => {
    const barred = (person: Staff) => evaluate({ ...file, record: { ...file.record, subject: { ...PERSIMMON, staff: [person] } } }, DEMO_DATE).barred;
    expect(barred(one("1990000094", "Grace Lindqvist", { excluded: true }))).toEqual(["Grace Lindqvist is on the OIG exclusion list. This was confirmed on another file."]);
    expect(barred(one("1990000094", "Grace Lindqvist", { excluded: true, leftOn: "2027-01-15" }))).toHaveLength(1);
    expect(barred(one("1990000094", "Grace Lindqvist", { excluded: true, leftOn: DEMO_DATE }))).toEqual([]);
    expect(barred(one("1990000094", "Grace Lindqvist"))).toEqual([]);
  });
  describe("a doctor who was confirmed on the file of a place where they work", () => {
    const { file: fenwick } = buildCases().find(({ file }) => file.record.id === "fenwick")!;
    const other = { line: "exclusion", place: "Sample Group" as string | null, on: "2026-12-20", over: null };
    const at = (checkedOn: string, answer: SourceAnswer, elsewhere: typeof other | null = other) => {
      const checks = [...fenwick.checks, { ...fenwick.checks.find((c) => c.requirementId === "exclusion")!, id: "again", checkedOn, answer }];
      return evaluate({ ...fenwick, checks, record: { ...fenwick.record, subject: { ...fenwick.record.subject, confirmed: elsewhere ? [elsewhere] : [] } } }, DEMO_DATE);
    };
    it("cannot be approved on their own, until the list has been asked again on a later day and has nothing", () => {
      const ruledOut = ["Alice Fenwick is on the OIG exclusion list. This was confirmed on the file of Sample Group on Dec 20, 2026."];
      expect(at("2026-12-20", { found: false }).barred, "the same day may have been before it").toEqual(ruledOut);
      expect(at("2026-12-20", { found: false }).lines.find((l) => l.id === "exclusion")).toMatchObject({ state: "check", findings: [{ kind: "out_of_date" }] });
      expect(at("2026-12-21", { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa." }] }).barred).toEqual(ruledOut);
      for (const free of [at("2026-12-21", { found: false }), at("2026-12-20", { found: false }, null)]) expect([free.barred, free.lines.find((l) => l.id === "exclusion")!.findings]).toEqual([[], []]);
    });
    it("can be approved although somebody else with that name stays on the list, once that was compared on a later day", () => {
      const answer = { found: true, matches: [{ name: "Alice Fenwick", text: "Nurse, Reno." }] };
      const compared = (checkedOn: string, outcome?: Outcome, resolvedOn = DEMO_DATE) => {
        const checks = [...fenwick.checks, { ...fenwick.checks.find((c) => c.requirementId === "exclusion")!, id: "again", checkedOn, answer }];
        const one = { ...fenwick, checks, record: { ...fenwick.record, subject: { ...fenwick.record.subject, confirmed: [other] } } };
        const { id: findingId, fingerprint } = evaluate(one, DEMO_DATE).findings.find((f) => f.kind === "possible_match")!;
        const resolutions = outcome ? [{ id: "r", findingId, fingerprint, outcome, reason: "The number is another one.", identityCheck: "Compared it.", resolvedBy: "nora", resolvedOn }] : [];
        const { barred, lines, routeReasons } = evaluate({ ...one, resolutions }, DEMO_DATE);
        const { state, findings } = lines.find((l) => l.id === "exclusion")!;
        return { barred: barred.length, state, kinds: findings.map((f) => f.kind), routeReasons };
      };
      expect(compared("2026-12-21")).toMatchObject({ barred: 1, state: "settle" });
      expect(compared("2026-12-21", "not_the_same_person")).toMatchObject({ barred: 0, state: "done", kinds: ["possible_match"] });
      // Whoever compared it before that day may have been wrong as well.
      expect(compared("2026-12-21", "not_the_same_person", "2026-12-20")).toMatchObject({ barred: 1, state: "settle" });
      // From the same day it proves nothing, and there is a way to ask again.
      expect(compared("2026-12-20", "not_the_same_person")).toMatchObject({ barred: 1, state: "check", kinds: ["possible_match", "out_of_date"] });
      expect(compared("2026-12-20")).toMatchObject({ barred: 1, state: "check", kinds: ["possible_match", "out_of_date"] });
    });
    it("needs every name compared that was there after that day, and none from before it", () => {
      const checked = (checkedOn: string, answer: SourceAnswer) => ({ ...fenwick.checks.find((c) => c.requirementId === "exclusion")!, id: checkedOn, checkedOn, answer });
      const named = (text: string) => ({ found: true, matches: [{ name: "Alice Fenwick", text }] });
      const after = (...checks: SourceCheck[]) => {
        const file = { ...fenwick, checks: [...fenwick.checks, ...checks], record: { ...fenwick.record, subject: { ...fenwick.record.subject, confirmed: [other] } } };
        return evaluate(file, DEMO_DATE).lines.find((l) => l.id === "exclusion")!.findings.map((f) => f.detail);
      };
      expect(after(checked("2026-12-19", named("Tulsa.")), checked("2026-12-22", { found: false })), "the confirmation has answered for this one").toEqual([]);
      expect(after(checked("2026-12-21", named("Reno.")), checked("2026-12-22", { found: false }))).toEqual([
        "The list had Alice Fenwick. Reno. The result from Dec 21, 2026 included this and the result from Dec 22, 2026 does not. A matching name does not confirm identity, so a person has to compare the Social Security number.",
      ]);
      expect(after(checked("2026-12-21", named("Reno.")), checked("2026-12-22", named("Reno, excluded in 2020."))), "an entry that has changed is still on the list").toEqual([
        "The list has Alice Fenwick. Reno, excluded in 2020. A matching name does not confirm identity, so a person has to compare the Social Security number.",
        "The list had Alice Fenwick. Reno. This entry was in the result from Dec 21, 2026. The newest result has a different entry for the same name, and the two can be about different people. A matching name does not confirm identity, so a person has to compare the Social Security number for each entry.",
      ]);
    });
    it("goes for an earlier file of their own as well, and for every other list", () => {
      const own = at("2026-12-20", { found: false }, { ...other, place: null });
      expect(own).toMatchObject({ route: "committee", barred: ["Alice Fenwick is on the OIG exclusion list. This was confirmed on an earlier file for the same provider on Dec 20, 2026."] });
      expect(at("2026-12-21", { found: false }, { ...other, place: null })).toMatchObject({ route: "committee", barred: [] });
      const optedOut = at("2026-12-21", { found: false }, { line: "opt_out", place: null, on: "2026-12-20", over: null });
      expect(optedOut.barred).toEqual(["Alice Fenwick is on the CMS opt-out list. This was confirmed on an earlier file for the same provider on Dec 20, 2026."]);
      expect(optedOut.lines.find((l) => l.id === "opt_out")!.state).toBe("check");
    });
    it("is for the committee, also when everything on their own file is clean by then", () => {
      expect(at("2026-12-21", { found: false })).toMatchObject({ route: "committee", routeReasons: ["A match on the OIG exclusion list was confirmed on the file of Sample Group on Dec 20, 2026."] });
      expect(at("2026-12-21", { found: false }, null).route).toBe("medical_director");
    });
    it("is said once when their own file says it too", () => {
      const own = at("2026-12-21", { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa." }] });
      const [finding] = own.findings.filter((f) => f.kind === "possible_match");
      const checks = [...fenwick.checks, { ...fenwick.checks.find((c) => c.requirementId === "exclusion")!, id: "again", checkedOn: "2026-12-21", answer: { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa." }] } }];
      const settled = { id: "r", findingId: finding.id, fingerprint: finding.fingerprint, outcome: "same_person" as const, reason: "The number is the same.", identityCheck: "Compared it.", resolvedBy: "nora", resolvedOn: DEMO_DATE };
      expect(evaluate({ ...fenwick, checks, resolutions: [settled], record: { ...fenwick.record, subject: { ...fenwick.record.subject, confirmed: [other] } } }, DEMO_DATE).barred).toEqual(["Alice Fenwick is on the OIG exclusion list, confirmed by Social Security number."]);
    });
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
    const later = one("9", "New Hire");
    const left = PERSIMMON.staff.map((s) => ({ ...s, leftOn: "2026-12-28" }));
    const decision = { decidedOn: "2026-12-28", evidence: { record: file.record } } as never;
    expect(staffLines({ decision }, [...left, later]).map((l) => l.targetName)).toEqual(["Avery Colbert", "Leon Mabry", "Renata Kessler-Boyd", "Theo Lindgren"]);
    expect(staffLines({ decision: { decidedOn: "2026-12-28", evidence: {} } as never }, [later]), "signed without a list of staff").toEqual([]);
  });

  it("asks about a group and its owners, and not for a license a group does not have", () => {
    const asked = monthlyQuestions(COTTONWOOD, null);
    expect([...new Set(asked.map((q) => q.requirementId))].sort()).toEqual(["facility_exclusion", "facility_preclusion", "owner_exclusion", "staff_exclusion"]);
    expect(asked.filter((q) => q.requirementId === "staff_exclusion").map((q) => q.target)).toEqual(COTTONWOOD.staff.filter((s) => !["Colleen Rusk", "Peter Amadi"].includes(s.name)).map((s) => s.id));
    expect(REQUIREMENTS.filter((r) => r.track === "organization" && !isFor(r, COTTONWOOD)).map((r) => r.id)).toEqual(["facility_license", "medicare_agreement", "accreditation"]);
    expect(COTTONWOOD.facilityType).toBe(MEDICAL_GROUP);
  });
  it("asks about the people of today, whoever was there at the full review", () => {
    const review = evaluate(file, DEMO_DATE);
    const today: Organization = { ...PERSIMMON, staff: [one("1990000805", "Pat Doe"), one("1990000813", "Sam Roe", { own: true }), one("1990000821", "Kim Low", { leftOn: "2026-12-01" })] };
    expect(monthlyQuestions(today, review).filter((q) => q.requirementId === "staff_exclusion").map((q) => q.target)).toEqual(["1990000805"]);
  });
  it("still looks at someone who left, when they were found while they worked there", () => {
    const check: SourceCheck = { id: "c", requirementId: "staff_exclusion", target: "1990000177", source: "oig_exclusions", outcome: "answered", answer: { found: false }, checkedOn: DEMO_DATE, method: "automatic", reference: null, checkedBy: null };
    const staff = [one("1990000177", "Leon Mabry", { leftOn: "2026-12-20" }), one("1990000805", "Pat Doe")];
    expect(staffLines({ checks: [check], record: { ...file.record, reason: "monitoring" } }, staff).map((l) => l.target)).toEqual(["1990000177"]);
  });
});

it("has the same titles in the database", () => {
  const [, inDatabase] = /profession ~ '\^\(([^)]*)\)\(, \(([^)]*)\)\)\*\$'/.exec(readFileSync("db/migrations/013_roster.sql", "utf8"))!;
  expect(inDatabase.split("|").sort()).toEqual([...CAN_BE_SUPERVISED].sort());
});

it("uses no number that could belong to a real person", () => {
  const numbers = [...Object.values(ROSTERS).flat().map((r) => r.npi), ...readRoster(SAMPLE_LIST, GROUP).rows.map((r) => r.npi)];
  expect(numbers.filter(couldBeReal)).toEqual([]);
});
