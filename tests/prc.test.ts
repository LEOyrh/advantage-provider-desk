// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFiles } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { entriesOf, type World } from "@/domain/feed";
import { LIST_DAYS, adviseOn, prcRecords, prcRows, type PrcRecord } from "@/domain/prc";
import type { CaseFile, Subject } from "@/domain/types";
import { DEMO_DATE, PEOPLE, SAMPLE_LIST } from "@/seed/world";
import { createWorkspace } from "@/server/workspace";
import { SAME, TODAY, board, doctor, file, group, hospital, license, line, member, named, nobody, said, world } from "./support/world";

/** What a tribal Purchased/Referred Care (PRC) program is told about a provider: the rules, the page and the file. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/feed/prc",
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
const { default: PrcPage } = await import("@/app/(desk)/feed/prc/page");
const { default: FeedPage } = await import("@/app/(desk)/feed/page");
const download = await import("@/app/(desk)/feed/prc/providers.csv/route");

const LICENSE = "The provider file does not say whether the state license was in effect on the day of the care, so look the license up before paying.";
const run = (ranOn: string, hits: string[] = [], providerId = doctor.id) => ({ ranOn, results: [{ providerId, asked: 5, hits }] });
/** Everything the program would get, for one world. */
const told = (w: World, runs = [run("2026-12-20")]) => prcRecords(entriesOf(w), { today: w.today, subjects: w.subjects, moments: w.moments, roster: w.roster, runs });
const ofDana = (files: CaseFile[], runs?: ReturnType<typeof run>[], more: Partial<World> = {}): PrcRecord => told(world({ files, ...more }), runs).find((one) => one.npi === doctor.npi && one.place.id === "a")!;

describe("the exclusion list", () => {
  it("has nobody by that name, on the day it was asked last", () => {
    expect(ofDana([])).toMatchObject({ plan: "in_network", planSince: "2024-01-01", list: "not_listed", exclusions: [], checkedOn: "2026-12-20" });
    expect(ofDana([file(doctor, [said("exclusion", nobody, { on: "2026-12-22" })])]).checkedOn).toBe("2026-12-22");
  });
  it("counts for 30 days, and not a day longer", () => {
    expect(LIST_DAYS).toBe(30);
    expect(ofDana([], [run("2026-11-28")])).toMatchObject({ list: "not_listed" });
    expect(ofDana([], [run("2026-11-27")])).toMatchObject({ list: "too_old", checkedOn: "2026-11-27" });
    expect(ofDana([], [])).toMatchObject({ list: "too_old", checkedOn: null });
  });
  it("has not been asked by a run about somebody else, or by one that found something or got no answer", () => {
    expect(ofDana([], [run("2026-12-20", [], "somebody")]).checkedOn).toBeNull();
    expect(ofDana([], [run("2026-12-20", ["The list did not respond."]), run("2026-12-01")]).checkedOn).toBe("2026-12-01");
    expect(ofDana([file(doctor, [said("exclusion", null, { on: "2026-12-22" })])]).checkedOn).toBe("2026-12-20");
  });
  it("says only that the check is not finished while nobody has compared a name", () => {
    const record = ofDana([file(doctor, [said("exclusion", named("2020-01-01"))])]);
    expect(record).toMatchObject({ plan: "on_hold", list: "unfinished", exclusions: [] });
    expect(adviseOn(record, "2026-12-21")).toMatchObject({ step: "wait" });
    // A name on a list is somebody else most of the time, so the program is not told about it.
    expect(adviseOn(record, "2026-12-21").says).not.toMatch(/name|match/i);
    expect(prcRows([record], TODAY)[0].join()).not.toMatch(/name|match/i);
  });
  it("has the provider once a person has confirmed it, from the first day on the list", () => {
    const record = ofDana([file(doctor, [said("exclusion", named("2026-03-10"))], { settled: SAME })]);
    expect(record).toMatchObject({ plan: "do_not_pay", list: "excluded", exclusions: [{ from: "2026-03-10", to: null }] });
    expect(adviseOn(record, "2026-03-09")).toEqual({ step: "check_first", says: `The provider has been on the exclusion list since Mar 10, 2026. The care was before that day, so the exclusion does not apply to it. ${LICENSE}` });
    for (const day of ["2026-03-10", "2026-12-28"]) expect(adviseOn(record, day)).toMatchObject({ step: "do_not_pay", says: expect.stringContaining("since Mar 10, 2026") });
  });
  it("is not finished while a second name is open, even for care from before the one that was confirmed", () => {
    const record: PrcRecord = { ...ofDana([]), plan: "do_not_pay", planSince: "2026-03-10", list: "excluded", exclusions: [{ from: "2026-03-10", to: null }], isUnfinished: true };
    expect(adviseOn(record, "2026-03-09").step).toBe("wait");
    expect(adviseOn(record, "2026-03-10").step).toBe("do_not_pay");
  });
  it("has them too if it was confirmed at a place where they work", () => {
    const place = file(hospital, [said("staff_exclusion", named("2026-03-10"), { target: doctor.npi })]);
    const clinic: Subject = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, leftOn: null } as never] };
    const w = world({ files: [{ ...place, resolutions: [{ id: "r", findingId: `staff_exclusion:${doctor.npi}/possible_match`, fingerprint: "", sameAs: "", outcome: "same_person", reason: "Compared.", identityCheck: "Compared.", resolvedBy: "nora", resolvedOn: "2026-12-20" }] }], subjects: new Map<string, Subject>([[doctor.id, doctor], [clinic.id, clinic], [group.id, group]]) });
    expect(told(w).find((one) => one.npi === doctor.npi)).toMatchObject({ list: "excluded", exclusions: [{ from: "2026-03-10", to: null }] });
  });
  it("does not have somebody who was ruled out", () => {
    expect(ofDana([file(doctor, [said("exclusion", named("2020-01-01"))], { settled: { "exclusion/possible_match": "not_the_same_person" } })])).toMatchObject({ list: "not_listed", exclusions: [] });
  });
  it("has them again after the plan took them back, also for the days that both times share", () => {
    const first = file(doctor, [said("exclusion", named("2025-02-01"), { on: "2025-03-01" })], { settled: SAME, settledOn: "2025-03-02" });
    const back = file(doctor, [said("exclusion", nobody, { on: "2026-10-01" })], { decision: { outcome: "approved", decidedOn: "2026-10-05" } });
    const second = file(doctor, [said("exclusion", named("2026-09-20"), { on: "2026-11-02" })], { settled: SAME, settledOn: "2026-11-03" });
    const record = ofDana([first, back, second]);
    expect(record).toMatchObject({ list: "excluded", exclusions: [{ from: "2025-02-01", to: "2026-10-05" }, { from: "2026-09-20", to: null }] });
    expect(adviseOn(record, "2026-09-25")).toMatchObject({ step: "do_not_pay", says: expect.stringContaining("since Sep 20, 2026") });
    expect(adviseOn(record, "2026-09-19").step).toBe("check_first");
    expect(prcRows([record], TODAY)[0].slice(7, 10)).toEqual(["excluded", "2026-09-20", ""]);
  });
  it("is still not finished after a decline for another reason, until the list is checked again", () => {
    const declined = file(doctor, [said("exclusion", named("2020-01-01"))], { decision: { outcome: "declined", decidedOn: "2026-12-20" } });
    const memberships = [member("dana", "2024-01-01", "2026-12-20")];
    const record = ofDana([declined], [], { memberships });
    expect(record).toMatchObject({ plan: "out", list: "unfinished", checkedOn: "2026-12-15" });
    // Monthly monitoring doesn't ask about somebody who has left, so the program would wait for nothing.
    expect(adviseOn(record, "2026-12-21")).toMatchObject({ step: "check_first", says: expect.stringContaining("no longer in its network at this location") });
    const again = file(doctor, [said("exclusion", nobody, { on: "2026-12-27" })]);
    expect(ofDana([declined, again], [], { memberships })).toMatchObject({ list: "not_listed", checkedOn: "2026-12-27" });
  });
  it("has somebody outside the network only once a person has confirmed them", () => {
    const nurse = { id: "1990000999", name: "Carla Sample", own: false, excluded: true, confirmedOn: "2026-12-20", clearedOn: null, leftOn: null };
    const clinic: Subject = { ...hospital, locations: [...hospital.locations, ...group.locations], staff: [nurse, { ...nurse, id: "1990000998", name: "Joel Sample", excluded: false }] };
    const roster = [line(clinic.id, "g", { npi: nurse.id, name: nurse.name }), line(clinic.id, "h", { npi: "1990000998", name: "Joel Sample" })];
    const found = file(clinic, [said("staff_exclusion", named("2026-03-10"), { target: nurse.id }), said("staff_exclusion", named("2026-03-10"), { target: "1990000998" })]);
    const confirmed = { ...found, resolutions: [{ id: "r", findingId: `staff_exclusion:${nurse.id}/possible_match`, fingerprint: "", sameAs: "", outcome: "same_person" as const, reason: "Compared.", identityCheck: "Compared.", resolvedBy: "nora", resolvedOn: "2026-12-20" }] };
    const subjects = new Map<string, Subject>([[doctor.id, doctor], [clinic.id, clinic], [group.id, group]]);
    const outside = (files: CaseFile[]) => told(world({ files, subjects, roster })).filter(({ npi }) => npi !== doctor.npi);
    expect(outside([found])).toEqual([]);
    expect(outside([confirmed])).toEqual([{
      npi: nurse.id, name: "Carla Sample", place: { id: "g", name: "Clinic g", city: "Tulsa", state: "OK" }, plan: "do_not_pay", planSince: "2026-03-10",
      list: "excluded", exclusions: [{ from: "2026-03-10", to: null }], isUnfinished: false, checkedOn: "2026-12-15",
    }]);
    // The same goes for a doctor who applied and was never in the network.
    const applied = file(doctor, [said("exclusion", named("2026-03-10"))], { reason: "initial", settled: SAME });
    expect(told(world({ files: [applied], memberships: [] }), [])).toMatchObject(["a", "b"].map((id) => ({ npi: doctor.npi, place: { id }, plan: "do_not_pay", list: "excluded" })));
    const works = world({ files: [applied], memberships: [], roster: [line(hospital.id, "h"), line(group.id, "b")] });
    expect(told(works, []).map(({ npi, name, place: { id }, list }) => [npi, name, id, list])).toEqual(["a", "b", "h"].map((id) => [doctor.npi, doctor.name, id, "excluded"]));
    expect(told(world({ files: [file(doctor, [said("exclusion", nobody)], { reason: "initial" })], memberships: [] }), [])).toEqual([]);
  });
  it("had them until the plan took them back, and only the Inspector General knows the exact day", () => {
    const before = file(doctor, [said("exclusion", named("2025-02-01"), { on: "2025-03-01" })], { settled: SAME, settledOn: "2025-03-02" });
    const after = file(doctor, [said("exclusion", nobody, { on: "2026-10-01" })], { decision: { outcome: "approved", decidedOn: "2026-10-05" } });
    const record = ofDana([before, after]);
    expect(record).toMatchObject({ plan: "in_network", planSince: "2026-10-05", list: "not_listed", exclusions: [{ from: "2025-02-01", to: "2026-10-05" }] });
    expect(adviseOn(record, "2025-01-31").step).toBe("check_first");
    for (const day of ["2025-02-01", "2026-10-04"]) expect(adviseOn(record, day)).toMatchObject({ step: "check_first", says: expect.stringContaining("reinstated") });
    expect(adviseOn(record, "2026-10-05")).toMatchObject({ step: "go_on" });
    expect(prcRows([record], TODAY)[0].slice(7, 10)).toEqual(["not_on_list", "2025-02-01", "2026-10-05"]);
  });
});

describe("a stop that only concerns the health plan", () => {
  it("does not say that the provider is excluded when a list is about Medicare", () => {
    for (const [id, source] of [["preclusion", "cms_preclusion"], ["opt_out", "cms_opt_out"]] as const) {
      const record = ofDana([file(doctor, [said(id, named("2026-03-10"), { source })], { settled: { [`${id}/possible_match`]: "same_person" } })]);
      expect(record).toMatchObject({ plan: "do_not_pay", list: "not_listed", exclusions: [] });
      for (const day of ["2026-03-10", "2026-12-21"]) expect(adviseOn(record, day)).toMatchObject({ step: "check_first", says: expect.stringContaining("only applies to Medicare") });
      expect(adviseOn(record, "2026-03-09")).toMatchObject({ step: "check_first", says: expect.not.stringContaining("Medicare") });
    }
  });
  it("is still told for care from before an exclusion that came later", () => {
    const files = [
      file(doctor, [said("preclusion", named("2025-01-01"), { source: "cms_preclusion" })], { settled: { "preclusion/possible_match": "same_person" } }),
      file(doctor, [said("exclusion", named("2026-03-10"))], { settled: SAME }),
    ];
    const record = ofDana(files);
    expect(record).toMatchObject({ plan: "do_not_pay", planSince: "2025-01-01", list: "excluded" });
    expect(adviseOn(record, "2025-05-01")).toMatchObject({ step: "check_first", says: expect.stringContaining("only applies to Medicare") });
    expect(adviseOn(record, "2024-12-31")).toMatchObject({ step: "check_first", says: expect.stringContaining("The care was before that day") });
    expect(adviseOn(record, "2026-03-10").step).toBe("do_not_pay");
  });
  it("does not call a check unfinished because of a name on a list about Medicare", () => {
    expect(ofDana([file(doctor, [said("preclusion", named("2026-03-10"), { source: "cms_preclusion" })])])).toMatchObject({ plan: "on_hold", list: "not_listed" });
  });
  it("makes the program wait for the plan while bills are on hold, and look up the license for care from before", () => {
    const record = ofDana([file(doctor, [board(license("Suspended"))])]);
    expect(record).toMatchObject({ plan: "on_hold", planSince: "2026-12-15", list: "not_listed" });
    expect(adviseOn(record, "2026-12-15")).toMatchObject({ step: "wait", says: expect.stringContaining("explanation of benefits (EOB)") });
    expect(adviseOn(record, "2026-12-14")).toEqual({ step: "check_first", says: `The provider was not on the exclusion list at the last check on Dec 20, 2026. The health plan has stopped payment for care from Dec 15, 2026 on. The care was before that day. ${LICENSE}` });
    // The reason stays with the plan.
    expect(adviseOn(record, "2026-12-15").says).not.toMatch(/license|suspended/i);
    expect(prcRows([record], TODAY)[0].join()).not.toMatch(/license|suspended/i);
  });
  it("still tells the program about the hold when the last clear result is old", () => {
    const record = ofDana([file(doctor, [board(license("Suspended"))])], [run("2026-11-27"), run("2026-12-15", ["Her license is suspended."])]);
    expect(record).toMatchObject({ plan: "on_hold", list: "too_old", checkedOn: "2026-11-27" });
    expect(adviseOn(record, "2026-12-15")).toMatchObject({ step: "wait", says: expect.stringContaining("holding this provider’s bills") });
    expect(adviseOn(record, "2026-12-14")).toMatchObject({ step: "check_first", says: expect.stringContaining("no clear result") });
  });
  it("does not say Continue once a doctor with a suspended license is out of the network", () => {
    // No federal program pays someone whose license is suspended for the care of an Indian patient (25 U.S.C. 1647a(b)(2)).
    const declined = file(doctor, [board(license("Suspended"))], { decision: { outcome: "declined", decidedOn: "2026-12-20" } });
    const record = ofDana([declined], undefined, { memberships: [member("dana", "2024-01-01", "2026-12-20")] });
    expect(record).toMatchObject({ plan: "out", planSince: "2026-12-20", list: "not_listed" });
    for (const day of ["2026-12-16", "2026-12-20", "2026-12-28"]) {
      const { step, says } = adviseOn(record, day);
      expect(step, day).toBe("check_first");
      expect(says).toContain(LICENSE);
      expect(says).not.toMatch(/suspended/i);
    }
  });
  it("asks for the license on every day the provider was not in the network", () => {
    expect(adviseOn(ofDana([]), "2024-01-01")).toMatchObject({ step: "go_on" });
    expect(adviseOn(ofDana([]), "2023-12-31")).toMatchObject({ step: "check_first", says: expect.stringContaining("only pays this provider for care from Jan 1, 2024 on") });
    const left = ofDana([], undefined, { memberships: [member("dana", "2024-01-01", "2026-06-01")] });
    expect(left.plan).toBe("out");
    for (const day of ["2026-05-31", "2026-06-01"]) expect(adviseOn(left, day)).toMatchObject({ step: "check_first", says: expect.stringContaining("left the health plan’s network at this location on Jun 1, 2026") });
    const old = ofDana([], [run("2026-06-01")], { memberships: [member("dana", "2024-01-01", "2026-06-01")] });
    expect(adviseOn(old, "2026-07-01").says).toBe(`The health plan has no clear result from the exclusion list for the last 30 days. Look the provider up on that list before paying. ${LICENSE}`);
  });
});

it("says Continue only if nothing on record speaks against it, and Do not pay only for days on the list", () => {
  const days = ["2025-01-01", "2025-06-01", "2026-01-01", "2026-06-01"];
  const lists: PrcRecord["exclusions"][] = [[], [{ from: days[0], to: days[2] }], [{ from: days[2], to: null }], [{ from: days[0], to: days[2] }, { from: days[1], to: null }]];
  const seen = new Map<string, number>();
  for (const plan of ["in_network", "on_hold", "do_not_pay", "out"] as const)
    for (const planSince of days)
      for (const exclusions of lists)
        for (const isUnfinished of [false, true])
          for (const isOld of [false, true])
            for (const careOn of ["2024-12-31", ...days, "2026-12-28"]) {
              const running = exclusions.find(({ to }) => to === null);
              const list = running ? "excluded" : isUnfinished ? "unfinished" : isOld ? "too_old" : "not_listed";
              const { step } = adviseOn({ ...ofDana([]), plan, planSince, exclusions, isUnfinished, list }, careOn);
              const isBarred = running !== undefined && careOn >= running.from;
              const against = [
                exclusions.some(({ from, to }) => careOn >= from && (to === null || careOn < to)),
                isUnfinished,
                isOld && !running,
                plan !== "in_network" || careOn < planSince || running !== undefined,
              ];
              const where = JSON.stringify({ plan, planSince, exclusions, isUnfinished, isOld, careOn });
              expect(step === "do_not_pay", where).toBe(isBarred);
              expect(step === "go_on", where).toBe(!against.includes(true));
              seen.set(step, (seen.get(step) ?? 0) + 1);
            }
  expect([...seen.keys()].sort()).toEqual(["check_first", "do_not_pay", "go_on", "wait"]);
});

it("knows nothing about a provider whom the plan has never checked", () => {
  expect(adviseOn(null, "2026-12-21")).toMatchObject({ step: "check_first", says: expect.stringContaining("does not include this provider") });
  const [entry] = entriesOf(world());
  expect(prcRecords([{ ...entry, providerId: null }], { today: TODAY, subjects: world().subjects, moments: [], roster: [], runs: [] })).toEqual([]);
});

describe("in the demo", () => {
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
  const as = (id: string) => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(`${DEMO_DATE}T15:00:00Z`) });
  const text = async (Page: () => Promise<ReactNode>) => renderToStaticMarkup(await Page()).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const claim = async (id: string) => (await text(PrcPage)).split(`${id} `)[1].split("PRC-")[0];
  const get = (headers: Record<string, string> = {}) => download.GET(new Request("https://desk.example/feed/prc/providers.csv", { headers }));
  const logged = () => db.query<{ what: string; summary: string }>("select what, summary from credentialing.access_event where workspace_id = $1 order by seq", [ws]);

  it("gives four sample claims four different answers", async () => {
    expect(await claim("PRC-1001")).toContain("Grace Lindqvist Dec 8, 2026 Continue. The provider was not on the exclusion list at the last check on Nov 30, 2026.");
    expect(await claim("PRC-1002")).toContain("James Calloway Dec 17, 2026 Wait. The health plan has not finished checking");
    expect(await claim("PRC-1003")).toContain("Lena Hartwell Dec 28, 2026 Continue.");
    expect(await claim("PRC-1004")).toContain("Warren Tibbs Dec 3, 2026 Check first. The health plan’s provider file does not include this provider");
  });
  it("stops the claim once a coordinator confirms that James Calloway is the person on the list", async () => {
    const [calloway] = await loadFiles(db, ws, "calloway");
    const finding = evaluate(calloway, DEMO_DATE).findings.find((f) => f.id.startsWith("exclusion") && f.kind === "possible_match")!;
    const settled = await cmd.settleFinding(as("nora"), "calloway", { findingId: finding.id, fingerprint: finding.fingerprint, outcome: "same_person", reason: "Compared the number with the list.", identityCheck: "Compared the Social Security number online." } as never);
    expect(settled).toMatchObject({ ok: true });
    expect(await claim("PRC-1002")).toContain("Do not pay. The provider has been on the exclusion list since Sep 18, 2014.");
    expect(await (await get()).text()).toContain('"1990000053","James Calloway","Heartland Cardiology","Tulsa","OK","do_not_pay","2014-09-18","excluded","2014-09-18",""');
  });
  it("makes the program wait once monthly monitoring finds that Lena Hartwell's license is suspended", async () => {
    expect(await cmd.runMonthly(as("ruth"))).toMatchObject({ ok: true });
    expect(await claim("PRC-1003")).toContain("Wait. The health plan is holding this provider’s bills");
    expect(await claim("PRC-1001")).toContain("not on the exclusion list at the last check on Dec 28, 2026");
  });
  it("has a nurse who was confirmed on a medical group's roster, at the clinic where she works", async () => {
    const GROUP = "cottonwood";
    const compared = await rosters.compareList(as("nora"), GROUP, SAMPLE_LIST, true);
    if (!compared.ok) throw new Error(compared.problems.join(" "));
    expect(await rosters.updateRoster(as("nora"), GROUP, { text: SAMPLE_LIST, whole: true, looked: true, mark: compared.mark })).toMatchObject({ ok: true });
    expect(await (await get()).text()).not.toContain("Carla Dunmore");
    const opened = (await loadFiles(db, ws)).find(({ record, decision }) => record.subject.id === GROUP && !decision)!;
    const [finding] = evaluate(opened, DEMO_DATE).findings;
    expect(await cmd.settleFinding(as("nora"), opened.record.id, { findingId: finding.id, fingerprint: finding.fingerprint, outcome: "same_person", reason: "The number on the list is hers.", identityCheck: "Compared the Social Security number online." } as never)).toMatchObject({ ok: true });
    const rows = (await (await get()).text()).split("\r\n").filter((row) => row.includes("Carla Dunmore"));
    expect(rows).toEqual([expect.stringMatching(/"Carla Dunmore","Okmulgee Community Clinic","Okmulgee","OK","do_not_pay","[-\d]+","excluded","[-\d]+",""/)]);
  });
  it("is linked from the page about the directory and claims", async () => {
    expect(renderToStaticMarkup(await FeedPage())).toContain('href="/feed/prc"');
  });

  it("gives a coordinator the file with every provider and location, and logs it", async () => {
    const response = await get({ "sec-fetch-site": "same-origin" });
    expect(response.headers.get("content-disposition")).toBe(`attachment; filename="prc-providers-${DEMO_DATE}.csv"`);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const lines = (await response.text()).trim().split("\r\n");
    expect(lines[0].replace(/^\uFEFF/, "")).toBe('"npi","provider","location","city","state","plan_status","plan_status_since","exclusion_list","excluded_from","approved_again_on","exclusion_list_checked_on","file_date"');
    const [{ n }] = await db.query<{ n: number }>("select count(distinct (npi, location_id))::int as n from credentialing.network_change where workspace_id = $1", [ws]);
    expect(lines).toHaveLength(n + 1);
    expect(lines).toContain(`"1990000053","James Calloway","Heartland Cardiology","Tulsa","OK","on_hold","2026-12-15","check_not_finished","","","2026-12-15","${DEMO_DATE}"`);
    expect(lines).toContain(`"1990000094","Grace Lindqvist","Heartland Cardiology","Tulsa","OK","in_network","2024-06-04","not_on_list","","","2026-11-30","${DEMO_DATE}"`);
    expect(await logged()).toEqual([{ what: "downloaded", summary: "Downloaded the provider file for PRC." }]);
  });
  it("gives it to nobody else", async () => {
    for (const person of ["brandt", "ruth", "tessa"]) {
      browser.cookies.set("desk_person", person);
      expect((await get()).status).toBe(404);
    }
    expect((await logged()).filter(({ summary }) => summary.startsWith("Tried to download"))).toHaveLength(3);
    browser.cookies.set("desk_person", "brandt");
    expect(await text(PrcPage)).toContain("A coordinator can download the file.");
    browser.cookies.clear();
    expect((await get()).status).toBe(404);
  });
  it("does not start a download for a link on another site, or for a request that only asks about it", async () => {
    expect((await get({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(download.HEAD().status).toBe(405);
    expect(await logged()).toEqual([]);
  });
  it("sends no file if the download cannot be logged", async () => {
    await db.script("alter table credentialing.access_event rename to access_event_away");
    try {
      await expect(get()).rejects.toThrow();
    } finally {
      await db.script("alter table credentialing.access_event_away rename to access_event");
    }
  });
});
