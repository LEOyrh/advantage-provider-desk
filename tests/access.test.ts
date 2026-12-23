// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import { asCsv, loadLog, noteLook, type Wanted } from "@/server/access";
import * as cmd from "@/server/commands";
import { find } from "@/server/invitations";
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

const as = (id: string): cmd.Context => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(`${DEMO_DATE}T15:00:00Z`) });
const ALL: Wanted = { who: null, file: null, kind: null };
const looks = () => db.query<{ who: string; role: string; what: string; file: string | null; summary: string }>(`select person_id as who, role, what, case_id as file, summary from credentialing.access_event where workspace_id = $1 order by seq`, [ws]);

describe("being refused", () => {
  it("is a line, with who, their role and which file, and nothing changed", async () => {
    expect(await cmd.askApplicant(as("ruth"), "marsh", ["state_drug_registration"], "Please send this document to us.")).toMatchObject({ ok: false });
    expect(await looks()).toEqual([{ who: "ruth", role: "compliance", what: "refused", file: "marsh", summary: 'Tried to do something here and was told: "Your role cannot do this."' }]);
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
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
    await noteLook(as("nora"), "opened", "arden", "Opened the file.");
    await noteLook(as("ike"), "opened", "marsh", "Opened the file.");
    expect(await looks()).toHaveLength(3);
    await db.script("alter table credentialing.access_event disable trigger user; update credentialing.access_event set recorded_at = recorded_at - interval '11 minutes'; alter table credentialing.access_event enable trigger user");
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
    expect(await looks()).toHaveLength(4);
  });

  it("cannot be changed or removed, and goes with its desk", async () => {
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
    const refused = "cannot be changed or removed";
    await expect(db.query("update credentialing.access_event set person_id = 'ike' where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.query("delete from credentialing.access_event where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.script("truncate credentialing.access_event")).rejects.toThrow(refused);
    await startOver(db, ws, null);
    expect(await looks()).toEqual([]);
  });

  it("is the last one when a desk is full", async () => {
    await db.query(`insert into credentialing.access_event (workspace_id, at, person_id, role, what, summary) select $1::uuid, now(), 'nora', 'coordinator', 'opened', 'Line ' || n from generate_series(1, $2::int) n`, [ws, LIMITS.looks - 1]);
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
    await noteLook(as("nora"), "opened", "arden", "Opened the file.");
    expect(await looks()).toHaveLength(LIMITS.looks);
  });
});

describe("reading the log", () => {
  beforeEach(async () => {
    await noteLook(as("nora"), "opened", "marsh", "Opened the file.");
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

  it("never shows another desk", async () => {
    const mine = ws;
    ws = await createWorkspace(db, null);
    expect((await loadLog(as("ruth"), { ...ALL, kind: "opened" }, 1000))).toEqual([]);
    ws = mine;
  });
});

it("writes a spreadsheet that runs nothing", () => {
  const line = { key: "c1", at: "2026-12-28T15:00:00Z", actor: "nora", what: "settled", caseId: "marsh", summary: '=HYPERLINK("https://example.com")' };
  const [head, row] = asCsv([line, { ...line, caseId: null, summary: "Said \"no\", twice" }], () => "Nora Pell", () => "Joel Marsh").split("\r\n");
  expect(head).toBe('"Time (UTC)","Who","What","File","Details"');
  expect(row).toBe('"2026-12-28T15:00:00Z","Nora Pell","settled","Joel Marsh","\'=HYPERLINK(""https://example.com"")"');
});
