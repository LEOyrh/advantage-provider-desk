// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadMemberships, loadRoster, loadStaffAnswers, loadSubjects } from "@/db/load";
import type { DecisionInput } from "@/domain/decide";
import { couldBeReal } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import type { Organization, Outcome, SourceAnswer } from "@/domain/types";
import { DEMO_DATE, PEOPLE, SAMPLE_LIST } from "@/seed/world";
import { loadColleagues } from "@/server/colleagues";
import { createWorkspace } from "@/server/workspace";
import { decideFully } from "./support/decline";

/** Rosters against a real database, and on the pages. From the list a medical group sends to the file it opens and closes. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
/** More people on the made-up exclusion list, whether it answers at all, and whether the answer says anything. */
const list = vi.hoisted(() => ({ names: new Set<string>(), down: false, says: true }));
vi.mock("@/sources", async (load) => {
  const real = await load<typeof import("@/sources")>();
  const ask: typeof real.ask = (question) => {
    const { subject, target, source, requirementId } = question;
    if (source !== "oig_exclusions" || requirementId === "owner_exclusion") return real.ask(question);
    if (list.down) return { outcome: "down" };
    if (!list.says) return { outcome: "answered", answer: {} as SourceAnswer };
    const name = requirementId === "staff_exclusion" && subject.kind === "organization" ? subject.staff.find((s) => s.id === target)!.name : subject.name;
    return list.names.has(name) ? { outcome: "answered", answer: { found: true, matches: [{ name, text: "Listed in Oklahoma." }] } } : real.ask(question);
  };
  return { ...real, ask };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/network",
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const cmd = await import("@/server/commands");
const rosters = await import("@/server/rosters");
const { invite } = await import("@/server/invitations");
const { loadTray } = await import("@/server/notices");
const actions = await import("@/app/actions");

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  // The list answers for the new desk as well.
  Object.assign(list, { names: new Set(), down: false, says: true });
  ws = await createWorkspace(db, null);
  browser.cookies.clear();
  browser.cookies.set("desk_workspace", ws);
});

const as = (id: string, day = DEMO_DATE) => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(`${day}T15:00:00Z`) });
const GROUP = "cottonwood";
async function compare(text = SAMPLE_LIST, whole = true, id = GROUP) {
  const compared = await rosters.compareList(as("nora"), id, text, whole);
  if (!compared.ok) throw new Error(compared.problems.join(" "));
  return compared;
}
const update = async (text = SAMPLE_LIST, { whole = true, looked = true, id = GROUP, day = DEMO_DATE } = {}) =>
  rosters.updateRoster(as("nora", day), id, { text, whole, looked, mark: (await compare(text, whole, id)).mark });
const ok = (result: { ok: boolean }) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const current = async (id = GROUP) => (await loadRoster(db, ws, id)).filter((l) => l.endedOn === null);
const staff = async (id = GROUP) => ((await loadSubjects(db, ws)).get(id) as Organization).staff;
const HEAD = "NPI,Name,Title,Location,Role,Directory";
const without = (name: string) =>
  SAMPLE_LIST.split("\n")
    .filter((row) => !row.includes(name))
    .join("\n");

describe("taking a list over", () => {
  it("changes nothing by comparing", async () => {
    const before = await current();
    const { comparison } = await compare();
    expect(comparison).toMatchObject({ added: [{ name: "Jordan Teague" }, { name: "Carla Dunmore" }], left: [{ name: "Colleen Rusk", locationId: "okmulgee" }, { name: "Peter Amadi" }], changed: [], same: 6, look: [] });
    expect(await current()).toEqual(before);
  });

  it("ends the old lines, starts the new ones and says so in the log", async () => {
    ok(await update());
    expect((await current()).map((l) => `${l.name} ${l.locationId}`).sort()).toEqual([
      "Alice Fenwick riverside", "Carla Dunmore okmulgee", "Colleen Rusk riverside", "Joel Marsh okmulgee", "Jordan Teague okmulgee", "Marisol Vega riverside", "Owen Tillery muskogee", "Quinn Halloran riverside",
    ]);
    const amadi = (await loadRoster(db, ws, GROUP)).find((l) => l.name === "Peter Amadi")!;
    expect(amadi).toMatchObject({ endedOn: DEMO_DATE, endedWhy: "left" });
    const line = (await loadAudit(db, ws)).find((e) => e.action === "roster")!;
    expect(line.summary).toBe("Updated the roster of Cottonwood Bend Medical Group: 2 new, 2 left. New: Jordan Teague (Okmulgee Community Clinic), Carla Dunmore (Okmulgee Community Clinic). Left: Colleen Rusk (Okmulgee Community Clinic), Peter Amadi (Okmulgee Community Clinic).");
  });

  it("keeps the old line when something about it changes", async () => {
    ok(await update(`${HEAD}\n1990000193,Marisol Vega-Ortiz,RN,Riverside Family Clinic,supervised,no`, { whole: false }));
    const lines = (await loadRoster(db, ws, GROUP)).filter((l) => l.npi === "1990000193");
    expect(lines).toMatchObject([{ name: "Marisol Vega", endedWhy: "changed" }, { name: "Marisol Vega-Ortiz", startedOn: "2022-05-16", endedOn: null }]);
    expect(await staff()).toContainEqual({ id: "1990000193", name: "Marisol Vega-Ortiz", own: false, excluded: false, confirmedOn: null, clearedOn: null, leftOn: null });
  });

  it("refuses when the roster is another one than the one that was compared", async () => {
    const { mark } = await compare();
    ok(await update(`${HEAD}\n1990000805,Pat Doe,RN,Riverside Family Clinic,supervised,no`, { whole: false }));
    expect(await rosters.updateRoster(as("nora"), GROUP, { text: SAMPLE_LIST, whole: true, looked: true, mark })).toEqual({ ok: false, error: "The roster has changed since you compared. Compare again." });
  });
  it("refuses a list that says other things than the one that was compared", async () => {
    const { mark } = await compare();
    const other = SAMPLE_LIST.replace("Dunmore, Carla", "Dunmore, Clara");
    expect(await rosters.updateRoster(as("nora"), GROUP, { text: other, whole: true, looked: true, mark })).toMatchObject({ ok: false, error: expect.stringContaining("Compare again") });
  });
  it("refuses without somebody having looked at the notes, and keeps what they looked at", async () => {
    const text = `${HEAD}\n1990000110,Colleen Hale,NP,Riverside Family Clinic,independent,yes`;
    expect(await update(text, { whole: false, looked: false })).toMatchObject({ ok: false, error: expect.stringContaining("Review the notes first") });
    ok(await update(text, { whole: false }));
    const [{ detail }] = await db.query<{ detail: unknown }>("select detail from credentialing.audit_event where workspace_id = $1 and action = 'roster'", [ws]);
    expect(detail).toMatchObject({ lookedAt: ["NPI 1990000110 belongs to Colleen Rusk here, and the list says Colleen Hale."] });
  });
  it("compares the names with the rosters of everybody else as well", async () => {
    const { comparison } = await compare(`${HEAD}\n1990000193,Pat Doe,RN,Persimmon Creek outpatient surgery,supervised,no\n1990000850,Marisol Vega,RN,Persimmon Creek outpatient surgery,supervised,no`, false, "persimmon");
    expect(comparison.look).toEqual([
      "NPI 1990000193 is Marisol Vega on the roster at Cottonwood Bend Medical Group, and the list says Pat Doe.",
      "Marisol Vega is on the roster at Cottonwood Bend Medical Group with NPI 1990000193. This row says 1990000850. One of the two may be a typing mistake, or these may be two different people.",
    ]);
  });
  it.each([
    ["the number of an organization", "1990000144,Carla Dunmore,RN,Riverside Family Clinic,supervised,no", "is the number of Cottonwood Bend Medical Group"],
    ["a physician with a file here, as a nurse", "1990000011,Alice Fenwick,RN,Riverside Family Clinic,supervised,no", "is a physician"],
  ])("refuses %s", async (_, row, says) => {
    const npi = row.startsWith("1990000011") ? (await loadSubjects(db, ws)).get("fenwick")!.npi : "1990000144";
    expect(await rosters.compareList(as("nora"), GROUP, `${HEAD}\n${row.replace(/^\d+/, npi)}`, false)).toEqual({ ok: false, problems: [expect.stringContaining(says)] });
  });
  it("goes by the title on the roster when the list has none", async () => {
    const text = "NPI,Name,Location,Role\n1990000342,Quinn Halloran,Riverside Family Clinic,supervised";
    expect(await rosters.compareList(as("nora"), GROUP, text, false)).toEqual({ ok: false, problems: [expect.stringContaining("Quinn Halloran is a physician")] });
  });
  it("takes over a list as long as it promises", async () => {
    // One number in ten passes the check digit, and could belong to somebody.
    const numbers = Array.from({ length: 600 }, (_, i) => String(1980000000 + i)).filter((npi) => !couldBeReal(npi)).slice(0, 500);
    const many = numbers.map((npi, i) => `${npi},Doctor Number${i},MD,Riverside Family Clinic,independent,yes`);
    ok(await update([HEAD, ...many].join("\n"), { whole: false }));
    expect((await loadTray(as("tessa"))).map((n) => n.says).join()).toContain("added 500 people who have to apply");
  });
  it("refuses a list that changes nothing, or that cannot be read", async () => {
    ok(await update());
    expect(await update()).toEqual({ ok: false, error: "The list matches the roster." });
    expect(await rosters.updateRoster(as("nora"), GROUP, { text: "nonsense", whole: true, looked: true, mark: "" })).toMatchObject({ ok: false });
    expect(await rosters.compareList(as("nora"), "fenwick", SAMPLE_LIST, true)).toEqual({ ok: false, problems: ["This organization was not found."] });
  });
  it.each(PEOPLE.filter((p) => p.role !== "coordinator").map((p) => p.id))("does not let %s compare or change one", async (who) => {
    expect(await rosters.compareList(as(who), GROUP, SAMPLE_LIST, true)).toEqual({ ok: false, problems: ["Your role does not have permission to do this."] });
    expect(await rosters.updateRoster(as(who), GROUP, { text: SAMPLE_LIST, whole: true, looked: true, mark: (await compare()).mark })).toEqual({ ok: false, error: "Your role does not have permission to do this." });
  });
  it("leaves everybody else's desk alone", async () => {
    const other = await createWorkspace(db, null);
    ok(await update());
    expect((await loadRoster(db, other, GROUP)).every((l) => l.endedOn === null)).toBe(true);
    expect(await loadRoster(db, other, GROUP)).toHaveLength(8);
  });
});

describe("somebody on the list is excluded from federal health programs", () => {
  const FILE = `${GROUP}-${DEMO_DATE}`;
  const file = async () => {
    const [found] = await loadFiles(db, ws, FILE);
    return { file: found, state: evaluate(found, DEMO_DATE) };
  };
  const vote: DecisionInput = { outcome: "approved", reason: "The person has left, and the group sent us what it did about it.", grounds: null, reviewInMonths: 12, votesFor: 4, votesAgainst: 0, noConflicts: true, fairnessReviewer: null };
  const signed = async (id: string, input: DecisionInput) => {
    const [f] = await loadFiles(db, ws, id);
    return decideFully(as("osei"), id, { ...input, fingerprint: evidenceHash(evidenceRecord(f, evaluate(f, DEMO_DATE))) });
  };
  const approve = () => signed(FILE, vote);
  const decline = (id: string) => signed(id, { ...vote, outcome: "declined", reviewInMonths: null, votesFor: 0, votesAgainst: 5, grounds: "excluded", fairnessReviewer: "lund" });
  const state = async (id: string) => evaluate((await loadFiles(db, ws, id))[0], DEMO_DATE);
  /** Somebody compares the number for the first open match on a file. */
  const same = async (id: string, outcome = "same_person") => {
    const finding = (await state(id)).findings.find((f) => f.kind === "possible_match" && !f.resolution)!;
    return cmd.settleFinding(as("nora"), id, { findingId: finding.id, fingerprint: finding.fingerprint, outcome, reason: "Compared the number on the list.", identityCheck: "Compared the Social Security number online." } as never);
  };
  const at = async (id: string, name: string) => (await people(id)).find((p) => p.name === name)!;

  it("is found the moment the list is taken over, and bars the group until that person has left", async () => {
    const result = await update();
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("Needs review now: Possible match on the OIG exclusion list. The list has Carla Dunmore.") });
    const { file: opened, state } = await file();
    expect(opened.record).toMatchObject({ reason: "monitoring", subject: { id: GROUP } });
    expect(state.lines.map((l) => l.targetName)).toEqual(["Carla Dunmore"]);
    expect((await loadTray(as("ruth"))).map((n) => n.says)).toContain("There is a new finding about Cottonwood Bend Medical Group from a new roster.");

    const her = async () => (await people(GROUP)).find((p) => p.name === "Carla Dunmore");
    expect(await her()).toMatchObject({ standing: "held", held: { caseId: FILE, confirmed: false } });

    const [finding] = state.findings;
    ok(await cmd.settleFinding(as("nora"), FILE, { findingId: finding.id, fingerprint: finding.fingerprint, outcome: "same_person", reason: "The number on the list is hers.", identityCheck: "Compared the Social Security number in the online search of the inspector general." } as never));
    expect((await file()).state.barred).toEqual(["Carla Dunmore is on the OIG exclusion list, confirmed by Social Security number."]);
    expect(await her()).toMatchObject({ standing: "held", held: { confirmed: true } });
    expect(await approve()).toMatchObject({ ok: false, error: expect.stringContaining("cannot be approved") });

    // The group ends her job and sends a new list.
    ok(await update(without("Dunmore")));
    const after = await file();
    expect(after.state).toMatchObject({ barred: [], stage: "ready", route: "committee" });
    ok(await approve());
    expect((await loadMemberships(db, ws)).find((m) => m.providerId === GROUP)).toMatchObject({ status: "active" });
    // What was signed stays as it was, whoever comes or goes after.
    ok(await update(SAMPLE_LIST, { looked: true }));
    const signed = (await loadFiles(db, ws, FILE))[0];
    expect(stillMatches(signed)).toBe(true);
    expect(evaluate(signed, DEMO_DATE)).toMatchObject({ barred: [], lines: [{ state: "done", targetName: "Carla Dunmore, who left on Dec 28, 2026" }] });
  });

  it("lets someone see members again once the list turns out to mean another person", async () => {
    const mabry = async () => (await people("persimmon")).find((p) => p.name === "Leon Mabry");
    expect(await mabry()).toMatchObject({ standing: "held" });
    const [finding] = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).findings.filter((f) => f.kind === "possible_match");
    ok(await cmd.settleFinding(as("ike"), "persimmon", { findingId: finding.id, fingerprint: finding.fingerprint, outcome: "not_the_same_person", reason: "Born in another year, in another state.", identityCheck: "Compared the Social Security number online." } as never));
    expect(await mabry()).toMatchObject({ standing: "no_review", held: null });
  });

  it("opens a second file when the group takes her back, even on the same day", async () => {
    ok(await update());
    const { state } = await file();
    ok(await cmd.settleFinding(as("nora"), FILE, { findingId: state.findings[0].id, fingerprint: state.findings[0].fingerprint, outcome: "same_person", reason: "The number on the list is hers.", identityCheck: "Compared the Social Security number online." } as never));
    ok(await update(without("Dunmore")));
    ok(await approve());
    expect(await update(SAMPLE_LIST)).toMatchObject({ ok: true, message: expect.stringContaining("Needs review now") });
    expect((await loadFiles(db, ws)).map((f) => f.record.id).filter((id) => id.startsWith(GROUP))).toEqual([FILE, `${FILE}-2`]);
  });

  it("asks about everybody each month whom the plan does not check itself", async () => {
    ok(await update(without("Dunmore")));
    ok(await cmd.runMonthly(as("ruth", "2027-01-27")));
    expect((await loadFiles(db, ws)).some((f) => f.record.subject.id === GROUP)).toBe(false);
    const [run] = (await db.query<{ results: { providerId: string; asked: number }[] }>("select results from credentialing.monitoring_run where workspace_id = $1 order by seq desc limit 1", [ws]))!;
    // The group on two lists, its two owners on one, and six people. Colleen Rusk is in the network, and asked about there.
    expect(run.results.find((r) => r.providerId === GROUP)!.asked).toBe(2 + 2 + 6);
    expect((await loadStaffAnswers(db, ws)).get("1990000193")).toEqual({ name: "Marisol Vega", on: "2027-01-27", found: false });
  });

  it("asks right away about someone whose own application is still open", async () => {
    const { npi } = (await loadSubjects(db, ws)).get("arden")!;
    list.names.add("Samuel Arden");
    expect(await update(`${HEAD}\n${npi},Samuel Arden,MD,Riverside Family Clinic,independent,yes`, { whole: false })).toMatchObject({ ok: true, message: expect.stringContaining("The list has Samuel Arden") });
    expect(await at(GROUP, "Samuel Arden")).toMatchObject({ standing: "held", may: false });
  });
  it("asks again when a number goes to another name", async () => {
    const result = await update(`${HEAD}\n1990000193,Carla Dunmore,RN,Riverside Family Clinic,supervised,no`, { whole: false });
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("The list has Carla Dunmore") });
  });
  it("finds an excluded person again who comes back with a new number", async () => {
    ok(await update());
    ok(await same(FILE));
    const text = SAMPLE_LIST.replace("1990000219", "1990000850");
    expect((await compare(text)).comparison.look).toEqual(["Carla Dunmore is on the roster here with NPI 1990000219. This row says 1990000850. One of the two may be a typing mistake, or these may be two different people."]);
    expect(await update(text)).toMatchObject({ ok: true, message: expect.stringContaining("Needs review now") });
    expect(await at(GROUP, "Carla Dunmore")).toMatchObject({ npi: "1990000850", standing: "held" });
    expect(await approve()).toMatchObject({ ok: false });
  });
  it("lets go of a place the moment someone is taken off who never started", async () => {
    ok(await update(SAMPLE_LIST.replace(/12\/14\/2026$/, "3/1/2027")));
    ok(await same(FILE));
    expect((await file()).state.barred).toHaveLength(1);
    ok(await update(without("Dunmore")));
    expect((await staff()).find((s) => s.name === "Carla Dunmore")!.leftOn).toBe(DEMO_DATE);
    expect((await file()).state.barred).toEqual([]);
  });
  it("looks nobody up for a group that lost its own place in the network", async () => {
    ok(await update());
    ok(await same(FILE));
    ok(await decline(FILE));
    const said = await update(`${HEAD}\n1990000805,Pat Doe,RN,Riverside Family Clinic,supervised,no`, { whole: false });
    expect(said).toMatchObject({ ok: true, message: expect.not.stringContaining("looked up") });
    expect((await loadStaffAnswers(db, ws)).has("1990000805")).toBe(false);
  });
  it("does not take the day a line was corrected for the day someone left", async () => {
    ok(await update(`${HEAD}\n1990000193,Marisol Vega,LPN,Riverside Family Clinic,supervised,no`, { whole: false }));
    await db.query("update credentialing.roster_line set ended_on = '2026-12-01', ended_why = 'left' where workspace_id = $1 and npi = '1990000193' and ended_on is null", [ws]);
    expect((await staff()).find((s) => s.name === "Marisol Vega")!.leftOn).toBe("2026-12-01");
  });

  it("lets nobody new see members while the list does not answer, and says so on the file", async () => {
    list.down = true;
    expect(await update(`${HEAD}\n1990000805,Pat Doe,RN,Riverside Family Clinic,supervised,no`, { whole: false })).toMatchObject({ ok: true, message: expect.stringContaining("did not respond") });
    // The second one finds a file open, and needs a line on it all the same.
    ok(await update(`${HEAD}\n1990000813,Sam Roe,RN,Riverside Family Clinic,supervised,no`, { whole: false }));
    for (const name of ["Pat Doe", "Sam Roe"]) expect(await at(GROUP, name)).toMatchObject({ standing: "no_answer", may: false });
    expect((await state(FILE)).lines.map((l) => [l.targetName, l.state])).toEqual([["Pat Doe", "check"], ["Sam Roe", "check"]]);
    expect(await at(GROUP, "Marisol Vega"), "nobody asked about her today").toMatchObject({ standing: "no_review", may: true });
    list.down = false;
    ok(await cmd.runChecks(as("nora"), FILE, "staff_exclusion:1990000805"));
    expect(await at(GROUP, "Pat Doe")).toMatchObject({ standing: "no_review", may: true });
    expect(await at(GROUP, "Sam Roe")).toMatchObject({ may: false });
  });

  describe("on the file of a doctor", () => {
    /** The monthly check finds Peter Amadi, who is in the network and works at the group. */
    const AMADI = `amadi-${DEMO_DATE}`;
    beforeEach(async () => {
      list.names.add("Peter Amadi").add("Grace Lindqvist");
      ok(await cmd.runMonthly(as("ruth")));
    });
    it("keeps them away from members wherever they work, before anybody has compared the number", async () => {
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "held", may: false, held: { caseId: AMADI, line: "exclusion", confirmed: false } });
      expect((await loadFiles(db, ws)).some((f) => f.record.subject.id === GROUP), "a name is not proof").toBe(false);
      ok(await same(AMADI, "not_the_same_person"));
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "in_network", may: true });
    });
    it("goes on keeping them away when the check behind it is too old to decide on", async () => {
      const inMarch = async () => {
        const [subjects, memberships, files] = await Promise.all([loadSubjects(db, ws), loadMemberships(db, ws), loadFiles(db, ws)]);
        return (await loadColleagues(db, ws, "2027-03-15", { subjects, memberships, files })).get(GROUP)!.find((p) => p.name === "Peter Amadi");
      };
      expect(await inMarch()).toMatchObject({ standing: "held", may: false, held: { confirmed: false } });
      ok(await same(AMADI));
      expect(await inMarch()).toMatchObject({ standing: "held", may: false, held: { caseId: AMADI, line: "exclusion", confirmed: true } });
    });
    it("goes on keeping them away when the next answer does not say anything", async () => {
      list.says = false;
      ok(await cmd.runMonthly(as("ruth", "2027-01-28")));
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "held", may: false, held: { confirmed: false } });
      ok(await same(AMADI, "not_the_same_person"));
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "in_network", may: true });
    });
    it("is on the file of a doctor who is applying, when a new roster made us ask", async () => {
      list.names.add("Alice Fenwick");
      ok(await update(`${HEAD}\n1990000011,Alice Fenwick,MD,Riverside Family Clinic,independent,no`, { whole: false }));
      expect(await at(GROUP, "Alice Fenwick")).toMatchObject({ standing: "held", may: false });
      expect(await state("fenwick")).toMatchObject({ findings: [{ kind: "possible_match", detail: expect.stringContaining("during a check for Cottonwood Bend Medical Group") }] });
      ok(await same("fenwick", "not_the_same_person"));
      expect((await state("fenwick")).findings.filter((f) => !f.resolution)).toEqual([]);
    });
    it("goes from the file of one place to every other place they work at", async () => {
      // The group asked about them while they were still applying. Now they are in the network, and nobody asks for them any more.
      await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'old', 'cottonwood', 'monitoring', '2026-12-20', 'nora')", [ws]);
      await db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
         values ($1, 'old', 'old', 'staff_exclusion', '1990000102', 'oig_exclusions', 'answered', '{"found": true, "matches": [{"name": "Peter Amadi", "text": "Tulsa."}]}', '2026-12-20', 'automatic', 'nora')`,
        [ws],
      );
      ok(await update(`${HEAD}\n1990000102,Peter Amadi,MD,Persimmon Creek main hospital,independent,yes`, { whole: false, id: "persimmon" }));
      expect((await state("persimmon")).lines.some((l) => l.targetName === "Peter Amadi")).toBe(false);
      ok(await same("old"));
      expect((await state("persimmon")).lines.find((l) => l.targetName === "Peter Amadi")).toMatchObject({ findings: [{ kind: "possible_match" }] });
      expect((await state("persimmon")).barred).toEqual(["Peter Amadi is on the OIG exclusion list. This was confirmed on another file."]);
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "held", held: { caseId: "old", line: "staff_exclusion:1990000102", confirmed: true } });
    });
    it("goes to every place they work at the moment it is confirmed", async () => {
      ok(await same(AMADI));
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "held", held: { confirmed: true } });
      expect(await state(FILE)).toMatchObject({ barred: ["Peter Amadi is on the OIG exclusion list. This was confirmed on another file."], lines: [{ targetName: "Peter Amadi" }] });
      expect((await loadTray(as("ruth"))).map((n) => n.says)).toContain("There is a new finding about Cottonwood Bend Medical Group from a check on someone who works there.");
      // Nobody can talk it away on the file of the group.
      ok(await same(FILE, "not_the_same_person"));
      expect(await state(FILE)).toMatchObject({ barred: [expect.stringContaining("Peter Amadi")] });
      expect(await approve()).toMatchObject({ ok: false, error: expect.stringContaining("cannot be approved") });
      // It also stays once their own file is closed.
      ok(await decline(AMADI));
      expect(await at(GROUP, "Peter Amadi")).toMatchObject({ standing: "held", held: { caseId: AMADI, confirmed: true } });
      expect((await state(FILE)).barred).toHaveLength(1);
      ok(await update(`${without("Dunmore")}`));
      expect((await state(FILE)).barred).toEqual([]);
    });
    it("goes to no place they left before", async () => {
      ok(await update(without("Amadi")));
      ok(await same(AMADI));
      expect((await loadFiles(db, ws)).filter((f) => f.checks.some((c) => c.target === "1990000102"))).toEqual([]);
    });
    it("rules out a hospital that is still applying", async () => {
      const before = (await state("persimmon")).lines.length;
      ok(await same(`lindqvist-${DEMO_DATE}`));
      expect(await state("persimmon")).toMatchObject({ barred: ["Grace Lindqvist is on the OIG exclusion list. This was confirmed on another file."] });
      expect((await state("persimmon")).lines).toHaveLength(before + 1);
    });
  });

  describe("about a nurse, who never has a file of their own", () => {
    const LATER = "2027-01-28";
    const HIRED = "1990000193,Marisol Vega,RN,Persimmon Creek outpatient surgery,supervised,no";
    const barred = async () => (await state("persimmon")).barred;
    beforeEach(async () => {
      list.names.add("Marisol Vega");
      ok(await cmd.runMonthly(as("ruth")));
      ok(await same(FILE));
      list.names.clear();
      ok(await update(`${HEAD}\n${HIRED}`, { whole: false, id: "persimmon" }));
    });
    it("rules out a hospital that hires them, until the list has nothing on a later day", async () => {
      expect(await barred(), "nothing on the same day proves nothing").toEqual(["Marisol Vega is on the OIG exclusion list. This was confirmed on another file."]);
      expect(await at("persimmon", "Marisol Vega")).toMatchObject({ standing: "held", may: false });
      ok(await cmd.runMonthly(as("ruth", LATER)));
      expect(await barred()).toEqual([]);
      expect((await at("persimmon", "Marisol Vega")).standing).not.toBe("held");
    });
    it("goes on when the list has nothing under another name", async () => {
      ok(await update(`${HEAD}\n1990000193,Marisol Vega-Ortiz,LPN,Riverside Family Clinic,supervised,no`, { whole: false }));
      ok(await cmd.runMonthly(as("ruth", LATER)));
      expect(await barred()).toHaveLength(1);
    });
    it("goes on when it has nothing under the name another place has them by", async () => {
      const answer = (name: string, on: string, found: boolean) => db.query("insert into credentialing.staff_answer (workspace_id, id, npi, name, asked_on, found) values ($1, gen_random_uuid(), '1990000193', $2, $3::date, $4)", [ws, name, on, found]);
      ok(await update(`${HEAD}\n1990000193,Marisol Ortiz,RN,Persimmon Creek outpatient surgery,supervised,no`, { whole: false, id: "persimmon" }));
      // Both names were on the list on the day somebody confirmed the first one.
      await answer("Marisol Ortiz", DEMO_DATE, true);
      await answer("Marisol Ortiz", LATER, false);
      expect(await barred()).toHaveLength(1);
      await answer("Marisol Vega", LATER, false);
      expect(await barred()).toEqual([]);
    });
    it.each([["does not answer", { down: true }], ["gives an answer that does not say", { says: false }]])("goes on when the list %s", async (_, how) => {
      Object.assign(list, how);
      ok(await cmd.runMonthly(as("ruth", LATER)));
      expect(await barred()).toHaveLength(1);
    });
    it("is over for good, also when the list does not answer the next time", async () => {
      ok(await cmd.runMonthly(as("ruth", LATER)));
      list.down = true;
      ok(await cmd.runMonthly(as("ruth", "2027-02-28")));
      expect(await barred()).toEqual([]);
    });
    describe("when the list has the name again after that", () => {
      const AGAIN = "2027-02-28";
      const compare = async (outcome: Outcome) => {
        const line = evaluate((await loadFiles(db, ws, FILE))[0], AGAIN).lines.find((l) => l.targetName === "Marisol Vega")!;
        const { id, fingerprint } = line.findings.find((f) => f.kind === "possible_match" && !f.resolution)!;
        return cmd.settleFinding(as("nora", AGAIN), FILE, { findingId: id, fingerprint, outcome, reason: "Compared it with the application.", identityCheck: "Compared the number online." });
      };
      beforeEach(async () => {
        ok(await cmd.runMonthly(as("ruth", LATER)));
        list.names.add("Marisol Vega");
        ok(await cmd.runMonthly(as("ruth", AGAIN)));
      });
      it("keeps them from members until somebody has compared it again, and rules nobody out before that", async () => {
        expect(await barred()).toEqual([]);
        expect(await at("persimmon", "Marisol Vega")).toMatchObject({ standing: "held", may: false, held: { confirmed: false } });
      });
      it("goes on until then also when the list has lost the name again", async () => {
        list.names.clear();
        ok(await cmd.runMonthly(as("ruth", "2027-03-28")));
        expect(await at("persimmon", "Marisol Vega")).toMatchObject({ standing: "held", may: false, held: { confirmed: false } });
      });
      it("lets them go on when it is somebody else", async () => {
        ok(await compare("not_the_same_person"));
        expect(await barred()).toEqual([]);
        expect((await at("persimmon", "Marisol Vega")).standing).not.toBe("held");
      });
      it("rules out every place that has them when it is them", async () => {
        ok(await compare("same_person"));
        expect(await barred()).toEqual([expect.stringContaining("Marisol Vega is on the OIG exclusion list")]);
        expect(await at("persimmon", "Marisol Vega")).toMatchObject({ standing: "held", held: { confirmed: true } });
      });
    });
    it("lets the committee approve the group that confirmed them, once it is over, and not before", async () => {
      const finish = async (on: string) => {
        const now = async () => evaluate((await loadFiles(db, ws, FILE))[0], on);
        for (const f of (await now()).findings.filter((one) => !one.resolution)) await cmd.settleFinding(as("nora", on), FILE, { findingId: f.id, fingerprint: f.fingerprint, outcome: "not_the_same_person", reason: "Compared it with the application.", identityCheck: "Compared the number online." });
        for (const l of (await now()).lines.filter((one) => one.state === "review")) ok(await cmd.reviewLine(as("nora", on), FILE, l.id, l.fingerprint));
        const [file] = await loadFiles(db, ws, FILE);
        const state = evaluate(file, on);
        return cmd.decide(as("osei", on), FILE, { ...vote, reason: "Nobody who works there is on the list.", fingerprint: evidenceHash(evidenceRecord(file, state)) });
      };
      expect(await finish(DEMO_DATE)).toMatchObject({ ok: false, error: expect.stringContaining("Marisol Vega is on the OIG exclusion list") });
      ok(await cmd.runMonthly(as("ruth", LATER)));
      ok(await finish(LATER));
    });
  });

  it("adds a line to a hospital whose file is open, with the answer on it", async () => {
    const before = (await state("persimmon")).lines.length;
    const said = await update(`${HEAD}\n1990000219,Carla Dunmore,RN,Persimmon Creek outpatient surgery,supervised,no\n1990000805,Pat Doe,RN,Persimmon Creek outpatient surgery,supervised,no`, { whole: false, id: "persimmon" });
    expect(said).toMatchObject({ ok: true, message: expect.stringContaining("The list has Carla Dunmore") });
    const { lines } = await state("persimmon");
    expect(lines).toHaveLength(before + 2);
    expect(lines.find((l) => l.targetName === "Carla Dunmore")).toMatchObject({ state: "settle", findings: [{ kind: "possible_match" }] });
    expect(lines.find((l) => l.targetName === "Pat Doe")).toMatchObject({ state: "review", check: { answer: { found: false } } });
  });

  it("lets the committee approve the hospital once everything is in order, and then its staff may see members", async () => {
    ok(await same("persimmon", "not_the_same_person"));
    for (const line of (await state("persimmon")).lines.filter((l) => l.state === "review")) ok(await cmd.reviewLine(as("ike"), "persimmon", line.id, line.fingerprint));
    expect(await state("persimmon")).toMatchObject({ stage: "ready", barred: [], route: "committee" });
    ok(await signed("persimmon", { ...vote, reason: "Licenses, Medicare agreement and accreditation are in order." }));
    expect((await people("persimmon")).map((p) => [p.name, p.may])).toEqual([["Avery Colbert", false], ["Renata Kessler-Boyd", false], ["Grace Lindqvist", true], ["Lena Hartwell", true], ["Leon Mabry", true], ["Theo Lindgren", true]]);
  });
});

const people = async (id: string) => {
  const [subjects, memberships, files] = await Promise.all([loadSubjects(db, ws), loadMemberships(db, ws), loadFiles(db, ws)]);
  return (await loadColleagues(db, ws, DEMO_DATE, { subjects, memberships, files })).get(id)!;
};

describe("a decision about one person reaches the places they work at", () => {
  it("shows a doctor who lost their place as out, and looks them up for the hospital from then on", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    const id = `hartwell-${DEMO_DATE}`;
    for (const finding of ["license:claremore/not_in_effect", "discipline/board_action"]) {
      const { fingerprint } = evaluate((await loadFiles(db, ws, id))[0], DEMO_DATE).findings.find((f) => f.id === finding)!;
      ok(await cmd.settleFinding(as("nora"), id, { findingId: finding, fingerprint, outcome: "for_committee", reason: "The board says so itself.", identityCheck: "" }));
    }
    const [file] = await loadFiles(db, ws, id);
    const state = evaluate(file, DEMO_DATE);
    expect(state.barred).toEqual([expect.stringContaining("suspended")]);
    ok(
      await decideFully(as("osei"), id, {
        outcome: "declined", reason: "The license is suspended.", grounds: "license", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund",
        fingerprint: evidenceHash(evidenceRecord(file, state)),
      }),
    );
    expect((await people("persimmon")).find((p) => p.name === "Lena Hartwell")).toMatchObject({ standing: "out", may: false });
    expect((await staff("persimmon")).find((s) => s.name === "Lena Hartwell")).toMatchObject({ own: false, excluded: false });
    const hospital = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE);
    expect(hospital.lines.find((l) => l.targetName === "Lena Hartwell")).toMatchObject({ state: "review", check: { answer: { found: false } } });
  });
});

describe("whoever recruits", () => {
  it("gets the people who never applied, with where they work, and nothing about anyone's file", async () => {
    const before = await rosters.loadUninvited(as("tessa"));
    expect(before).toEqual([
      { npi: "1990000334", name: "Avery Colbert", profession: "MD", at: ["Persimmon Creek Hospital"] },
      { npi: "1990000342", name: "Quinn Halloran", profession: "MD", at: ["Cottonwood Bend Medical Group"] },
    ]);
    expect(await rosters.loadUninvited(as("nora"))).toEqual([]);
    ok(await update());
    expect((await rosters.loadUninvited(as("tessa"))).map((p) => p.name)).toEqual(["Avery Colbert", "Jordan Teague", "Quinn Halloran"]);
    expect((await loadTray(as("tessa"))).map((n) => n.says)).toContain("Cottonwood Bend Medical Group added someone who has to apply: Jordan Teague.");
  });
  it("hears nothing when only a start date changes", async () => {
    ok(await update(`${HEAD},Start\n1990000342,Quinn Halloran,MD,Riverside Family Clinic,independent,yes,10/6/2026`, { whole: false }));
    expect((await loadTray(as("tessa"))).filter((n) => n.kind === "roster")).toEqual([]);
  });
  it("hears about someone who needs a review from now on", async () => {
    ok(await update(`${HEAD}\n1990000193,Marisol Vega,NP,Riverside Family Clinic,independent,yes`, { whole: false }));
    expect((await loadTray(as("tessa"))).map((n) => n.says)).toContain("Cottonwood Bend Medical Group added someone who has to apply: Marisol Vega.");
  });
  it("can invite them, and then they are off this list and the roster says so", async () => {
    expect(await invite(as("tessa"), "1990000342")).toMatchObject({ ok: true, name: "Quinn Halloran" });
    expect((await rosters.loadUninvited(as("tessa"))).map((p) => p.name)).toEqual(["Avery Colbert"]);
    expect((await people(GROUP)).find((p) => p.name === "Quinn Halloran")).toMatchObject({ standing: "invited" });
  });
});

describe("the database", () => {
  const add = (change: Record<string, unknown> = {}) => {
    const row = { organization_id: GROUP, npi: "1990000805", name: "Pat Doe", profession: "NP", location_id: "riverside", works_as: "independent", listed: false, ...change };
    return db.query(
      "insert into credentialing.roster_line (workspace_id, id, organization_id, npi, name, profession, location_id, works_as, listed, started_on, added_by) values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, $8, '2026-01-01', 'nora')",
      [ws, row.organization_id, row.npi, row.name, row.profession, row.location_id, row.works_as, row.listed],
    );
  };
  it.each(["MD", "md", "M.D.", "RN, MD", "Physician", "", "RN MD"])('refuses someone supervised whose title is "%s"', (profession) => expect(add({ profession, works_as: "supervised" })).rejects.toThrow("violates check constraint"));
  it("takes supervised staff with a title it knows", async () => {
    await add({ profession: "RN, BSN", works_as: "supervised" });
  });
  it.each([
    ["supervised staff in the directory", { works_as: "supervised", listed: true }, "violates check constraint"],
    ["a resident in the directory", { works_as: "trainee", listed: true }, "violates check constraint"],
    ["the number of an organization", { npi: "1990000136" }, "belongs to an organization"],
    ["hospital staff at a clinic", { works_as: "hospital" }, "only a hospital has hospital staff"],
    ["a roster for a doctor", { organization_id: "fenwick" }, "only an organization has a roster"],
    ["a place the organization does not have", { location_id: "bristow" }, "violates foreign key constraint"],
    ["the same person twice at one place", { npi: "1990000193" }, "one_line_at_a_time"],
  ])("refuses %s", (_, change, says) => expect(add(change)).rejects.toThrow(says));

  it("lets a line end once, and nothing else happen to it", async () => {
    await add();
    const run = (what: string) => db.query(`${what} where workspace_id = $1 and npi = '1990000805'`, [ws]);
    await expect(run("update credentialing.roster_line set name = 'Someone Else'")).rejects.toThrow("can only be ended");
    await expect(run("update credentialing.roster_line set ended_on = '2026-05-05', ended_why = 'left', npi = '1990000813'")).rejects.toThrow("can only be ended");
    await expect(run("delete from credentialing.roster_line")).rejects.toThrow("never removed");
    await run("update credentialing.roster_line set ended_on = '2026-05-05', ended_why = 'left'");
    await expect(run("update credentialing.roster_line set ended_on = '2026-06-06'")).rejects.toThrow("can only be ended");
    await expect(run("update credentialing.roster_line set ended_on = null, ended_why = null")).rejects.toThrow("can only be ended");
  });
  const settle = (id: string, finding: string, on = "persimmon") =>
    db.query(
      `insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, identity_check, resolved_by, resolved_on)
       values ($1, $2, $5, $3, 'f', 'same_person', 'It is the same person.', 'Compared on the OIG verify page.', 'ike', $4::date)`,
      [ws, id, finding, DEMO_DATE, on],
    );
  const decide = (change: Record<string, unknown> = {}) => {
    const row = {
      workspace_id: ws, case_id: "persimmon", outcome: "approved", route: "committee", decided_by: "osei", decided_on: DEMO_DATE, reason: "Everything is in order here.", grounds: null, review_in_months: 12,
      votes_for: 4, votes_against: 0, no_conflicts: true, fairness_reviewer: null, evidence_hash: "x", evidence: { route: "committee", lines: [{ id: "license", state: "done" }] }, ...change,
    };
    return db.query("insert into credentialing.decision overriding user value select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [JSON.stringify([row])]);
  };
  it("does not approve a place while someone works there who is excluded on their own file", async () => {
    const kessler = "1990000037";
    const { npi } = (await loadSubjects(db, ws)).get("kessler")!;
    expect(npi).toMatch(/^19900000/);
    expect(kessler).toHaveLength(10);
    const works = /person from an exclusion list works/;
    await settle("r1", "exclusion/2/possible_match", "kessler");
    await expect(decide()).rejects.toThrow(works);
    const [{ excluded }] = await db.query<{ excluded: boolean }>("select credentialing.excluded_person($1, $2) as excluded", [ws, npi]);
    expect(excluded).toBe(true);
    // Only a later approval of that person ends it, and only their having left ends it for the place.
    const applyAgain = async (askedOn: string) => {
      await db.query("begin");
      await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'back', 'kessler', 'initial', '2027-06-01', 'ike')", [ws]);
      await db.query("insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, source, outcome, answer, checked_on, method, checked_by) values ($1, 'clear', 'back', 'exclusion', 'oig_exclusions', 'answered', '{\"found\": false}', $2::date, 'automatic', 'ike')", [ws, askedOn]);
    };
    await applyAgain(DEMO_DATE);
    await expect(decide({ case_id: "back", decided_on: "2027-07-01" }), "the list was asked on the day somebody confirmed it").rejects.toThrow("on another file");
    await db.query("rollback");
    await applyAgain("2027-06-02");
    await decide({ case_id: "back", decided_on: DEMO_DATE });
    await expect(decide(), "approved the same day").rejects.toThrow(works);
    await db.query("rollback");
    await applyAgain("2027-06-02");
    await decide({ case_id: "back", decided_on: "2027-07-01" });
    await decide({ decided_on: "2027-07-02" });
    await db.query("rollback");
    await db.query("update credentialing.roster_line set ended_on = $2::date, ended_why = 'left' where workspace_id = $1 and npi = $3", [ws, DEMO_DATE, npi]);
    await decide();
  });
  describe("on another file of somebody who was confirmed on an earlier one", () => {
    const anew = (provider: string) => db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'anew', $2, 'initial', '2027-06-01', 'ike')", [ws, provider]);
    const ask = (line: string, on: string, found: boolean) => {
      const [requirement, target = null] = line.split(":");
      return db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
         values ($1, gen_random_uuid(), 'anew', $2, $3, 'oig_exclusions', 'answered', $4::text::jsonb, $5::date, 'automatic', 'ike')`,
        [ws, requirement, target, JSON.stringify({ found }), on],
      );
    };
    const compare = (line: string, on: string) =>
      db.query(
        `insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, identity_check, resolved_by, resolved_on)
         values ($1, gen_random_uuid(), 'anew', $2, 'f', 'not_the_same_person', 'It is somebody else.', 'Compared on the OIG verify page.', 'ike', $3::date)`,
        [ws, `${line}/possible_match`, on],
      );
    const approve = () => decide({ case_id: "anew", decided_on: "2027-07-01" });
    it("takes no approval until somebody has compared again whom the list has now", async () => {
      await settle("r1", "exclusion/2/possible_match", "kessler");
      await anew("kessler");
      await expect(approve(), "nobody has asked").rejects.toThrow("on another file");
      await ask("exclusion", "2027-06-02", true);
      await expect(approve(), "nobody has compared").rejects.toThrow("on another file");
      await compare("exclusion", DEMO_DATE);
      await expect(approve(), "compared on the day it was confirmed").rejects.toThrow("on another file");
      await compare("exclusion", "2027-06-03");
      await approve();
      expect(await db.query("select over_on::text as over from credentialing.confirmed_about($1, (select npi from credentialing.provider where workspace_id = $1 and id = 'kessler'))", [ws]), "and with that it is over").toEqual([{ over: "2027-07-01" }]);
    });
    it("holds an owner against a facility until the list lets them go, also when the new file says nothing about them", async () => {
      await settle("r2", "owner_exclusion:authority/possible_match");
      await anew("persimmon");
      await expect(approve(), "nobody has asked").rejects.toThrow("on another file");
      await ask("owner_exclusion:authority", DEMO_DATE, false);
      await expect(approve()).rejects.toThrow("on another file");
      await ask("owner_exclusion:authority", "2027-06-02", false);
      await approve();
    });
  });
  it("keeps every answer about the people on a roster, and writes down the ones on a file by itself", async () => {
    const answers = () => db.query<{ name: string; on: string; found: boolean | null }>("select name, asked_on::text as on, found from credentialing.staff_answer where workspace_id = $1 and npi = '1990000177' order by seq", [ws]);
    expect(await answers()).toEqual([{ name: "Leon Mabry", on: "2026-12-14", found: true }]);
    await db.query("insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by) values ($1, 'later', 'persimmon', 'staff_exclusion', '1990000177', 'oig_exclusions', 'down', null, '2026-12-28', 'automatic', 'ike')", [ws]);
    expect((await answers()).at(-1)).toEqual({ name: "Leon Mabry", on: "2026-12-28", found: null });
    expect((await loadStaffAnswers(db, ws)).has("1990000177")).toBe(false);
    for (const change of ["update credentialing.staff_answer set found = false", "delete from credentialing.staff_answer"]) await expect(db.query(`${change} where workspace_id = $1`, [ws])).rejects.toThrow();
    await expect(db.query("truncate credentialing.staff_answer")).rejects.toThrow();
  });
  it("approves a place with an excluded person on its file only once the roster says they left", async () => {
    const end = (on: string, where: string) => db.query(`update credentialing.roster_line set ended_on = $2::date, ended_why = 'left' where workspace_id = $1 and npi = '1990000177' and location_id = '${where}'`, [ws, on]);
    const excluded = /exclusion list (works )?cannot be approved/;
    await add({ organization_id: "persimmon", npi: "1990000177", name: "Leon Mabry", profession: "RN", location_id: "coweta", works_as: "hospital" });
    await settle("r1", "staff_exclusion:1990000177/possible_match");
    await expect(decide()).rejects.toThrow(excluded);
    await end(DEMO_DATE, "persimmon");
    await expect(decide(), "still works at the other place").rejects.toThrow(excluded);
    await db.query("begin");
    await end("2027-01-15", "coweta");
    await expect(decide(), "leaves in January").rejects.toThrow(excluded);
    await db.query("rollback");
    await end(DEMO_DATE, "coweta");

    await db.query("begin");
    await settle("r2", "owner_exclusion:authority/possible_match");
    await expect(decide(), "an owner").rejects.toThrow(excluded);
    await db.query("rollback");
    await db.query("begin");
    await settle("r3", "staff_exclusion:1990000805/possible_match");
    await expect(decide(), "nobody the roster knows").rejects.toThrow(excluded);
    await db.query("rollback");
    await decide();
  });
  it("lets go of it all with the desk", async () => {
    await db.query("delete from credentialing.workspace where id = $1", [ws]);
    expect(await db.query("select 1 from credentialing.roster_line where workspace_id = $1", [ws])).toEqual([]);
  });
});

describe("on the pages", () => {
  const PAGES = {
    network: () => import("@/app/(desk)/network/page"),
    profile: () => import("@/app/(desk)/network/[id]/page"),
    roster: () => import("@/app/(desk)/network/[id]/roster/page"),
    invitations: () => import("@/app/(desk)/invitations/page"),
  };
  const page = async (who: string, name: keyof typeof PAGES, id = "") => {
    browser.cookies.set("desk_person", who);
    const { default: Page } = (await PAGES[name]()) as { default: (props: unknown) => Promise<ReactNode> };
    return renderToStaticMarkup(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })).replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ");
  };

  it("counts who may see members at each organization", async () => {
    const text = await page("nora", "network");
    expect(text).toContain("Cottonwood Bend Medical Group Medical group 3 of 7 can see members One person has not applied");
    expect(text).toContain("Persimmon Creek Hospital Hospital 6 people. No one can see members there yet One person has the same name as someone on the exclusion list One person has not applied");
    expect(text).toContain("Cedar Fork Dialysis Center Dialysis facility No roster yet");
  });
  it("shows everybody at a group, and where each one stands", async () => {
    const text = await page("nora", "profile", GROUP);
    expect(text).toContain("A medical group is not reviewed as a facility.");
    expect(text).toMatch(/Quinn Halloran , MD NPI 1990000342 Riverside Family Clinic since Oct 5, 2026 Has not applied/);
    expect(text).toMatch(/Marisol Vega , RN .* No separate review needed Works only under someone's direct supervision\./);
    expect(text).toMatch(/Alice Fenwick , MD .*? Applying Cannot see members until they are approved\./);
    expect(text).toContain("Update the roster");
    ok(await update());
    expect(await page("nora", "profile", GROUP)).toContain("Peter Amadi, Okmulgee Community Clinic, Jun 24, 2024 to Dec 28, 2026. Left.");
  });
  it("does not say that hospital staff may see members while the hospital is still applying", async () => {
    const text = await page("nora", "profile", "persimmon");
    expect(text).toContain("No one can see members here while Persimmon Creek Hospital is not in the network.");
    expect(text).toMatch(/Leon Mabry , MD .*? Same name as someone on the exclusion list Cannot see members until the Social Security number has been compared\. Open the file/);
  });
  it("says that someone is excluded once a coordinator has confirmed it, and no longer that only the name is the same", async () => {
    const line = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).lines.find((l) => l.targetName === "Leon Mabry")!;
    const { id, fingerprint } = line.findings.find((f) => f.kind === "possible_match")!;
    ok(await cmd.settleFinding(as("ike"), "persimmon", { findingId: id, fingerprint, outcome: "same_person", reason: "The number on the list is theirs.", identityCheck: "Compared the Social Security number online." }));
    const text = await page("nora", "network");
    expect(text).toContain("No one can see members there yet One person is excluded from federal health programs One person has not applied");
    expect(text).not.toContain("the same name as someone on the exclusion list");
  });
  it("shows a doctor which rosters they are on", async () => {
    expect(await page("nora", "profile", "kessler")).toMatch(/On the roster of Persimmon Creek Hospital Persimmon Creek main hospital, since Feb 12, 2024/);
  });
  it("offers the update to coordinators, and to nobody else", async () => {
    expect(await page("nora", "roster", GROUP)).toContain("Use the sample list");
    expect(await page("nora", "roster", "persimmon")).not.toContain("Use the sample list");
    expect(await page("ruth", "profile", GROUP)).not.toContain("Update the roster");
    await expect(page("ruth", "roster", GROUP)).rejects.toThrow(`went to /network/${GROUP}`);
    await expect(page("tessa", "roster", GROUP)).rejects.toThrow("went to /invitations");
    await expect(page("nora", "roster", "fenwick")).rejects.toThrow("not found");
  });
  it("puts whoever was never invited in front of whoever recruits", async () => {
    expect(await page("tessa", "invitations")).toMatch(/On a roster but not invited .* Avery Colbert, MD Persimmon Creek Hospital Invite Avery Colbert/);
  });

  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };
  it("goes from the pasted list to the new roster through the forms", async () => {
    const fields = { organizationId: GROUP, text: SAMPLE_LIST, whole: "yes" };
    const compared = await actions.compareList(null, form(fields));
    if (!compared.ok) throw new Error("not compared");
    expect(await actions.takeList(null, form({ ...fields, whole: "no", mark: compared.mark, looked: "" }))).toMatchObject({ ok: false });
    ok((await actions.takeList(null, form({ ...fields, mark: compared.mark, looked: "" })))!);
    expect(await current()).toHaveLength(8);
  });
  it("turns away a form that was changed on the way", async () => {
    expect(await actions.compareList(null, form({ organizationId: GROUP, text: "", whole: "yes" }))).toMatchObject({ ok: false });
    expect(await actions.compareList(null, form({ organizationId: GROUP, text: SAMPLE_LIST, whole: "perhaps" }))).toMatchObject({ ok: false });
    expect(await actions.takeList(null, form({ organizationId: GROUP }))).toMatchObject({ ok: false });
  });
});
