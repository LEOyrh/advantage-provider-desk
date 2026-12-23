// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadMemberships, loadRoster, loadSubjects } from "@/db/load";
import type { DecisionInput } from "@/domain/decide";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import type { Organization } from "@/domain/types";
import { DEMO_DATE, PEOPLE, SAMPLE_LIST } from "@/seed/world";
import { createWorkspace } from "@/server/workspace";

/** Rosters against a real database, and on the pages. From the list a medical group sends to the file it opens and closes. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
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
    expect(await staff()).toContainEqual({ id: "1990000193", name: "Marisol Vega-Ortiz", own: false, leftOn: null });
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
  it("refuses without somebody having looked at the notes", async () => {
    const text = `${HEAD}\n1990000110,Colleen Hale,NP,Riverside Family Clinic,independent,yes`;
    expect(await update(text, { whole: false, looked: false })).toMatchObject({ ok: false, error: expect.stringContaining("Look at the notes first") });
    ok(await update(text, { whole: false }));
  });
  it("refuses a list that changes nothing, or that cannot be read", async () => {
    ok(await update());
    expect(await update()).toEqual({ ok: false, error: "The list says the same as the roster." });
    expect(await rosters.updateRoster(as("nora"), GROUP, { text: "nonsense", whole: true, looked: true, mark: "" })).toMatchObject({ ok: false });
    expect(await rosters.compareList(as("nora"), "fenwick", SAMPLE_LIST, true)).toEqual({ ok: false, problems: ["This organization is not here."] });
  });
  it.each(PEOPLE.filter((p) => p.role !== "coordinator").map((p) => p.id))("does not let %s compare or change one", async (who) => {
    expect(await rosters.compareList(as(who), GROUP, SAMPLE_LIST, true)).toEqual({ ok: false, problems: ["Your role cannot do this."] });
    expect(await rosters.updateRoster(as(who), GROUP, { text: SAMPLE_LIST, whole: true, looked: true, mark: (await compare()).mark })).toEqual({ ok: false, error: "Your role cannot do this." });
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
  const approve = async () => {
    const { file: f, state } = await file();
    return cmd.decide(as("osei"), FILE, { ...vote, fingerprint: evidenceHash(evidenceRecord(f, state)) });
  };

  it("is found the moment the list is taken over, and bars the group until that person has left", async () => {
    const result = await update();
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("Look at this now: Possible match on the OIG exclusion list. The list has Carla Dunmore.") });
    const { file: opened, state } = await file();
    expect(opened.record).toMatchObject({ reason: "monitoring", subject: { id: GROUP } });
    expect(state.lines.map((l) => l.targetName)).toEqual(["Carla Dunmore"]);
    expect((await loadTray(as("ruth"))).map((n) => n.says)).toContain("A new roster found something new about Cottonwood Bend Medical Group.");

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
    expect(await update(SAMPLE_LIST)).toMatchObject({ ok: true, message: expect.stringContaining("Look at this now") });
    expect((await loadFiles(db, ws)).map((f) => f.record.id).filter((id) => id.startsWith(GROUP))).toEqual([FILE, `${FILE}-2`]);
  });

  it("asks about the others each month from then on", async () => {
    ok(await update(without("Dunmore")));
    ok(await cmd.runMonthly(as("ruth", "2027-01-27")));
    expect((await loadFiles(db, ws)).some((f) => f.record.subject.id === GROUP)).toBe(false);
    const [run] = (await db.query<{ results: { providerId: string; asked: number }[] }>("select results from credentialing.monitoring_run where workspace_id = $1 order by seq desc limit 1", [ws]))!;
    // The group and its two owners, on two lists and one, and the three people without a file of their own.
    expect(run.results.find((r) => r.providerId === GROUP)!.asked).toBe(2 + 2 + 3);
  });

  it("adds a line to a hospital whose file is open, and asks nothing twice", async () => {
    const before = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).lines.length;
    ok(await update(`${HEAD}\n1990000219,Carla Dunmore,RN,Persimmon Creek outpatient surgery,supervised,no`, { whole: false, id: "persimmon" }));
    const lines = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).lines;
    expect(lines).toHaveLength(before + 1);
    expect(lines.find((l) => l.targetName === "Carla Dunmore")!.state).toBe("check");
  });
});

const people = async (id: string) => {
  const [subjects, memberships, files] = await Promise.all([loadSubjects(db, ws), loadMemberships(db, ws), loadFiles(db, ws)]);
  return (await rosters.loadColleagues(db, ws, DEMO_DATE, { subjects, memberships, files })).get(id)!;
};

describe("a decision about one person reaches the places they work at", () => {
  it("shows a doctor who lost their place as out, and checks them with the hospital's own file", async () => {
    await db.query("update credentialing.membership set status = 'ended', ended_on = $2::date where workspace_id = $1 and provider_id = 'hartwell'", [ws, DEMO_DATE]);
    expect((await people("persimmon")).find((p) => p.name === "Lena Hartwell")).toMatchObject({ standing: "out" });
    expect((await staff("persimmon")).find((s) => s.name === "Lena Hartwell")).toMatchObject({ own: false });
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
    expect((await loadTray(as("tessa"))).map((n) => n.says)).toContain("Cottonwood Bend Medical Group has someone new who has to apply: Jordan Teague.");
  });
  it("can invite them, and then they are off this list and the roster says so", async () => {
    expect(await invite(as("tessa"), "1990000342")).toMatchObject({ ok: true, name: "Quinn Halloran" });
    expect((await rosters.loadUninvited(as("tessa"))).map((p) => p.name)).toEqual(["Avery Colbert"]);
    expect((await people(GROUP)).find((p) => p.name === "Quinn Halloran")).toMatchObject({ standing: "invited" });
  });
});

describe("the database", () => {
  const add = (change: Record<string, unknown> = {}) => {
    const row = { organization_id: GROUP, npi: "1990000805", name: "Pat Doe", profession: "NP", location_id: "riverside", works_as: "independent", ...change };
    return db.query(
      "insert into credentialing.roster_line (workspace_id, id, organization_id, npi, name, profession, location_id, works_as, listed, started_on, added_by) values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true, '2026-01-01', 'nora')",
      [ws, row.organization_id, row.npi, row.name, row.profession, row.location_id, row.works_as],
    );
  };
  it.each([
    ["a physician who is only supervised", { profession: "md", works_as: "supervised" }, "violates check constraint"],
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
  it("approves a place with an excluded person on its file only once the roster says they left", async () => {
    const settle = (id: string, finding: string) =>
      db.query(
        `insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, identity_check, resolved_by, resolved_on)
         values ($1, $2, 'persimmon', $3, 'f', 'same_person', 'It is the same person.', 'Compared on the OIG verify page.', 'ike', $4::date)`,
        [ws, id, finding, DEMO_DATE],
      );
    const decide = () => {
      const row = {
        workspace_id: ws, case_id: "persimmon", outcome: "approved", route: "committee", decided_by: "osei", decided_on: DEMO_DATE, reason: "Everything is in order here.", grounds: null, review_in_months: 12,
        votes_for: 4, votes_against: 0, no_conflicts: true, fairness_reviewer: null, evidence_hash: "x", evidence: { route: "committee", lines: [{ id: "license", state: "done" }] },
      };
      return db.query("insert into credentialing.decision select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [JSON.stringify([row])]);
    };
    const end = (on: string, where: string) => db.query(`update credentialing.roster_line set ended_on = $2::date, ended_why = 'left' where workspace_id = $1 and npi = '1990000177' and location_id = '${where}'`, [ws, on]);
    const excluded = /exclusion list cannot be approved/;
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
    expect(text).toContain("Cottonwood Bend Medical Group Medical group 3 of 7 may see members One has never applied");
    expect(text).toContain("Persimmon Creek Hospital Hospital 6 people. Nobody may see members there yet One name is on the exclusion list One has never applied");
    expect(text).toContain("Cedar Fork Dialysis Center Dialysis facility No roster yet");
  });
  it("shows everybody at a group, and where each one stands", async () => {
    const text = await page("nora", "profile", GROUP);
    expect(text).toContain("A medical group gets no review as a facility.");
    expect(text).toMatch(/Quinn Halloran , MD NPI 1990000342 Riverside Family Clinic since Oct 5, 2026 Has never applied/);
    expect(text).toMatch(/Marisol Vega , RN .* Needs no review of their own Works only under someone's direct supervision\./);
    expect(text).toMatch(/Alice Fenwick , MD .*? Applying Cannot see members before the decision\./);
    expect(text).toContain("Update the roster");
    ok(await update());
    expect(await page("nora", "profile", GROUP)).toContain("Peter Amadi, Okmulgee Community Clinic, Feb 5, 2024 to Dec 28, 2026. Left.");
  });
  it("does not say that hospital staff may see members while the hospital is still applying", async () => {
    const text = await page("nora", "profile", "persimmon");
    expect(text).toContain("Nobody may see members here while Persimmon Creek Hospital is not in the network.");
    expect(text).toMatch(/Leon Mabry , MD .*? Their name is on the exclusion list Cannot see members until somebody has compared the Social Security number\. Open the file/);
  });
  it("shows a doctor which rosters they are on", async () => {
    expect(await page("nora", "profile", "kessler")).toMatch(/On the roster of Persimmon Creek Hospital Persimmon Creek main hospital, since Feb 12, 2024/);
  });
  it("offers the update to coordinators, and to nobody else", async () => {
    expect(await page("nora", "roster", GROUP)).toContain("Use the list they sent for the demo");
    expect(await page("nora", "roster", "persimmon")).not.toContain("Use the list they sent for the demo");
    expect(await page("ruth", "profile", GROUP)).not.toContain("Update the roster");
    await expect(page("ruth", "roster", GROUP)).rejects.toThrow(`went to /network/${GROUP}`);
    await expect(page("tessa", "roster", GROUP)).rejects.toThrow("went to /invitations");
    await expect(page("nora", "roster", "fenwick")).rejects.toThrow("not found");
  });
  it("puts whoever was never invited in front of whoever recruits", async () => {
    expect(await page("tessa", "invitations")).toMatch(/On a roster, never invited .* Avery Colbert, MD Persimmon Creek Hospital Invite Avery Colbert/);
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
