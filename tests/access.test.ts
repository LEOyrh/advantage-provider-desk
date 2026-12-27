// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import { asCsv, loadLog, logAccess, type LogLine, type Wanted } from "@/server/access";
import * as cmd from "@/server/commands";
import type { Context } from "@/server/context";
import { find, invite, renew } from "@/server/invitations";
import { LIMITS, createWorkspace, startOver } from "@/server/workspace";

/** The half of the log about looking, on a real database. */

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  ws = await createWorkspace(db, null);
});

const as = (id: string): Context => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(`${DEMO_DATE}T15:00:00Z`) });
const ALL: Wanted = { who: null, file: null, kind: null };
const DECISION: cmd.Signature = { outcome: "approved", reason: "Everything was checked at the source and nothing is open.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: false, fairnessReviewer: null, fingerprint: "" };
const looks = () => db.query<{ who: string; role: string; what: string; file: string | null; summary: string }>(`select person_id as who, role, what, case_id as file, summary from credentialing.access_event where workspace_id = $1 order by seq`, [ws]);

describe("being refused", () => {
  it("is a line, with who, their role and which file, and nothing changed", async () => {
    expect(await cmd.askApplicant(as("ruth"), "marsh", ["state_drug_registration"], "Please send this document to us.")).toMatchObject({ ok: false });
    expect(await looks()).toEqual([{ who: "ruth", role: "compliance", what: "refused", file: "marsh", summary: 'Tried to ask the applicant for something and was refused. Message: "Your role does not have permission to do this."' }]);
  });

  it("is a line for each thing they tried", async () => {
    await cmd.askApplicant(as("ruth"), "kessler", ["discipline"], "Please send this document to us.");
    await cmd.openRestricted(as("ruth"), "kessler", "claims_history");
    await cmd.decide(as("ruth"), "kessler", DECISION);
    await cmd.decide(as("ruth"), "kessler", DECISION);
    expect((await looks()).map((l) => l.summary.replace(/ and was refused.+/, ""))).toEqual(["Tried to ask the applicant for something", "Tried to open a Data Bank result", "Tried to approve or decline the provider"]);
  });

  it("covers a decision that is not theirs to make, and not one that is badly filled in", async () => {
    expect(await cmd.decide(as("brandt"), "fenwick", { ...DECISION, reason: "No." })).toMatchObject({ ok: false });
    expect(await looks()).toEqual([]);
    expect(await cmd.decide(as("brandt"), "fenwick", { ...DECISION, outcome: "declined" })).toMatchObject({ ok: false });
    expect(await looks()).toMatchObject([{ who: "brandt", what: "refused", file: "fenwick", summary: 'Tried to approve or decline the provider and was refused. Message: "Only the committee can decline a provider."' }]);
  });

  it.each([
    ["look up a provider", () => find(as("nora"), { last: "Reed", first: "", city: "" })],
    ["invite a provider", () => invite(as("nora"), null)],
    ["make a new link for a provider", () => renew(as("nora"), "1")],
  ])("covers trying to %s", async (tried, tries) => {
    expect(await tries()).toMatchObject({ ok: false });
    expect(await looks()).toMatchObject([{ who: "nora", what: "refused", summary: `Tried to ${tried}, which their role does not allow.` }]);
  });

  it("covers a Data Bank result, somebody else's file, the monthly check and invitations", async () => {
    await cmd.openRestricted(as("ruth"), "kessler", "claims_history");
    await cmd.sendDocument(as("marsh"), "arden", "state_drug_registration", null);
    await cmd.runMonthly(as("brandt"));
    await find(as("nora"), { last: "Reed", first: "", city: "" });
    expect((await looks()).map((l) => [l.who, l.what, l.file])).toEqual([["ruth", "refused", "kessler"], ["marsh", "refused", "arden"], ["brandt", "refused", null], ["nora", "refused", null]]);
  });

  it("is not a line when the form was wrong and the person was not", async () => {
    expect(await cmd.askApplicant(as("nora"), "marsh", ["state_drug_registration"], "short")).toMatchObject({ ok: false });
    expect(await looks()).toEqual([]);
  });

  it("does not keep a made-up file name", async () => {
    await cmd.askApplicant(as("ruth"), "<b>anything</b>", ["state_drug_registration"], "Please send this document to us.");
    expect((await looks()).map((l) => l.file)).toEqual([null]);
  });
});

describe("one line", () => {
  it("covers ten minutes of the same thing, and no more than that", async () => {
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    await logAccess(as("nora"), "opened", "arden", "Opened the file.");
    await logAccess(as("ike"), "opened", "marsh", "Opened the file.");
    expect(await looks()).toHaveLength(3);
    await db.script("alter table credentialing.access_event disable trigger user; update credentialing.access_event set recorded_at = recorded_at - interval '11 minutes'; alter table credentialing.access_event enable trigger user");
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    expect(await looks()).toHaveLength(4);
  });

  it("covers only what is the same in every word", async () => {
    await logAccess(as("nora"), "opened", null, "Opened the profile of Dana Whitfield, NPI 1990000300.");
    await logAccess(as("nora"), "opened", null, "Opened the profile of Dana Whitfield, NPI 1990000318.");
    expect(await looks()).toHaveLength(2);
  });

  it("is written each time for a copy, and for someone who goes back and forth between people", async () => {
    for (let i = 0; i < 2; i++) await logAccess(as("ruth"), "downloaded", null, "Downloaded the log.");
    for (const [from, to] of [["nora", "Ruth Adair"], ["ruth", "Nora Pell"], ["nora", "Ruth Adair"]]) await logAccess(as(from), "acted_as", null, `Switched to ${to}.`);
    expect(await looks()).toHaveLength(5);
  });

  it("cannot be changed or removed, and goes with its desk", async () => {
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    const refused = "cannot be changed or removed";
    await expect(db.query("update credentialing.access_event set person_id = 'ike' where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.query("delete from credentialing.access_event where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.script("truncate credentialing.access_event")).rejects.toThrow(refused);
    await startOver(db, ws, null);
    expect(await looks()).toEqual([]);
  });

  it("is the last one when a desk is full", async () => {
    await db.query(`insert into credentialing.access_event (workspace_id, at, person_id, role, what, summary) select $1::uuid, now(), 'nora', 'coordinator', 'opened', 'Line ' || n from generate_series(1, $2::int) n`, [ws, LIMITS.looks - 1]);
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    await logAccess(as("nora"), "opened", "arden", "Opened the file.");
    expect(await looks()).toHaveLength(LIMITS.looks);
  });
});

describe("reading the log", () => {
  beforeEach(async () => {
    await logAccess(as("nora"), "opened", "marsh", "Opened the file.");
    await cmd.askApplicant(as("nora"), "marsh", ["state_drug_registration"], "Please send this document to us.");
  });

  it("shows compliance both halves, and everyone else the changes", async () => {
    const kinds = async (id: string, wanted = ALL) => new Set((await loadLog(as(id), wanted, 1000)).map((l) => l.what));
    expect(await kinds("ruth")).toContain("opened");
    expect(await kinds("ruth")).toContain("asked_applicant");
    for (const id of ["nora", "brandt", "osei"]) for (const wanted of [ALL, { ...ALL, kind: "opened" as const }]) expect(await kinds(id, wanted)).not.toContain("opened");
  });

  it("can be narrowed down", async () => {
    const read = (wanted: Partial<Wanted>) => loadLog(as("ruth"), { ...ALL, ...wanted }, 1000);
    expect((await read({ kind: "opened" })).map((l) => [l.actor, l.caseId])).toEqual([["nora", "marsh"]]);
    expect((await read({ kind: "changes" })).some((l) => l.what === "opened")).toBe(false);
    expect(new Set((await read({ who: "tessa" })).map((l) => l.actor))).toEqual(new Set(["tessa"]));
    expect(new Set((await read({ file: "arden" })).map((l) => l.caseId))).toEqual(new Set(["arden"]));
    expect(await loadLog(as("ruth"), ALL, 2)).toHaveLength(2);
  });

  it("has the newest first, with the date of the desk and the moment it was written", async () => {
    const before = Date.now();
    await logAccess(as("ike"), "opened", "arden", "Opened the file.");
    const lines = await loadLog(as("ruth"), ALL, 1000);
    expect(lines[0]).toMatchObject({ actor: "ike", role: "coordinator", at: `${DEMO_DATE}T15:00:00Z` });
    expect(Math.abs(Date.parse(lines[0].writtenAt) - before)).toBeLessThan(60_000);
    expect(lines.map((l) => l.at)).toEqual(lines.map((l) => l.at).sort().reverse());
  });

  it("never shows another desk", async () => {
    const mine = ws;
    ws = await createWorkspace(db, null);
    expect((await loadLog(as("ruth"), { ...ALL, kind: "opened" }, 1000))).toEqual([]);
    ws = mine;
  });
});

it("writes a spreadsheet that runs nothing", () => {
  const line: LogLine = { key: "c1", at: "2026-12-28T15:00:00Z", writtenAt: "2026-12-22T09:30:00Z", actor: "nora", role: null, what: "settled", caseId: "marsh", summary: '=HYPERLINK("https://example.com")' };
  const csv = (...lines: LogLine[]) => asCsv(lines, PEOPLE, new Map([["marsh", "Joel Marsh"]])).split("\r\n");
  const [head, row] = csv(line);
  expect(head).toBe('"Time (UTC)","Recorded (UTC)","Who","Role","What","File","Details"');
  expect(row).toBe('"2026-12-28T15:00:00Z","2026-12-22T09:30:00Z","Nora Pell","Credentialing coordinator","settled","Joel Marsh","\'=HYPERLINK(""https://example.com"")"');
  for (const start of ["=", "+", "-", "@", "\t", "\r", "\n", "\uFF1D", "\uFF0B", "\uFF0D", "\uFF20"]) expect(asCsv([{ ...line, summary: `${start}1` }], PEOPLE, new Map()), JSON.stringify(start)).toContain(`,"'${start}1"`);
  expect(csv({ ...line, summary: 'Said "no", twice' })[1]).toContain(',"Said ""no"", twice"');
});

it("says in the spreadsheet what someone was when they looked, and not what they are now", () => {
  const line: LogLine = { key: "l1", at: "2026-12-28T15:00:00Z", writtenAt: "2026-12-28T15:00:00Z", actor: "nora", role: "recruiter", what: "opened", caseId: null, summary: "Opened the file." };
  expect(asCsv([line], PEOPLE, new Map())).toContain('"Nora Pell","Provider recruiting"');
});

it("tells two people with one name apart", () => {
  const line: LogLine = { key: "l1", at: "2026-12-28T15:00:00Z", writtenAt: "2026-12-28T15:00:00Z", actor: "other", role: null, what: "opened", caseId: null, summary: "Opened the file." };
  const nora = PEOPLE.find((p) => p.id === "nora")!;
  const people = [...PEOPLE, { ...nora, id: "other", role: "applicant" as const }];
  expect(asCsv([line, { ...line, actor: "nora" }], people, new Map())).toMatch(/"Nora Pell","Applicant".+\r\n.+"Nora Pell","Credentialing coordinator"/);
});
