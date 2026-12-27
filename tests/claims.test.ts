// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadChanges, loadFiles, loadLastChanges, loadPlaces } from "@/db/load";
import type { DirectoryRecord } from "@/domain/directory";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { doesAnswer, receive, recordsOf, setAnswers, type ToClaims } from "@/payer/claims";
import { restOfTheNetwork } from "@/seed/network";
import { DEMO_DATE, PEOPLE, SAMPLE_LIST } from "@/seed/world";
import { createWorkspace, deskOf } from "@/server/workspace";
import { decideFully } from "./support/decline";

/** From a signed decision to the directory and the claims system, against a real database, on the pages and at the public address. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/feed",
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
const feed = await import("@/server/feed-commands");
const { applyAgain } = await import("@/server/again");
const { signingAgain } = await import("./support/signing");
const { syncNetworkChanges, FEED, sendChanges } = await import("@/server/feed");
const { directoryFrom, directoryId } = await import("@/server/directory");
const { loadTray, remind } = await import("@/server/notices");
const actions = await import("@/app/actions");
const index = await import("@/app/directory/[id]/index.json/route");
const providers = await import("@/app/directory/[id]/providers.json/route");
const { GET: hourly } = await import("@/app/api/sweep/route");
const { default: FeedPage } = await import("@/app/(desk)/feed/page");
const { default: ProfilePage } = await import("@/app/(desk)/network/[id]/page");
const { default: CasePage } = await import("@/app/(desk)/cases/[id]/page");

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
const ok = (result: { ok: boolean }) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
/** What both systems go by, for one provider. */
const about = async (name: string) =>
  Object.fromEntries((await loadLastChanges(db, ws)).filter((c) => c.entry.name === name).map(({ entry, claims }) => [entry.place.id, [entry.status, entry.since, entry.listed, claims]]));
const inClaims = async (name: string) => Object.fromEntries((await recordsOf(db, ws)).filter((r) => r.name === name).map((r) => [r.placeId, [r.status, r.since]]));
/** The number of the receipt that the claims system gives next. */
const nextReceipt = async () => `CL-${String((await loadChanges(db, ws, 1000)).filter((one) => one.receipt !== null).length + 1).padStart(6, "0")}`;
const count = async () => (await loadChanges(db, ws, 1000)).length;
/** As if a day had gone by on the real clock. */
const later = () => db.query("update credentialing.network_change set try_after = now() - interval '1 second' where workspace_id = $1 and claims = 'waiting'", [ws]);
const settle = async (id: string, findingId: string, outcome: string, identityCheck = "", day = DEMO_DATE) => {
  const { fingerprint } = evaluate((await loadFiles(db, ws, id))[0], day).findings.find((f) => f.id === findingId)!;
  return cmd.settleFinding(as("nora", day), id, { findingId, fingerprint, outcome, reason: "Compared it with what the source has.", identityCheck } as never);
};
const vote = { votesFor: 5, votesAgainst: 0, noConflicts: true };
const yes = { outcome: "approved" as const, reason: "Everything on this file is in order.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: true, fairnessReviewer: null };
const no = { outcome: "declined" as const, reason: "The license is suspended by the board.", grounds: "license" as const, reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund" };
const sign = async (who: string, id: string, input: object, day = DEMO_DATE) => {
  const [file] = await loadFiles(db, ws, id);
  return decideFully(as(who, day), id, { ...yes, ...input, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, day))) });
};
const approveHospital = async () => {
  const match = evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).findings.find((f) => f.kind === "possible_match")!;
  ok(await settle("persimmon", match.id, "not_the_same_person", "Compared the Social Security number online."));
  for (const line of evaluate((await loadFiles(db, ws, "persimmon"))[0], DEMO_DATE).lines.filter((l) => l.state === "review")) ok(await cmd.reviewLine(as("ike"), "persimmon", line.id, line.fingerprint));
  ok(await sign("osei", "persimmon", vote));
};
/** Somebody signs every line that waits for that. */
const review = async (id: string, day: string) => {
  for (const line of evaluate((await loadFiles(db, ws, id))[0], day).lines.filter((l) => l.state === "review")) ok(await cmd.reviewLine(as("nora", day), id, line.id, line.fingerprint));
};
/** What the exclusion list said about someone, on the file of a place where they work or on their own. */
const listed = (caseId: string, target: string | null, on: string, answer: object) =>
  db.query(
    `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
     values ($1, gen_random_uuid(), $2, $3, $4, 'oig_exclusions', 'answered', $5::text::jsonb, $6::date, 'automatic', 'nora')`,
    [ws, caseId, target ? "staff_exclusion" : "exclusion", target, JSON.stringify(answer), on],
  );
/** Three Rivers has no address, and claims has never accepted the medical group that works there. */
const loseStreet = async () => {
  await db.query("delete from credentialing.place_contact where workspace_id = $1 and location_id = 'muskogee'", [ws]);
  await db.query("delete from credentialing.claims_record where workspace_id = $1 and place_id = 'muskogee'", [ws]);
  await db.transaction((tx) => syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`)));
  expect(await sendChanges(db, ws)).toBe(0);
};
const openGroupFile = () => db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'group-file', 'cottonwood', 'monitoring', '2026-12-20', 'nora')", [ws]);
const update = async (text: string, whole = true, day = DEMO_DATE) => {
  const compared = await rosters.compareList(as("nora", day), "cottonwood", text, whole);
  if (!compared.ok) throw new Error(compared.problems.join(" "));
  return rosters.updateRoster(as("nora", day), "cottonwood", { text, whole, looked: true, mark: compared.mark });
};
const HARTWELL = `hartwell-${DEMO_DATE}`;
const declineHartwell = async () => {
  for (const finding of ["license:claremore/not_in_effect", "discipline/board_action"]) ok(await settle(HARTWELL, finding, "for_committee"));
  ok(await sign("osei", HARTWELL, no));
};

describe("a new desk", () => {
  it("has told both systems everything its files say, and nothing is new", async () => {
    const before = await count();
    await db.transaction((tx) => syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`)));
    expect(await count()).toBe(before);
    expect(await sendChanges(db, ws)).toBe(0);
  });
  it("has nothing that claims rejected or is waiting for, and one provider that claims should not have", async () => {
    expect((await loadLastChanges(db, ws)).filter(({ claims }) => claims !== "taken").map(({ entry }) => entry.name)).toEqual([]);
    expect([...(await loadPlaces(db, ws)).values()].filter(({ street }) => street === "").map(({ name }) => name)).toEqual([]);
    expect(await feed.compareClaims(as("nora"))).toEqual([expect.objectContaining({ name: "Warren Tibbs", claims: expect.objectContaining({ status: "in_network", since: "2016-05-02" }), ours: null, onItsWay: false })]);
  });
});

describe("news that comes along with a day", () => {
  it("does not go on the file of somebody else", async () => {
    // The group says that Peter Amadi starts at Riverside on January 5. That day the first thing that happens is on another file.
    await db.query(
      `insert into credentialing.roster_line (workspace_id, id, organization_id, npi, name, profession, location_id, works_as, listed, started_on, added_by)
       values ($1, gen_random_uuid(), 'cottonwood', '1990000102', 'Peter Amadi', 'DO', 'riverside', 'independent', true, '2027-01-05', 'nora')`,
      [ws],
    );
    ok(await sign("brandt", "fenwick", {}, "2027-01-05"));
    const both = (await loadChanges(db, ws, 1000)).filter((one) => one.entry.since === "2027-01-05");
    expect(both.map((one) => [one.entry.name, one.entry.place.id, one.caseId]).sort()).toEqual([["Alice Fenwick", "riverside", "fenwick"], ["Peter Amadi", "riverside", null]]);
  });
});

describe("a signed decision", () => {
  it("puts a new doctor into the directory and into claims, with a receipt", async () => {
    const next = await nextReceipt();
    ok(await sign("brandt", "fenwick", {}));
    expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE, true, "waiting"] });
    expect(await inClaims("Alice Fenwick")).toEqual({});
    expect(await sendChanges(db, ws)).toBe(1);
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE] });
    const [change] = await loadChanges(db, ws, 1);
    expect(change).toMatchObject({ caseId: "fenwick", claims: "taken", receipt: next, tries: 1 });
    expect((await loadAudit(db, ws, "fenwick", 1))[0]).toMatchObject({ actor: "system", action: "told", summary: "One change for the directory and the claims system: Alice Fenwick." });
  });
  it("on a hospital brings in its places, and the doctors of the network who work there", async () => {
    await approveHospital();
    expect(await about("Persimmon Creek Hospital")).toMatchObject({ persimmon: ["in_network", DEMO_DATE, true, "waiting"], coweta: ["in_network", DEMO_DATE, true, "waiting"] });
    expect(await about("Grace Lindqvist")).toMatchObject({ heartland: ["in_network", "2024-06-04", true, "taken"], persimmon: ["in_network", DEMO_DATE, true, "waiting"] });
    expect(await about("Lena Hartwell")).toMatchObject({ coweta: ["in_network", DEMO_DATE, true, "waiting"] });
    // Applying, on the staff, or never asked: none of them is in the network because the hospital is.
    for (const name of ["Renata Kessler-Boyd", "Leon Mabry", "Avery Colbert", "Theo Lindgren"]) expect(await about(name)).toEqual({});
  });
  it("tells nobody about someone who applied and was turned down", async () => {
    const before = await count();
    ok(await sign("osei", "fenwick", { ...no, grounds: "standards" }));
    expect(await count()).toBe(before);
  });
  it("is not in the database when the directory and claims do not hear of the end", async () => {
    const end = "update credentialing.membership set status = 'ended', ended_on = '2026-12-28' where workspace_id = $1 and provider_id = 'amadi'";
    await expect(db.transaction((tx) => tx.query(end, [ws]))).rejects.toThrow("the directory and claims still have this provider in the network");
    await db.transaction(async (tx) => {
      await tx.query(end, [ws]);
      await syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`));
    });
    expect(await about("Peter Amadi")).toMatchObject({ okmulgee: ["out", DEMO_DATE, false, "waiting"] });
  });
  it("starts a new time in the network for someone who comes back", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    await declineHartwell();
    expect(await about("Lena Hartwell")).toMatchObject({ claremore: ["out", DEMO_DATE, false, "waiting"] });
    // They apply again, and this time everything is in order.
    await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'again', 'hartwell', 'monitoring', '2027-05-01', 'nora')", [ws]);
    await db.query("insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by) values ($1, gen_random_uuid(), 'again', 'exclusion', null, 'oig_exclusions', 'answered', '{\"found\": false}', '2027-05-03', 'automatic', 'nora')", [ws]);
    const [file] = await loadFiles(db, ws, "again");
    for (const line of evaluate(file, "2027-05-04").lines.filter((l) => l.state === "review")) ok(await cmd.reviewLine(as("nora", "2027-05-04"), "again", line.id, line.fingerprint));
    ok(await sign("osei", "again", vote, "2027-05-04"));
    expect(await about("Lena Hartwell")).toMatchObject({ claremore: ["in_network", "2027-05-04", true, "waiting"] });
  });
});

describe("what the monthly check finds", () => {
  it("takes a doctor with a suspended license out of the directory, before anybody has decided", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    expect(await about("Lena Hartwell")).toEqual({ claremore: ["on_hold", DEMO_DATE, false, "waiting"] });
    await sendChanges(db, ws);
    expect(await inClaims("Lena Hartwell")).toEqual({ claremore: ["on_hold", DEMO_DATE] });
    await declineHartwell();
    await sendChanges(db, ws);
    expect(await inClaims("Lena Hartwell")).toEqual({ claremore: ["out", DEMO_DATE] });
  });
  it("puts someone back in once the name on the list turns out to be another person", async () => {
    expect(await about("James Calloway")).toMatchObject({ heartland: ["on_hold", "2026-12-15", false, "taken"] });
    const match = evaluate((await loadFiles(db, ws, "calloway"))[0], DEMO_DATE).findings.find((f) => f.kind === "possible_match")!;
    ok(await settle("calloway", match.id, "not_the_same_person", "Compared the Social Security number online."));
    expect(await about("James Calloway")).toMatchObject({ heartland: ["in_network", "2018-02-06", true, "waiting"] });
  });
  it("stops the money from the day on the list when it is the same person", async () => {
    const match = evaluate((await loadFiles(db, ws, "calloway"))[0], DEMO_DATE).findings.find((f) => f.kind === "possible_match")!;
    ok(await settle("calloway", match.id, "same_person", "Compared the Social Security number online."));
    expect(await about("James Calloway")).toMatchObject({ heartland: ["do_not_pay", "2014-09-18", false, "waiting"] });
  });
});

describe("a stop", () => {
  const compared = "Compared the Social Security number online.";
  it("stays when the check behind it is a month old, and through the next monthly check", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "same_person", compared));
    const stopped = { heartland: ["do_not_pay", "2014-09-18", false, "waiting"] };
    expect(await about("James Calloway")).toEqual(stopped);
    await remind(db, ws, new Date("2027-01-15T18:00:00Z"));
    expect(await about("James Calloway")).toEqual(stopped);
    ok(await cmd.runMonthly(as("ruth", "2027-01-20")));
    expect(await about("James Calloway")).toEqual(stopped);
  });
  it("stays for a license too, until the day of the decision", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    await remind(db, ws, new Date("2027-05-15T18:00:00Z"));
    expect(await about("Lena Hartwell")).toEqual({ claremore: ["on_hold", DEMO_DATE, false, "waiting"] });
  });
  it("reaches a hospital where they work on the same license", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    await approveHospital();
    expect(await about("Lena Hartwell")).toEqual({ claremore: ["on_hold", DEMO_DATE, false, "waiting"], coweta: ["on_hold", DEMO_DATE, false, "waiting"] });
  });
  it("needs a second person when somebody looks by hand, and what was seen before the board answered does not count", async () => {
    const see = (by: string, day: string, status: string) =>
      db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, reference, checked_by)
         values ($1, gen_random_uuid(), 'amadi-look', 'license', 'okmulgee', 'ok_medical_board', 'answered', $2::text::jsonb, $3::date, $4, $5, $6)`,
        [ws, JSON.stringify({ found: true, name: "Peter Amadi", number: "OK-1", status, expires: "2029-09-30" }), day, by === "board" ? "automatic" : "by_hand", by === "board" ? null : "Looked at the page of the board.", by === "board" ? null : by],
      );
    const told = async (day: string) => {
      await remind(db, ws, new Date(`${day}T18:00:00Z`));
      return (await about("Peter Amadi")).okmulgee.slice(0, 3);
    };
    const [since] = (await about("Peter Amadi")).okmulgee.slice(1, 2);
    await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'amadi-look', 'amadi', 'monitoring', '2027-01-04', 'nora')", [ws]);
    await see("nora", "2027-01-04", "Suspended");
    await see("board", "2027-01-05", "Active");
    await see("ike", "2027-05-10", "Suspended");
    expect(await told("2027-05-10")).toEqual(["in_network", since, true]);
    await see("nora", "2027-05-12", "Suspended");
    expect(await told("2027-05-12"), "from the day of the second look").toEqual(["on_hold", "2027-05-12", false]);
  });
  describe("that a group's file has a name for, and nobody has compared it", () => {
    const LINE = "staff_exclusion:1990000011/possible_match";
    beforeEach(async () => {
      await openGroupFile();
      await listed("group-file", "1990000011", DEMO_DATE, { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa.", since: "2021-04-20" }] });
    });
    it("is on the file of the doctor too, and nobody can approve them before somebody has compared it", async () => {
      expect(evaluate((await loadFiles(db, ws, "fenwick"))[0], DEMO_DATE)).toMatchObject({
        findings: [{ kind: "possible_match", detail: expect.stringContaining("during a check for Cottonwood Bend Medical Group"), resolution: null }],
      });
      for (const [person, input] of [["brandt", {}], ["osei", vote]] as const) expect(await sign(person, "fenwick", input)).toMatchObject({ ok: false });
      expect(await about("Alice Fenwick")).toEqual({});
      ok(await settle("fenwick", "exclusion/possible_match", "not_the_same_person", compared));
      await review("fenwick", DEMO_DATE);
      ok(await sign("brandt", "fenwick", {}));
      expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE, true, "waiting"] });
    });
    it("lets go when somebody has compared it on the file of the group", async () => {
      ok(await settle("group-file", LINE, "not_the_same_person", compared));
      expect(evaluate((await loadFiles(db, ws, "fenwick"))[0], DEMO_DATE).findings).toEqual([]);
      ok(await sign("brandt", "fenwick", {}));
    });
    it("holds the bills of a doctor who is in the network, from the day the list had it", async () => {
      await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'amadi-look', 'amadi', 'monitoring', '2027-01-04', 'nora')", [ws]);
      await listed("group-file", "1990000102", "2026-12-21", { found: true, matches: [{ name: "Peter Amadi", text: "Reno." }] });
      await listed("amadi-look", null, "2027-01-04", { found: false });
      await remind(db, ws, new Date("2027-01-04T18:00:00Z"));
      expect((await about("Peter Amadi")).okmulgee).toEqual(["on_hold", "2026-12-21", false, "waiting"]);
    });
    it("holds them at once when there is no file of their own, and lets go when somebody has compared it there", async () => {
      const [, since] = (await about("Peter Amadi")).okmulgee;
      await listed("group-file", "1990000102", "2027-01-08", { found: true, matches: [{ name: "Peter Amadi", text: "Reno." }] });
      await remind(db, ws, new Date("2027-01-08T18:00:00Z"));
      expect((await loadFiles(db, ws)).filter((f) => f.record.subject.id === "amadi" && !f.decision)).toEqual([]);
      expect((await about("Peter Amadi")).okmulgee).toEqual(["on_hold", "2027-01-08", true, "waiting"]);
      ok(await settle("group-file", "staff_exclusion:1990000102/possible_match", "not_the_same_person", compared, "2027-01-11"));
      expect((await about("Peter Amadi")).okmulgee).toEqual(["in_network", since, true, "waiting"]);
    });
    it("holds them at once too when it is the file of a place that is still applying", async () => {
      // The hospital has Grace Lindqvist under the name she had before, and asked about her before she was in the network.
      await db.query(
        `insert into credentialing.roster_line (workspace_id, id, organization_id, npi, name, profession, location_id, works_as, listed, started_on, added_by)
         values ($1, gen_random_uuid(), 'persimmon', '1990000094', 'Victor Stroud', 'MD', 'coweta', 'hospital', false, '2026-01-01', 'nora')`,
        [ws],
      );
      await listed("persimmon", "1990000094", "2026-11-20", { found: false });
      const since = (await about("Grace Lindqvist")).heartland[1];
      ok(await cmd.runChecks(as("nora"), "persimmon", "staff_exclusion:1990000094"));
      expect((await about("Grace Lindqvist")).heartland).toEqual(["on_hold", DEMO_DATE, true, "waiting"]);
      // It says on the hospital's file what that did to her.
      expect((await loadChanges(db, ws, 1))[0]).toMatchObject({ caseId: "persimmon", entry: { name: "Grace Lindqvist" } });
      ok(await settle("persimmon", "staff_exclusion:1990000094/possible_match", "not_the_same_person", compared));
      expect((await about("Grace Lindqvist")).heartland.slice(0, 2)).toEqual(["in_network", since]);
    });
    it("keeps a file about something else from being approved, and somebody can compare it there", async () => {
      await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'amadi-look', 'amadi', 'monitoring', $2, 'nora')", [ws, DEMO_DATE]);
      await db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
         values ($1, gen_random_uuid(), 'amadi-look', 'opt_out', null, 'cms_opt_out', 'answered', '{"found":false}', $2, 'automatic', 'nora')`,
        [ws, DEMO_DATE],
      );
      await review("amadi-look", DEMO_DATE);
      const lines = async () => evaluate((await loadFiles(db, ws, "amadi-look"))[0], DEMO_DATE).lines.map((l) => [l.id, l.state]);
      expect(await lines()).toEqual([["opt_out", "done"]]);
      await listed("group-file", "1990000102", DEMO_DATE, { found: true, matches: [{ name: "Peter Amadi", text: "Reno." }] });
      expect(await lines()).toEqual([["exclusion", "check"], ["opt_out", "done"]]);
      expect(await sign("osei", "amadi-look", vote)).toMatchObject({ ok: false });
      ok(await cmd.runChecks(as("nora"), "amadi-look", "exclusion"));
      expect(await lines()).toEqual([["exclusion", "settle"], ["opt_out", "done"]]);
      ok(await settle("amadi-look", "exclusion/possible_match", "not_the_same_person", compared));
      await review("amadi-look", DEMO_DATE);
      ok(await sign("osei", "amadi-look", vote));
      expect((await about("Peter Amadi")).okmulgee[0]).toBe("in_network");
    });
  });
  describe("that a group's file holds about a doctor who is applying", () => {
    beforeEach(async () => {
      await openGroupFile();
      await listed("group-file", "1990000011", "2026-12-20", { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa.", since: "2021-04-20" }] });
      ok(await settle("group-file", "staff_exclusion:1990000011/possible_match", "same_person", compared));
    });
    it("keeps the medical director and the committee from approving them", async () => {
      expect(await sign("brandt", "fenwick", {})).toMatchObject({ ok: false, error: expect.stringContaining("needs a committee decision") });
      expect(await sign("osei", "fenwick", vote)).toMatchObject({ ok: false, error: expect.stringContaining("confirmed on the file of Cottonwood Bend Medical Group") });
      expect(await about("Alice Fenwick")).toEqual({});
    });
    it("keeps the database from taking an approval, until the list has nothing on a later day", async () => {
      const approve = (day: string) =>
        db.query("insert into credentialing.decision overriding user value select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [
          JSON.stringify([{ workspace_id: ws, case_id: "fenwick", outcome: "approved", route: "medical_director", decided_by: "brandt", decided_on: day, reason: "Everything is in order here.", review_in_months: 12, no_conflicts: true, evidence_hash: "x", evidence: { route: "medical_director", lines: [{ id: "license", state: "done" }] } }]),
        ]);
      const ask = (id: string, found: boolean, day: string) =>
        db.query("insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by) values ($1, $2, 'fenwick', 'exclusion', null, 'oig_exclusions', 'answered', $3::text::jsonb, $4::date, 'automatic', 'nora')", [ws, id, JSON.stringify({ found }), day]);
      const refused = /confirmed on an exclusion list on another file/;
      await expect(approve("2027-01-04")).rejects.toThrow(refused);
      await ask("same-day", false, DEMO_DATE);
      await ask("still-there", true, "2027-01-02");
      await expect(approve("2027-01-04")).rejects.toThrow(refused);
      await ask("gone", false, "2027-01-03");
      await approve("2027-01-04");
    });
    it("asks about nobody again whom somebody has compared since, also when the group hears that name after they are back", async () => {
      const namesake = { found: true, matches: [{ name: "Alice Fenwick", text: "Reno." }] };
      const quiet = async (day: string) => {
        ok(await cmd.runMonthly(as("ruth", day)));
        expect((await loadFiles(db, ws)).filter((f) => f.record.subject.id === "fenwick" && !f.decision), day).toEqual([]);
        expect((await about("Alice Fenwick")).riverside.slice(0, 2), day).toEqual(["in_network", "2027-01-06"]);
      };
      await db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
         values ($1, gen_random_uuid(), 'fenwick', 'exclusion', null, 'oig_exclusions', 'answered', $2::text::jsonb, '2027-01-05', 'automatic', 'nora')`,
        [ws, JSON.stringify(namesake)],
      );
      ok(await settle("fenwick", "exclusion/possible_match", "not_the_same_person", compared, "2027-01-05"));
      await review("fenwick", "2027-01-06");
      await listed("group-file", "1990000011", "2027-01-06", namesake);
      ok(await sign("osei", "fenwick", vote, "2027-01-06"));
      expect((await about("Alice Fenwick")).riverside.slice(0, 2)).toEqual(["in_network", "2027-01-06"]);
      await quiet("2027-02-08");
      await listed("group-file", "1990000011", "2027-02-09", namesake);
      await quiet("2027-03-10");
    });
    it("lets them in again once they are off the list, and they are paid from that day", async () => {
      const day = "2027-01-04";
      expect(evaluate((await loadFiles(db, ws, "fenwick"))[0], DEMO_DATE).lines.find((l) => l.id === "exclusion")).toMatchObject({ state: "check", findings: [{ kind: "out_of_date", detail: expect.stringContaining("on the file of Cottonwood Bend Medical Group") }] });
      ok(await cmd.runChecks(as("nora", day), "fenwick", "exclusion"));
      await review("fenwick", day);
      ok(await sign("osei", "fenwick", vote, day));
      expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", day, true, "waiting"] });
      expect((await db.query<{ excluded: boolean }>("select credentialing.excluded_person($1, '1990000011') as excluded", [ws]))[0].excluded).toBe(false);
    });
  });
});

describe("every stop has a way out, and the days in between are not paid", () => {
  const LATER = "2027-01-28";
  const compared = "Compared the Social Security number online.";
  const AMADI = `amadi-${DEMO_DATE}`;
  const onTheList = (name: string, since = "2021-04-20") => ({ found: true, matches: [{ name, text: "Tulsa.", since }] });
  const back = { okmulgee: ["in_network", LATER, true, "waiting"] };
  /** The group's file says that a member of the network, who works there, is on the list. */
  const confirmAmadi = async () => {
    await openGroupFile();
    await listed("group-file", "1990000102", DEMO_DATE, onTheList("Peter Amadi"));
    ok(await settle("group-file", "staff_exclusion:1990000102/possible_match", "same_person", compared));
    expect(await about("Peter Amadi")).toEqual({ okmulgee: ["do_not_pay", "2021-04-20", false, "waiting"] });
  };
  it("for a doctor confirmed at a place where they work: a file of their own opens at once, and the next clean check goes on it", async () => {
    await confirmAmadi();
    const [file] = await loadFiles(db, ws, AMADI);
    expect(evaluate(file, DEMO_DATE)).toMatchObject({ route: "committee", stage: "ready", barred: [expect.stringContaining("confirmed on the file of Cottonwood Bend Medical Group")], lines: [{ id: "exclusion", state: "check" }] });
    expect((await loadAudit(db, ws, AMADI, 5)).map((e) => e.summary).join()).toContain("A decision about their place in the network is needed.");
    expect(await sign("osei", AMADI, vote)).toMatchObject({ ok: false });
    ok(await cmd.runMonthly(as("ruth", LATER)));
    const found = (await loadAudit(db, ws, AMADI)).filter((e) => e.action === "found");
    expect(found.map((e) => e.at.slice(0, 10)), "nobody is told again what the file is about").toEqual([DEMO_DATE]);
    expect(await about("Peter Amadi"), "a clean answer alone ends nothing").toEqual({ okmulgee: ["do_not_pay", "2021-04-20", false, "waiting"] });
    await review(AMADI, LATER);
    ok(await sign("osei", AMADI, vote, LATER));
    expect(await about("Peter Amadi")).toEqual(back);
    // The file of the group still has the old name, and that is answered for. The months after that are quiet.
    for (const day of ["2027-02-28", "2027-03-31"]) {
      ok(await cmd.runMonthly(as("ruth", day)));
      expect((await loadFiles(db, ws)).filter((f) => f.record.subject.id === "amadi" && !f.decision && f.record.reason === "monitoring"), day).toEqual([]);
      expect((await about("Peter Amadi")).okmulgee, day).toEqual(["in_network", LATER, true, expect.any(String)]);
    }
    // If the list has it again there, that is new.
    await listed("group-file", "1990000102", "2027-04-02", onTheList("Peter Amadi"));
    await remind(db, ws, new Date("2027-04-02T18:00:00Z"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["on_hold", "2027-04-02"]);
  });
  it("for a doctor confirmed on their own file: a no, and a new application once they are off the list", async () => {
    ok(await sign("brandt", "fenwick", yes));
    expect((await about("Alice Fenwick")).riverside.slice(0, 2)).toEqual(["in_network", DEMO_DATE]);
    const [HIT, NOTICED, EARLY, BACK] = ["2021-04-20", "2027-01-04", "2027-02-01", "2027-02-22"];
    const stopped = async () => expect((await about("Alice Fenwick")).riverside.slice(0, 3)).toEqual(["do_not_pay", HIT, false]);
    const her = { found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa.", since: HIT }] };
    await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'fenwick-look', 'fenwick', 'monitoring', $2, 'nora')", [ws, NOTICED]);
    await listed("fenwick-look", null, NOTICED, her);
    ok(await settle("fenwick-look", "exclusion/possible_match", "same_person", "Compared the Social Security number online.", NOTICED));
    await stopped();

    // As the applicant. The sample files have no page for her, so she gets one here.
    await db.query("insert into credentialing.person (workspace_id, id, name, role, case_id) values ($1, 'fenwick', 'Alice Fenwick', 'applicant', 'fenwick')", [ws]);
    const again = async (from: string, day: string) => {
      const [file] = await loadFiles(db, ws, from);
      const me = { ...as("nora", day), person: { id: from, name: "Alice Fenwick", role: "applicant" as const, caseId: from } };
      return applyAgain(me, from, await signingAgain(db, ws, file, { typed: { stillRight: "no", changed: "The list has let me go." } }));
    };
    expect(await again("fenwick", NOTICED)).toMatchObject({ ok: false, error: "This provider is already in the network." });
    ok(await sign("osei", "fenwick-look", { ...no, grounds: "excluded" as const, reason: "She is on the federal exclusion list." }, NOTICED));
    await stopped();

    // Too early. Nobody can approve her, whatever the committee thinks of it.
    const early = await again("fenwick", EARLY);
    ok(early);
    const second = (early as { caseId: string }).caseId;
    await listed(second, null, EARLY, her);
    ok(await cmd.runChecks(as("nora", EARLY), second, null));
    ok(await settle(second, "exclusion/possible_match", "same_person", "Compared the Social Security number online.", EARLY));
    await review(second, EARLY);
    expect(await sign("osei", second, vote, EARLY)).toMatchObject({ ok: false });
    ok(await sign("osei", second, { ...no, grounds: "excluded" as const, reason: "She is still on the federal exclusion list." }, EARLY));
    await stopped();

    // The list has let her go. From here on it takes the committee, and nothing before that day is paid.
    const late = await again(second, BACK);
    ok(late);
    const third = (late as { caseId: string }).caseId;
    ok(await cmd.runChecks(as("nora", BACK), third, null));
    ok(await settle(third, "application/changed", "explained", "", BACK));
    await review(third, BACK);
    await stopped();
    expect(await sign("brandt", third, yes, BACK)).toMatchObject({ ok: false });
    ok(await sign("osei", third, vote, BACK));
    expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", BACK, true, "waiting"] });
  });
  it("for one who was confirmed before anybody opened such a file: the monthly check opens it, and only once", async () => {
    await confirmAmadi();
    ok(await sign("osei", AMADI, { ...no, grounds: "excluded" }));
    // They were taken back by a version that did not look at other files.
    await db.query("update credentialing.membership set status = 'active', ended_on = null where workspace_id = $1 and provider_id = 'amadi'", [ws]);
    ok(await cmd.runMonthly(as("ruth", LATER)));
    const [file] = await loadFiles(db, ws, `amadi-${LATER}`);
    expect(evaluate(file, LATER)).toMatchObject({ route: "committee", barred: [], lines: [{ id: "exclusion", state: "review" }] });
    ok(await cmd.runMonthly(as("ruth", "2027-02-28")));
    expect((await loadFiles(db, ws)).filter((f) => f.record.subject.id === "amadi" && !f.decision)).toHaveLength(1);
  });
  it("for one whose own file is open about something else: the list gets a line on it", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    await listed("persimmon", "1990000078", DEMO_DATE, onTheList("Lena Hartwell"));
    ok(await settle("persimmon", "staff_exclusion:1990000078/possible_match", "same_person", compared));
    const [file] = await loadFiles(db, ws, HARTWELL);
    expect(evaluate(file, DEMO_DATE).lines.find((l) => l.id === "exclusion")).toMatchObject({ state: "check", check: { answer: { found: false } } });
    ok(await cmd.runChecks(as("nora", LATER), HARTWELL, "exclusion"));
    expect(evaluate((await loadFiles(db, ws, HARTWELL))[0], LATER).lines.find((l) => l.id === "exclusion")).toMatchObject({ state: "review", findings: [] });
  });
  it("for one with a namesake who stays on the list: somebody compares again on a later day", async () => {
    await confirmAmadi();
    await listed(AMADI, null, LATER, { found: true, matches: [{ name: "Peter Amadi", text: "Reno.", since: "2009-01-01" }] });
    expect(await sign("osei", AMADI, vote, LATER)).toMatchObject({ ok: false });
    ok(await settle(AMADI, "exclusion/possible_match", "not_the_same_person", compared, LATER));
    await review(AMADI, LATER);
    ok(await sign("osei", AMADI, vote, LATER));
    expect(await about("Peter Amadi")).toEqual(back);
  });
  it("for a hospital, when the chair has just taken out one of its doctors: the same chair can decide about it", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    await declineHartwell();
    // The app asked about them again for the hospital, and nobody at the desk did.
    expect((await loadFiles(db, ws, "persimmon"))[0].checks.filter((c) => c.target === "1990000078")).toMatchObject([{ checkedBy: null }]);
    await approveHospital();
  });
  it("for good: what the file of a hospital has from before undoes nothing", async () => {
    const [HER, OWN] = ["1990000094", `lindqvist-${DEMO_DATE}`];
    const hospital = async (day: string) => evaluate((await loadFiles(db, ws, "persimmon"))[0], day);
    const line = async (day: string) => (await hospital(day)).lines.find((l) => l.target === HER);
    // Two people on the list have the name. Somebody has compared one of them, and it is her.
    const both = { found: true, matches: [...onTheList("Grace Lindqvist").matches, { name: "Grace Lindqvist", text: "Reno.", since: "2009-01-01" }] };
    await listed("persimmon", HER, DEMO_DATE, both);
    ok(await settle("persimmon", `staff_exclusion:${HER}/possible_match`, "same_person", compared));
    await listed("persimmon", HER, DEMO_DATE, both);
    const SOON = "2027-01-12";
    ok(await cmd.runMonthly(as("ruth", SOON)));
    await review(OWN, SOON);
    ok(await sign("osei", OWN, vote, SOON));
    const paid = { heartland: ["in_network", SOON, true, "waiting"] };
    expect(await about("Grace Lindqvist")).toMatchObject(paid);
    expect(await line(SOON), "nobody can still say that the other one is her").toMatchObject({ state: "check", findings: [{ kind: "out_of_date", detail: expect.stringContaining("ended on Jan 12, 2027") }] });
    expect((await hospital(SOON)).barred).toEqual([]);
    ok(await cmd.runChecks(as("nora", SOON), "persimmon", `staff_exclusion:${HER}`));
    expect(await line(SOON)).toMatchObject({ state: "review", findings: [] });
    expect(await about("Grace Lindqvist")).toMatchObject(paid);
  });
  it("and a file about something else can be approved after that", async () => {
    await confirmAmadi();
    ok(await cmd.runMonthly(as("ruth", LATER)));
    await review(AMADI, LATER);
    ok(await sign("osei", AMADI, vote, LATER));
    await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'other', 'amadi', 'monitoring', '2027-03-01', 'nora')", [ws]);
    await db.query(
      `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
       values ($1, 'other', 'other', 'opt_out', null, 'cms_opt_out', 'answered', '{"found": false}', '2027-03-01', 'automatic', 'nora')`,
      [ws],
    );
    await review("other", "2027-03-01");
    ok(await sign("osei", "other", vote, "2027-03-01"));
  });
  it("and nobody compares for nothing on the day it was confirmed somewhere else", async () => {
    await confirmAmadi();
    await listed(AMADI, null, DEMO_DATE, onTheList("Peter Amadi", "2009-01-01"));
    expect(await settle(AMADI, "exclusion/possible_match", "not_the_same_person", compared)).toMatchObject({ ok: false, error: expect.stringContaining("Check the list again tomorrow") });
    ok(await settle(AMADI, "exclusion/possible_match", "not_the_same_person", compared, "2026-12-29"));
  });
  it("and what somebody compared once stays compared, whatever else the list says later", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person", compared));
    const { answer } = (await loadFiles(db, ws, "calloway"))[0].checks.filter((c) => c.requirementId === "exclusion").at(-1)!;
    const names = async () => evaluate((await loadFiles(db, ws, "calloway"))[0], LATER).findings.filter((f) => f.kind === "possible_match").map((f) => f.resolution?.outcome ?? "open");
    await listed("calloway", null, "2027-01-20", { ...answer, matches: [...onTheList("James Calloway").matches, ...answer!.matches!] });
    expect(await names()).toEqual(["open", "not_the_same_person"]);
    await listed("calloway", null, LATER, { found: false });
    expect(await names(), "nobody has compared the second one, and it is gone from the list").toEqual(["open", "not_the_same_person"]);
    expect(await about("James Calloway")).toMatchObject({ heartland: ["in_network", "2018-02-06", true, "waiting"] });
    await remind(db, ws, new Date(`${LATER}T18:00:00Z`));
    expect(await about("James Calloway")).toMatchObject({ heartland: ["on_hold", "2027-01-20", false, "waiting"] });
  });
  it("for a suspended license that the board gives back while the committee waits: ask again, and the committee sees both", async () => {
    const LICENSE = "license:claremore";
    ok(await cmd.runMonthly(as("ruth")));
    for (const finding of [`${LICENSE}/not_in_effect`, "discipline/board_action"]) ok(await settle(HARTWELL, finding, "for_committee"));
    expect(evaluate((await loadFiles(db, ws, HARTWELL))[0], DEMO_DATE).lines.find((l) => l.id === LICENSE)!.state).toBe("barred");
    ok(await cmd.runChecks(as("nora", LATER), HARTWELL, LICENSE));
    // The sample board goes on saying "Suspended". This is the day it changes its mind.
    await db.query(
      `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
       select workspace_id, gen_random_uuid(), case_id, requirement_id, target, source, 'answered', jsonb_set(answer, '{status}', '"Active"'), $3::date, method, checked_by
       from credentialing.source_check where workspace_id = $1 and case_id = $2 and requirement_id = 'license' order by seq desc limit 1`,
      [ws, HARTWELL, LATER],
    );
    expect(evaluate((await loadFiles(db, ws, HARTWELL))[0], LATER).lines.find((l) => l.id === LICENSE)).toMatchObject({
      state: "settle", findings: [{ kind: "board_action", title: "State license: suspended before", detail: expect.stringContaining('On Jan 28, 2027 it shows "Active" again.') }],
    });
    ok(await settle(HARTWELL, `${LICENSE}/board_action`, "for_committee", "", LATER));
    await review(HARTWELL, LATER);
    ok(await sign("osei", HARTWELL, vote, LATER));
    expect(await about("Lena Hartwell")).toEqual({ claremore: ["in_network", LATER, true, "waiting"] });
  });
  it("and nobody can ask the list again to get rid of a match that was confirmed on the same file", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "same_person", compared));
    const line = async () => evaluate((await loadFiles(db, ws, "calloway"))[0], LATER).lines.find((l) => l.id === "exclusion")!;
    expect(await cmd.runChecks(as("nora", LATER), "calloway", "exclusion")).toMatchObject({ ok: false });
    ok(await cmd.runMonthly(as("ruth", LATER)));
    expect((await line()).state).toBe("barred");
    // Not even a list that has nothing by then. They apply again, and this file is declined.
    await listed("calloway", null, LATER, { found: false });
    expect(await line()).toMatchObject({ state: "barred", findings: [{ kind: "possible_match", resolution: { outcome: "same_person" } }] });
    expect(await sign("osei", "calloway", vote, LATER)).toMatchObject({ ok: false, error: expect.stringContaining("cannot be approved") });
  });
});

describe("a new roster", () => {
  it("does not turn somebody nobody may pay into somebody who only left", async () => {
    const { fingerprint, id } = await (async () => {
      await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'rusk-file', 'rusk', 'monitoring', '2026-12-20', 'nora')", [ws]);
      await db.query(
        `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
         values ($1, 'rusk-check', 'rusk-file', 'exclusion', null, 'oig_exclusions', 'answered', '{"found": true, "matches": [{"name": "Colleen Rusk", "text": "Tulsa.", "since": "2022-02-20"}]}', '2026-12-20', 'automatic', 'nora')`,
        [ws],
      );
      return evaluate((await loadFiles(db, ws, "rusk-file"))[0], DEMO_DATE).findings[0];
    })();
    ok(await cmd.settleFinding(as("nora"), "rusk-file", { findingId: id, fingerprint, outcome: "same_person", reason: "Compared it with what the source has.", identityCheck: "Compared the number online." } as never));
    const stopped = { okmulgee: ["do_not_pay", "2022-02-20", false, "waiting"], riverside: ["do_not_pay", "2022-02-20", false, "waiting"] };
    expect(await about("Colleen Rusk")).toEqual(stopped);
    ok(await update(SAMPLE_LIST));
    expect(await about("Colleen Rusk")).toEqual(stopped);
  });
  it("takes the doctors who left out of that place, and out of no other", async () => {
    ok(await update(SAMPLE_LIST));
    expect(await about("Peter Amadi")).toMatchObject({ okmulgee: ["out", DEMO_DATE, false, "waiting"] });
    expect(await about("Colleen Rusk")).toMatchObject({ okmulgee: ["out", DEMO_DATE, false, "waiting"], riverside: ["in_network", "2026-01-20", true, "taken"] });
  });
  it("lets them in again from the day we hear that they are back, and not from the old day on the list", async () => {
    ok(await update(SAMPLE_LIST));
    const row = (role: string) => `NPI,Name,Title,Location,Role,Directory,Start\n1990000102,Peter Amadi,MD,Okmulgee Community Clinic,${role},yes,2/2/2024`;
    ok(await update(row("independent"), false, "2027-01-11"));
    expect(await about("Peter Amadi")).toMatchObject({ okmulgee: ["in_network", "2027-01-11", true, "waiting"] });
    // Putting something else on that line right changes nothing about the day.
    ok(await update(row("independent").replace("MD,", "M.D.,").replace("Peter Amadi", "Peter N Amadi"), false, "2027-01-18"));
    expect(await about("Peter Amadi")).toMatchObject({ okmulgee: ["in_network", "2027-01-11", true, "waiting"] });
  });
  it("does not pay for a day that claims has heard to be unpaid when somebody corrects the first day later", async () => {
    const start = (day: string) => `NPI,Name,Title,Location,Role,Directory,Start\n1990000102,Peter Amadi,MD,Okmulgee Community Clinic,independent,yes,${day}`;
    ok(await update(SAMPLE_LIST, true, "2027-01-05"));
    ok(await update(start("2/1/2027"), false, "2027-01-06"));
    await remind(db, ws, new Date("2027-02-01T18:00:00Z"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["in_network", "2027-02-01"]);
    ok(await update(start("1/2/2027"), false, "2027-02-10"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["in_network", "2027-02-01"]);
    // The group has said that they come back in February. The days before that stay as they are, whatever it says later.
    ok(await update(start("1/20/2027"), false, "2027-02-11"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["in_network", "2027-02-01"]);
  });
  it("does not pay for the days before a later first day either, for somebody who never left", async () => {
    const start = (day: string) => `NPI,Name,Title,Location,Role,Directory,Start\n1990000094,Grace Lindqvist,MD,Riverside Family Clinic,independent,yes,${day}`;
    const paid = async () => (await about("Grace Lindqvist")).riverside.slice(0, 2);
    ok(await update(start("1/4/2027"), false, "2027-01-04"));
    expect(await paid()).toEqual(["in_network", "2027-01-04"]);
    ok(await update(start("2/1/2027"), false, "2027-01-10"));
    expect(await paid()).toEqual(["out", "2027-01-10"]);
    await remind(db, ws, new Date("2027-02-01T18:00:00Z"));
    expect(await paid()).toEqual(["in_network", "2027-02-01"]);
    ok(await update(start("1/11/2027"), false, "2027-02-10"));
    expect(await paid()).toEqual(["in_network", "2027-02-01"]);
  });
  it("takes somebody out on the day the group lost its place, also when a list that comes later has another first day for them", async () => {
    const start = (day: string) => `NPI,Name,Title,Location,Role,Directory,Start\n1990000102,Peter Amadi,MD,Okmulgee Community Clinic,independent,yes,${day}`;
    ok(await update(start("1/14/2027"), false, "2027-01-04"));
    await db.transaction(async (tx) => {
      await tx.query("update credentialing.membership set status = 'ended', ended_on = '2027-01-11' where workspace_id = $1 and provider_id = 'cottonwood'", [ws]);
      await syncNetworkChanges(tx, ws, new Date("2027-01-11T15:00:00Z"));
    });
    // The list puts right what the group said before. It does not make him somebody whom we only heard of after that.
    ok(await update(start("1/8/2027"), false, "2027-01-18"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["out", "2027-01-11"]);
  });
  it("lets somebody begin again on the day a new list gives, when nobody has said a later one", async () => {
    ok(await update(SAMPLE_LIST, true, "2027-01-05"));
    ok(await update("NPI,Name,Title,Location,Role,Directory,Start\n1990000102,Peter Amadi,MD,Okmulgee Community Clinic,independent,yes,1/20/2027", false, "2027-01-25"));
    expect((await about("Peter Amadi")).okmulgee.slice(0, 2)).toEqual(["in_network", "2027-01-20"]);
  });
  it("lets someone in on the day they start, without anybody doing a thing", async () => {
    ok(await update("NPI,Name,Title,Location,Role,Directory,Start\n1990000094,Grace Lindqvist,MD,Riverside Family Clinic,independent,yes,1/4/2027", false));
    expect(await about("Grace Lindqvist")).not.toHaveProperty("riverside");
    await remind(db, ws, new Date("2027-01-03T18:00:00Z"));
    expect(await about("Grace Lindqvist")).not.toHaveProperty("riverside");
    await remind(db, ws, new Date("2027-01-04T18:00:00Z"));
    expect(await about("Grace Lindqvist")).toMatchObject({ riverside: ["in_network", "2027-01-04", true, "waiting"] });
  });
});

describe("a claims system that does not answer", () => {
  const says = async (who: string) => (await loadTray(as(who))).filter((n) => n.kind === "feed").map((n) => n.says);
  beforeEach(async () => {
    await setAnswers(db, ws, false);
    ok(await sign("brandt", "fenwick", {}));
  });
  it("keeps nobody from deciding, and hears of it when it is back", async () => {
    expect(await sendChanges(db, ws)).toBe(0);
    expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE, true, "waiting"] });
    await setAnswers(db, ws, true);
    expect(await sendChanges(db, ws), "it is not time for the next try yet").toBe(0);
    await later();
    expect(await sendChanges(db, ws)).toBe(1);
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE] });
  });
  it("is asked again less and less often", async () => {
    const waits: number[] = [];
    for (let i = 0; i < 5; i++) {
      await sendChanges(db, ws);
      const [{ minutes }] = await db.query<{ minutes: number }>("select round(extract(epoch from try_after - now()) / 60)::int as minutes from credentialing.network_change where workspace_id = $1 and claims = 'waiting'", [ws]);
      waits.push(minutes);
      await later();
    }
    expect(waits).toEqual([1, 5, 15, 60, 60]);
  });
  it("becomes something for a person after three tries, once", async () => {
    for (const heard of [0, 0, 1, 1]) {
      await sendChanges(db, ws);
      await later();
      expect(await says("nora")).toHaveLength(heard);
    }
    expect(FEED.tellAfter).toBe(3);
    expect(await says("nora")).toEqual(["The claims system has not responded after 3 attempts. It does not have the latest change for Alice Fenwick at Riverside Family Clinic yet."]);
    expect(await says("ike")).toHaveLength(1);
    expect(await says("brandt")).toEqual([]);
  });
  it("is asked once for a whole pile, and not once for each", async () => {
    await approveHospital();
    const asked = vi.spyOn(db, "transaction");
    await sendChanges(db, ws);
    expect(asked).toHaveBeenCalledTimes(1);
    asked.mockRestore();
    await setAnswers(db, ws, true);
    ok(await feed.sendAgain(as("nora")));
    const all = (await loadChanges(db, ws, 1000)).filter((c) => c.caseId === "persimmon").toReversed();
    expect(all.map((c) => c.claims)).toEqual(all.map(() => "taken"));
    // The oldest one goes first.
    expect(all.map((c) => c.receipt)).toEqual(all.map((c) => c.receipt).sort());
  });
  it("gets only the last word on a provider when two decisions waited for it", async () => {
    await db.transaction(async (tx) => {
      await tx.query("update credentialing.membership set status = 'ended', ended_on = '2026-12-28' where workspace_id = $1 and provider_id = 'fenwick'", [ws]);
      await syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T16:00:00Z`));
    });
    expect((await loadChanges(db, ws, 2)).map((c) => [c.entry.status, c.claims])).toEqual([["out", "waiting"], ["in_network", "replaced"]]);
    await setAnswers(db, ws, true);
    expect(await sendChanges(db, ws)).toBe(1);
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["out", DEMO_DATE] });
  });
  it("still has to hear the first news when something follows that is only for the directory", async () => {
    await sendChanges(db, ws);
    ok(await feed.saveListing(as("nora"), "fenwick", { accepting: "no", languages: "english", sex: "Female", lastName: "" }));
    expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE, true, "waiting"] });
    await setAnswers(db, ws, true);
    await sendChanges(db, ws);
    expect(await about("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE, true, "taken"] });
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE] });
  });
  it("cannot be compared with, and the page says so", async () => {
    expect(await feed.compareClaims(as("nora"))).toBeNull();
    expect(await feed.correctClaims(as("nora"), "1990000607 heartland")).toMatchObject({ ok: false, error: expect.stringContaining("not responding") });
  });
  it("is picked up by the hourly run, on every desk", async () => {
    await setAnswers(db, ws, true);
    const other = await createWorkspace(db, null);
    const mine = ws;
    ws = other;
    ok(await sign("brandt", "fenwick", {}));
    vi.stubEnv("CRON_SECRET", "a-secret-between-two");
    expect((await hourly(new Request("https://desk.test/api/sweep", { headers: { authorization: "Bearer a-secret-between-two" } }))).status).toBe(200);
    vi.unstubAllEnvs();
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE] });
    ws = mine;
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", DEMO_DATE] });
  });
});

describe("the claims system of the demo", () => {
  const message = (more: Partial<ToClaims> = {}): ToClaims => ({ id: "00000000-0000-4000-8000-000000000001", version: 100, npi: "1990000011", name: "Alice Fenwick", place: { id: "riverside", name: "Riverside", street: "1 Sample St", city: "Tulsa", state: "OK", zip: "74101" }, status: "in_network", since: "2026-12-28", ...more });
  it("gives the same receipt for the same message, and takes it once", async () => {
    const first = await receive(db, ws, message());
    expect(await receive(db, ws, message({ status: "out" }))).toEqual(first);
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["in_network", "2026-12-28"] });
  });
  it("does not let an older message that comes late undo a newer one", async () => {
    await receive(db, ws, message({ status: "out" }));
    expect(await receive(db, ws, message({ id: "00000000-0000-4000-8000-000000000002", version: 99 }))).toMatchObject({ taken: true });
    expect(await inClaims("Alice Fenwick")).toEqual({ riverside: ["out", "2026-12-28"] });
  });
  it("refuses to pay at a place without a street, and takes every stop there", async () => {
    const bare = { ...message().place, street: "" };
    expect(await receive(db, ws, message({ place: bare }))).toEqual({ taken: false, says: "The address of Riverside has no street." });
    for (const [i, status] of (["on_hold", "do_not_pay", "out"] as const).entries()) expect(await receive(db, ws, message({ id: `00000000-0000-4000-8000-00000000001${i}`, place: bare, status })), status).toMatchObject({ taken: true });
  });
  it("never hears why, or anything else that is not about paying", async () => {
    const heard: unknown[] = [];
    const real = db.transaction.bind(db);
    ok(await cmd.runMonthly(as("ruth")));
    const [change] = await loadChanges(db, ws, 1);
    expect(change.entry.why).toContain("suspended");
    vi.spyOn(db, "transaction").mockImplementation((work) => real((tx) => work({ ...tx, query: (sql, params) => (heard.push(params), tx.query(sql, params)) })));
    await sendChanges(db, ws);
    vi.restoreAllMocks();
    expect(JSON.stringify(heard)).toContain("on_hold");
    expect(JSON.stringify(heard)).not.toMatch(/suspended|english|9185550/i);
  });
});

describe("what people can put right", () => {
  const STREET = { street: "3300 Sample Azalea Road", zip: "74401", phone: "(918) 555-0123" };
  it("a street that was missing, and claims takes the change that waited for it", async () => {
    await loseStreet();
    ok(await feed.savePlace(as("nora"), "muskogee", STREET));
    expect((await loadPlaces(db, ws)).get("muskogee")).toMatchObject({ street: "3300 Sample Azalea Road", zip: "74401", phone: "9185550123" });
    expect(await sendChanges(db, ws)).toBe(1);
    expect(await inClaims("Cottonwood Bend Medical Group")).toMatchObject({ muskogee: ["in_network", "2025-03-03"] });
    expect((await loadAudit(db, ws, null, 2)).map((e) => e.action)).toEqual(["told", "place"]);
  });
  it("tells a coordinator at once when claims refuses something", async () => {
    await loseStreet();
    expect((await loadTray(as("ike"))).filter((n) => n.kind === "feed").map((n) => n.says)).toEqual(["The claims system rejected Cottonwood Bend Medical Group at Three Rivers Internal Medicine. The address of Three Rivers Internal Medicine has no street."]);
  });
  it.each([
    [{ street: "PO Box 12" }, "A PO box is not accepted"],
    [{ street: "P.O. Box 12" }, "A PO box is not accepted"],
    [{ street: "Azalea Road" }, "Enter the number and street"],
    [{ zip: "7440" }, "five digits"],
    [{ phone: "555-0123" }, "ten-digit phone number"],
    [{ phone: "118 555 0123" }, "ten-digit phone number"],
  ])("not with %o", async (wrong, why) => {
    expect(await feed.savePlace(as("nora"), "muskogee", { ...STREET, ...wrong })).toMatchObject({ ok: false, error: expect.stringContaining(why) });
  });
  it("not the same address twice, and not a place that is not here", async () => {
    ok(await feed.savePlace(as("nora"), "muskogee", { ...STREET, phone: "1 918 555 0123" }));
    expect(await feed.savePlace(as("nora"), "muskogee", STREET)).toMatchObject({ ok: false, error: "No changes were made, because these are the current values." });
    expect(await feed.savePlace(as("nora"), "elsewhere", STREET)).toMatchObject({ ok: false, error: "This location was not found." });
  });
  it("whether somebody takes new patients, which is only for the directory", async () => {
    ok(await feed.saveListing(as("ike"), "rusk", { accepting: "no", languages: " English; español, english ", sex: "Female", lastName: "" }));
    const [change] = await loadChanges(db, ws, 1);
    expect(change).toMatchObject({ claims: "not_needed", entry: { listing: { accepting: false, languages: ["english", "español"], sex: "Female" } } });
    expect(await sendChanges(db, ws)).toBe(0);
    expect(await feed.saveListing(as("ike"), "rusk", { accepting: "maybe", languages: "", sex: "", lastName: "" })).toMatchObject({ ok: false });
    expect(await feed.saveListing(as("ike"), "rusk", { accepting: "", languages: "<b>", sex: "", lastName: "" })).toMatchObject({ ok: false });
    expect(await feed.saveListing(as("ike"), "nobody", { accepting: "", languages: "", sex: "", lastName: "" })).toMatchObject({ ok: false, error: "This provider was not found." });
  });
  it("has no sex and no last name for a hospital, whatever the form sends", async () => {
    ok(await feed.saveListing(as("ike"), "cedarfork", { accepting: "yes", languages: "english", sex: "Male", lastName: "Dialysis Center" }));
    expect((await loadLastChanges(db, ws)).find((c) => c.entry.providerId === "cedarfork")!.entry.listing).toEqual({ accepting: true, languages: ["english"], sex: null });
  });
  it("which part of a name is the last name, and the file for Medicare goes by that", async () => {
    await db.query("update credentialing.provider set name = 'Maria de la Cruz' where workspace_id = $1 and id = 'rusk'", [ws]);
    const cruz = async () => directoryFrom(await loadLastChanges(db, ws)).find((one) => one.name?.first === "Maria")?.name;
    const answers = { accepting: "yes", languages: "spanish", sex: "Female" };
    ok(await feed.saveListing(as("ike"), "rusk", { ...answers, lastName: "" }));
    expect(await cruz()).toEqual({ first: "Maria", middle: "de la", last: "Cruz" });
    await sendChanges(db, ws);
    ok(await feed.saveListing(as("ike"), "rusk", { ...answers, lastName: "de la Cruz" }));
    expect(await cruz()).toEqual({ first: "Maria", last: "de la Cruz" });
    expect((await loadLastChanges(db, ws)).find((c) => c.entry.providerId === "rusk")).toMatchObject({ claims: "not_needed" });
    // Nobody else's name, and not all of hers.
    for (const lastName of ["Rusk", "Maria de la Cruz", "de la", "DE LA CRUZ"]) expect(await feed.saveListing(as("ike"), "rusk", { ...answers, lastName })).toEqual({ ok: false, error: "Choose one of the answers." });
    expect(await cruz()).toEqual({ first: "Maria", last: "de la Cruz" });
  });
  it("someone whom only claims still has, for good", async () => {
    const KEY = "1990000607 heartland";
    ok(await feed.correctClaims(as("nora"), KEY));
    expect(await inClaims("Warren Tibbs")).toEqual({ heartland: ["out", DEMO_DATE] });
    expect((await feed.compareClaims(as("nora")))!.map((one) => one.name)).toEqual([]);
    expect(await feed.correctClaims(as("nora"), KEY)).toMatchObject({ ok: false });
    // The next change does not touch them, and they never get into the directory.
    ok(await sign("brandt", "fenwick", {}));
    expect(await about("Warren Tibbs")).toEqual({ heartland: ["out", DEMO_DATE, false, "taken"] });
    expect((await loadAudit(db, ws, null, 50)).map((e) => e.summary)).toContain('Corrected the claims system: Warren Tibbs at Heartland Cardiology. It had "In network" since 2016-05-02.');
  });
  it("someone outside of the network who is on the exclusion list, whom claims may not pay for a visit either", async () => {
    await openGroupFile();
    await listed("group-file", "1990000193", "2026-12-20", { found: true, matches: [{ name: "Marisol Vega", text: "Tulsa.", since: "2020-02-20" }] });
    ok(await settle("group-file", "staff_exclusion:1990000193/possible_match", "same_person", "Compared the Social Security number online."));
    await db.query("insert into credentialing.claims_record (workspace_id, npi, place_id, name, place_name, status, since, version) values ($1, '1990000193', 'riverside', 'Marisol Vega', 'Riverside Family Clinic', 'in_network', '2022-05-16', 0)", [ws]);
    ok(await feed.correctClaims(as("nora"), "1990000193 riverside"));
    expect(await inClaims("Marisol Vega")).toEqual({ riverside: ["do_not_pay", "2020-02-20"] });
  });
  it("a line that somebody changed in claims by hand", async () => {
    await db.query("update credentialing.claims_record set status = 'out' where workspace_id = $1 and name = 'Peter Amadi'", [ws]);
    ok(await feed.correctClaims(as("nora"), "1990000102 okmulgee"));
    expect(await inClaims("Peter Amadi")).toEqual({ okmulgee: ["in_network", "2024-06-18"] });
  });
  it("not what claims goes on having wrong after it took the message, and says so", async () => {
    // Somebody there gave the line a number of their own. So everything we send counts as older.
    await db.query("update credentialing.claims_record set status = 'out', version = 999999 where workspace_id = $1 and name = 'Peter Amadi'", [ws]);
    expect(await feed.correctClaims(as("nora"), "1990000102 okmulgee")).toEqual({ ok: true, message: "The claims system accepted the change but is still incorrect. Claims system: Out of network starting Jun 18, 2024. Should be: Pays for care starting Jun 18, 2024. Contact the team that runs it." });
    await setAnswers(db, ws, false);
    expect(await feed.correctClaims(as("nora"), "1990000102 okmulgee")).toMatchObject({ ok: false });
  });
  it("a name that is wrong in claims", async () => {
    await db.query("update credentialing.claims_record set name = 'P. Amadi' where workspace_id = $1 and name = 'Peter Amadi'", [ws]);
    ok(await feed.correctClaims(as("nora"), "1990000102 okmulgee"));
    expect(await inClaims("Peter Amadi")).toEqual({ okmulgee: ["in_network", "2024-06-18"] });
  });
  it("nobody whom claims refuses to pay for a reason of its own", async () => {
    await db.query("update credentialing.claims_record set status = 'do_not_pay' where workspace_id = $1 and name = 'Warren Tibbs'", [ws]);
    expect(await feed.correctClaims(as("nora"), "1990000607 heartland")).toMatchObject({ ok: false });
    expect(await inClaims("Warren Tibbs")).toEqual({ heartland: ["do_not_pay", "2016-05-02"] });
  });
  it("not a line that is still on its way", async () => {
    await loseStreet();
    expect(await feed.correctClaims(as("nora"), "1990000144 muskogee")).toMatchObject({ ok: false, error: expect.stringContaining("Resend that one first") });
  });
  it.each(PEOPLE.filter((p) => p.role !== "coordinator").map((p) => p.id))("nothing at all, when it is %s", async (who) => {
    const NOPE = { ok: false, error: "Your role does not have permission to do this." };
    expect(await feed.savePlace(as(who), "muskogee", STREET)).toEqual(NOPE);
    expect(await feed.saveListing(as(who), "rusk", { accepting: "yes", languages: "", sex: "", lastName: "" })).toEqual(NOPE);
    expect(await feed.correctClaims(as(who), "1990000607 heartland")).toEqual(NOPE);
    expect(await feed.sendAgain(as(who))).toEqual(NOPE);
    expect(await feed.switchClaims(as(who), false)).toEqual(NOPE);
    expect(await doesAnswer(db, ws)).toBe(true);
  });
  it("says so when there is nothing to send", async () => {
    expect(await feed.sendAgain(as("nora"))).toEqual({ ok: false, error: "No changes are waiting." });
  });
});

describe("in the database", () => {
  const change = (sql: string) => db.query(`update credentialing.network_change set ${sql} where workspace_id = $1 and npi = '1990000102'`, [ws]);
  it("what was told, and its receipt, stay as they are", async () => {
    for (const sql of ["entry = jsonb_set(entry, '{status}', '\"out\"')", "made_on = '2020-01-01'", "told_at = now() - interval '1 year'", "case_id = 'fenwick'", "for_members = not for_members", "claims = 'waiting', receipt = null", "receipt = 'CL-999999'"]) await expect(change(sql), sql).rejects.toThrow(/stay as they are/);
    await expect(db.query("delete from credentialing.network_change where workspace_id = $1", [ws])).rejects.toThrow(/never removed/);
    await expect(db.query("truncate credentialing.network_change cascade")).rejects.toThrow();
  });
  it("a change goes the way it can go: claims takes it, refuses it, or a newer one replaces it", async () => {
    const step = (id: string, to: string) => db.query("update credentialing.network_change set claims = $3, receipt = case when $3::text = 'taken' then 'CL-1' end, answer = 'No street.' where workspace_id = $1 and id = $2::uuid", [ws, id, to]);
    await loseStreet();
    const [{ id }] = (await loadChanges(db, ws, 1000)).filter((c) => c.claims === "refused");
    for (const to of ["not_needed", "taken"]) await expect(step(id, to), `refused, then ${to}`).rejects.toThrow(/stay as they are/);
    await step(id, "waiting");
    await expect(step(id, "not_needed"), "waiting, then not needed").rejects.toThrow(/stay as they are/);
    await step(id, "taken");
  });
  const add = (entry: object, { npi = "1990000102", seq }: { npi?: string; seq?: number } = {}) =>
    db.query(
      `insert into credentialing.network_change (workspace_id, id, npi, location_id, entry, made_on, for_members, claims${seq ? ", seq" : ""}) ${seq ? "overriding system value" : ""}
       values ($1, gen_random_uuid(), '${npi}', 'okmulgee', $2::text::jsonb, '2026-12-28', false, 'waiting'${seq ? `, ${seq}` : ""})`,
      [ws, JSON.stringify({ npi, place: { id: "okmulgee" }, status: "in_network", since: "2026-12-28", listed: false, ...entry })],
    );
  it("nobody is in the directory whom nobody may pay, and no status is made up", async () => {
    for (const entry of [{ status: "do_not_pay", listed: true }, { status: "out", listed: true }, { status: "do_not_pay", listed: undefined }, { status: "fine" }, { status: undefined }, { npi: "1990000011" }, { npi: undefined }, { place: { id: "riverside" } }, { place: undefined }, { listed: "maybe", status: "on_hold" }, { listed: undefined }, { since: "soon" }, { since: undefined }])
      await expect(add(entry), JSON.stringify(entry)).rejects.toThrow(/check constraint/);
    await add({});
  });
  it("nobody is in the network without a decision that put them there", async () => {
    const none = /no place in the network/;
    await expect(add({}, { npi: "1990000011" }), "still applying").rejects.toThrow(none);
    await db.transaction(async (tx) => {
      await tx.query("update credentialing.membership set status = 'ended', ended_on = '2026-12-28' where workspace_id = $1 and provider_id = 'amadi'", [ws]);
      await syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`));
    });
    for (const status of ["in_network", "on_hold"]) await expect(add({ status }), status).rejects.toThrow(none);
    await add({ status: "out" });
  });
  it("nobody chooses the number of a change, because the highest one counts", async () => {
    await expect(add({ status: "out" }, { seq: 999999 })).rejects.toThrow(/gives out the number/);
  });
  it("goes with the desk", async () => {
    await db.query("delete from credentialing.workspace where id = $1", [ws]);
    for (const table of ["network_change", "place_contact", "listing", "feed", "claims_system", "claims_record", "claims_message"]) expect(await db.query(`select 1 from credentialing.${table} where workspace_id = $1`, [ws]), table).toEqual([]);
  });
});

describe("the public directory", () => {
  const get = (file: typeof providers | typeof index, id: string, { method = "GET", ...headers }: Record<string, string> = {}) =>
    (file as typeof providers).GET(new Request("https://desk.test/x", { method, headers }), { params: Promise.resolve({ id }) } as never);

  it("lists its files, and every provider members can find", async () => {
    const id = await directoryId(db, ws);
    expect(await (await get(index, id)).json()).toEqual({ provider_urls: [`http://localhost:3000/directory/${id}/providers.json`] });
    const answer = await get(providers, id);
    const text = await answer.text();
    expect([answer.status, answer.headers.get("content-type")]).toEqual([200, "application/json; charset=utf-8"]);
    const names = JSON.parse(text).map((r: { name?: { last: string }; facilityName?: string }) => r.name?.last ?? r.facilityName);
    const rest = restOfTheNetwork(DEMO_DATE).map(({ subject }) => (subject.kind === "practitioner" ? subject.name.split(" ").at(-1)! : subject.name));
    expect(rest.length).toBeGreaterThan(40);
    expect(names.sort(), "nobody has compared the number of James Calloway for two weeks").toEqual(["Amadi", "Cedar Fork Dialysis Center", "Hartwell", "Lindqvist", "Rusk", ...rest].sort());
    expect(text).not.toMatch(/on_hold|exclusion|1978|birth/i);
  });
  it("changes the moment something is decided", async () => {
    const id = await directoryId(db, ws);
    const last = async () => (await (await get(providers, id)).text()).includes("Hartwell");
    expect(await last()).toBe(true);
    ok(await cmd.runMonthly(as("ruth")));
    expect(await last()).toBe(false);
  });
  it("sends nothing twice to a crawler that has it already", async () => {
    const id = await directoryId(db, ws);
    const first = await get(providers, id);
    const [tag, date] = [first.headers.get("etag")!, first.headers.get("last-modified")!];
    expect(Date.parse(date)).toBeLessThanOrEqual(Date.now());
    for (const headers of [{ "if-none-match": tag }, { "if-none-match": `"old", W/${tag}` }, { "if-none-match": "*" }, { "if-modified-since": date }] as Record<string, string>[]) {
      const again = await get(providers, id, headers);
      expect([again.status, await again.text()], JSON.stringify(headers)).toEqual([304, ""]);
    }
    const day = 86_400_000;
    const before = new Date(Date.parse(date) - day).toUTCString();
    for (const headers of [{ "if-none-match": '"old"' }, { "if-none-match": '"old"', "if-modified-since": date }, { "if-modified-since": before }, { "if-modified-since": "yesterday" }] as Record<string, string>[]) expect((await get(providers, id, headers)).status, JSON.stringify(headers)).toBe(200);
    ok(await feed.saveListing(as("nora"), "rusk", { accepting: "yes", languages: "english", sex: "Female", lastName: "" }));
    expect((await get(providers, id, { "if-none-match": tag })).status).toBe(200);
  });
  it("is new for a crawler after every change, also when several come in one second, and is never dated ahead", async () => {
    const id = await directoryId(db, ws);
    const dated = async () => (await get(providers, id, { method: "HEAD" })).headers.get("last-modified")!;
    const seen = [await dated()];
    for (const phone of ["918 555 0171", "918 555 0172", "918 555 0173"]) {
      ok(await feed.savePlace(as("nora"), "riverside", { street: "1410 Sample River Drive", zip: "74104", phone }));
      expect((await get(providers, id, { "if-modified-since": seen.at(-1)! })).status, phone).toBe(200);
      seen.push(await dated());
      expect(Date.parse(seen.at(-1)!), phone).toBeLessThanOrEqual(Date.now());
    }
    expect(await db.query("select count(distinct date_trunc('second', told_at))::int as moments from credentialing.network_change where workspace_id = $1 and entry -> 'place' ->> 'phone' in ('9185550171', '9185550172', '9185550173')", [ws])).toEqual([{ moments: 3 }]);
  });
  it("dates a change that had to wait for its turn to when it was made, and not to when it began to wait", async () => {
    // The last change is an hour old here. One from this second would push the date ahead by itself.
    await db.query("alter table credentialing.network_change disable trigger guard_network_change");
    await db.query("update credentialing.network_change set told_at = told_at - interval '1 hour' where workspace_id = $1", [ws]);
    await db.query("alter table credentialing.network_change enable trigger guard_network_change");
    await db.transaction(async (tx) => {
      await tx.query("select pg_sleep(0.05)");
      await tx.query("update credentialing.listing set accepting = false where workspace_id = $1 and provider_id = 'amadi'", [ws]);
      await syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`));
      expect(await tx.query("select told_at >= now() + interval '50 milliseconds' as late from credentialing.network_change where workspace_id = $1 order by seq desc limit 1", [ws])).toEqual([{ late: true }]);
    });
  });
  it("does not believe a crawler that has it from the future", async () => {
    expect((await get(providers, await directoryId(db, ws), { "if-modified-since": "Fri, 31 Dec 9999 23:59:59 GMT" })).status).toBe(200);
  });
  it("dates each provider by the last thing members could see", async () => {
    const id = await directoryId(db, ws);
    const dates = async () => Object.fromEntries(JSON.parse(await (await get(providers, id)).text()).map((r: DirectoryRecord) => [r.name?.last ?? r.facilityName, r.lastUpdatedOn]));
    const BEFORE = "2026-11-30";
    expect(await dates()).toMatchObject({ Amadi: BEFORE, Rusk: BEFORE, Lindqvist: BEFORE });
    // Corrected for claims only. Members see what they saw before.
    await db.query("update credentialing.claims_record set status = 'out' where workspace_id = $1 and name = 'Peter Amadi'", [ws]);
    ok(await feed.correctClaims(as("nora"), "1990000102 okmulgee"));
    expect((await dates()).Amadi).toBe(BEFORE);
    // One of two addresses goes, and the other stays as it was.
    ok(await update(SAMPLE_LIST));
    expect(await dates()).toMatchObject({ Rusk: DEMO_DATE, Lindqvist: BEFORE });
  });
  it("says whether the file changed without sending it", async () => {
    const id = await directoryId(db, ws);
    const head = await get(providers, id, { method: "HEAD" });
    expect([head.status, await head.text(), head.headers.get("etag")]).toEqual([200, "", (await get(providers, id)).headers.get("etag")]);
  });
  it("is not there for an address nobody has, and not for the desk of a real person", async () => {
    for (const id of ["00000000-0000-4000-8000-000000000000", "x", `${await directoryId(db, ws)}'`, ws]) expect((await get(providers, id)).status, id).toBe(404);
    await db.query("insert into credentialing.account (id, name, email) values ('a-real-person', 'Real Person', 'real@person.test') on conflict do nothing");
    const own = await deskOf(db, "a-real-person");
    expect((await get(providers, await directoryId(db, own))).status).toBe(404);
  });
});

describe("on the pages", () => {
  const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const show = async (page: ReactNode | Promise<ReactNode>) => renderToStaticMarkup(await page);
  const be = (who: string) => browser.cookies.set("desk_person", who);
  const form = (fields: Record<string, string>) => Object.entries(fields).reduce((f, [k, v]) => (f.set(k, v), f), new FormData());

  it("puts what has to be put right on top, with a form for each", async () => {
    await loseStreet();
    const html = await show(FeedPage());
    const says = text(html);
    expect(says).toContain("Three Rivers Internal Medicine in Muskogee has no street address");
    expect(says).toContain("Due by Dec 30, 2026");
    expect(says).toContain("There is no record of whether they accept new patients (Medicare code P1012).");
    expect(says).toContain("This provider is not in the network at this location, but the claims system lists them as “In network” with a start date of May 2, 2016.");
    expect(html.match(/name="street"/g)).toHaveLength(1);
    expect(html.match(/name="accepting"/g)).toHaveLength(1);
    expect(html).toContain(`/directory/${await directoryId(db, ws)}/index.json`);
  });
  it("asks once where a last name starts, and never about a hospital or two words", async () => {
    await db.query("update credentialing.provider set name = 'Maria del Carmen Reyes' where workspace_id = $1 and id = 'hartwell'", [ws]);
    await db.query("update credentialing.provider set name = 'Dr. Peter Q. Amadi Jr.' where workspace_id = $1 and id = 'amadi'", [ws]);
    await db.transaction((tx) => syncNetworkChanges(tx, ws, new Date(`${DEMO_DATE}T15:00:00Z`)));
    const asked = "it has not been confirmed for this provider";
    const html = await show(FeedPage());
    expect(text(html).split(asked)).toHaveLength(2);
    expect(text(html)).toContain("The file currently has \u201cReyes\u201d.");
    expect([...html.matchAll(/<option[^>]*>([^<]*Reyes)<\/option>/g)].map(([, one]) => one)).toEqual(["Reyes", "Carmen Reyes", "del Carmen Reyes"]);
    expect(html.match(/name="lastName"/g)).toHaveLength(2);
    // Whoever saves only a language has not answered it.
    expect(html).toMatch(/<select name="lastName"[^>]*><option value="" selected="">Not recorded<\/option>/);
    ok((await actions.saveListing(null, form({ providerId: "hartwell", accepting: "yes", languages: "English, Spanish", sex: "Female", lastName: "" })))!);
    expect(text(await show(FeedPage()))).toContain(asked);
    ok((await actions.saveListing(null, form({ providerId: "hartwell", accepting: "yes", languages: "English", sex: "Female", lastName: "Reyes" })))!);
    expect(text(await show(FeedPage()))).not.toContain(asked);
  });
  it("shows it all to a medical director, without a single form", async () => {
    await loseStreet();
    be("brandt");
    const html = await show(FeedPage());
    expect(text(html)).toContain("has no street");
    expect(html).not.toContain("<form");
  });
  it.each(["tessa", "marsh"])("sends %s away", async (who) => {
    be(who);
    await expect(FeedPage()).rejects.toThrow("went to");
  });
  it("goes from the forms to a desk with nothing left to put right", async () => {
    await loseStreet();
    ok((await actions.savePlace(null, form({ placeId: "muskogee", street: "3300 Sample Azalea Road", zip: "74401", phone: "918 555 0123" })))!);
    ok((await actions.saveListing(null, form({ providerId: "rusk", accepting: "yes", languages: "English", sex: "Female", lastName: "" })))!);
    ok((await actions.correctClaims(null, form({ key: "1990000607 heartland" })))!);
    const says = text(await show(FeedPage()));
    expect(says).toContain("There is nothing to correct. The directory is complete and matches the claims system.");
    expect(says).toContain("All changes have been received.");
  });
  it("says why claims rejected a change and where to correct it, and offers to send only what can be accepted", async () => {
    const REJECTED = "The claims system rejected the change for Cottonwood Bend Medical Group at Three Rivers Internal Medicine. The address of Three Rivers Internal Medicine has no street.";
    await loseStreet();
    const before = await show(FeedPage());
    expect(text(before)).toContain(`The claims system is online. ${REJECTED} Add the street under Needs correction , and the app sends the change again.`);
    expect(before).toContain('href="#correct"');
    expect(before).toContain('id="correct"');
    expect(text(before)).not.toMatch(/Send again|not been received yet|Not received/);
    expect(await actions.sendAgain()).toEqual({ ok: true, message: "The claims system rejected one change. The address of Three Rivers Internal Medicine has no street." });
    // A change that waits can be sent, next to one that was rejected.
    ok((await actions.switchClaims(null, form({ on: "no" })))!);
    ok(await sign("brandt", "fenwick", {}));
    await sendChanges(db, ws);
    const off = text(await show(FeedPage()));
    expect(off).toContain(`The claims system is not responding. One change has not been received yet. ${REJECTED}`);
    expect(off).toContain("Send again");
    expect(await actions.sendAgain()).toEqual({ ok: true, message: "The claims system did not accept any changes. 2 changes are still waiting." });
    ok((await actions.switchClaims(null, form({ on: "yes" })))!);
    expect(await actions.sendAgain()).toEqual({ ok: true, message: "The claims system accepted one change. It rejected one change. The address of Three Rivers Internal Medicine has no street." });
    // Who only reads the page is not told to enter something.
    be("brandt");
    const reader = text(await show(FeedPage()));
    expect(reader).toContain(REJECTED);
    expect(reader).not.toContain("Add the street");
    // The address is what ends it.
    be("nora");
    ok((await actions.savePlace(null, form({ placeId: "muskogee", street: "3300 Sample Azalea Road", zip: "74401", phone: "918 555 0123" })))!);
    expect(text(await show(FeedPage()))).toContain("All changes have been received.");
  });
  it("offers to send a change again that claims rejected for another reason", async () => {
    ok(await sign("brandt", "fenwick", {}));
    await db.query("update credentialing.network_change set claims = 'refused', answer = 'The number is not known here.' where workspace_id = $1 and claims = 'waiting'", [ws]);
    const page = text(await show(FeedPage()));
    expect(page).toContain("The claims system rejected the change for Alice Fenwick at Riverside Family Clinic. The number is not known here. Send again");
    expect(page).not.toContain("Add the street");
    expect(page).toContain("Send again");
  });
  it("shows what waits while claims is off, and sends it from the page", async () => {
    ok((await actions.switchClaims(null, form({ on: "no" })))!);
    ok((await actions.saveListing(null, form({ providerId: "rusk", accepting: "yes", languages: "English", sex: "Female", lastName: "" })))!);
    ok((await actions.savePlace(null, form({ placeId: "okmulgee", street: "221 Sample Square", zip: "74447", phone: "9185550122" })))!);
    const says = text(await show(FeedPage()));
    expect(says).toContain("The claims system is not responding. 3 changes have not been received yet.");
    expect(says).toContain("The claims system has not responded. Tried once.");
    expect(says).toContain("the records cannot be compared right now");
    // Also when they are due by then, or the button to send them would be gone for whoever takes longer than a minute.
    await later();
    ok((await actions.switchClaims(null, form({ on: "yes" })))!);
    const on = text(await show(FeedPage()));
    expect(on).toContain("The claims system is online. 3 changes have not been received yet.");
    expect(on).toContain("Send again");
    expect(await actions.sendAgain()).toEqual({ ok: true, message: "The claims system accepted 3 changes." });
    expect(text(await show(FeedPage()))).toContain("All changes have been received.");
    expect(await actions.switchClaims(null, form({ on: "perhaps" }))).toMatchObject({ ok: false });
  });
  it("says under a decision what followed from it, and on the profile where they stand", async () => {
    const next = await nextReceipt();
    ok(await sign("brandt", "fenwick", {}));
    await sendChanges(db, ws);
    const page = (id: string) => CasePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as never);
    expect(text(await show(page("fenwick")))).toContain(`Updates after this decision Alice Fenwick, Riverside Family Clinic. In the directory, accepting new patients. Received by the claims system. Receipt ${next}.`);
    const profile = text(await show(ProfilePage({ params: Promise.resolve({ id: "fenwick" }) } as never)));
    expect(profile).toContain("Directory and claims status Riverside Family Clinic 1410 Sample River Drive In network since Dec 28, 2026");
    be("ruth");
    expect(await show(ProfilePage({ params: Promise.resolve({ id: "fenwick" }) } as never))).not.toContain('name="street"');
  });
  it("opens this page from a notice about it", async () => {
    await loseStreet();
    const { id } = (await loadTray(as("nora"))).find((n) => n.kind === "feed")!;
    await expect(actions.openNotice(form({ notice: id }))).rejects.toThrow("went to /feed");
  });
});
