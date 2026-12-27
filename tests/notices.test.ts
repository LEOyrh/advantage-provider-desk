// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFiles } from "@/db/load";
import type { DecisionInput } from "@/domain/decide";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { EMAILED, remindersOn } from "@/domain/notices";
import type { Outcome } from "@/domain/types";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { countUnread, loadToldAbout, loadTray, markRead, remind } from "@/server/notices";
import { createWorkspace, startOver } from "@/server/workspace";
import type { Question, Reply } from "@/sources";
import { decideFully } from "./support/decline";

/** Who hears about what, on the sample desk and a real database. */

const says = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => says.answers[`${q.subject.id}/${q.source}`] ?? real.ask(q) };
});

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  says.answers = {};
  ws = await createWorkspace(db, null);
});

const at = (day: string) => new Date(`${day}T15:00:00Z`);
const as = (id: string, day = DEMO_DATE): Context => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: at(day) });
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const load = async (id: string) => {
  const [file] = await loadFiles(db, ws, id);
  return { file, state: evaluate(file, DEMO_DATE) };
};
const rows = () => db.query<{ to: string; kind: string; says: string; about: string }>(`select person_id as "to", kind, says, about from credentialing.notice where workspace_id = $1 order by seq`, [ws]);
/** Who was told what while this ran: "nora answered", in one order. */
async function told(work: () => Promise<unknown>) {
  const before = (await rows()).length;
  await work();
  return (await rows()).slice(before);
}
const heard = (news: { to: string; kind: string }[]) => news.map((n) => `${n.to} ${n.kind}`).sort();

const approval: DecisionInput = { outcome: "approved", reason: "Everything was checked at the source and nothing is open.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: false, fairnessReviewer: null };
const decide = async (who: string, id: string, input: DecisionInput) => {
  const { file, state } = await load(id);
  return decideFully(as(who), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, state)) });
};
const settle = async (id: string, finding: string, outcome: Outcome) => {
  const found = (await load(id)).state.findings.find((f) => f.id === finding)!;
  return cmd.settleFinding(as("nora"), id, { findingId: finding, fingerprint: found.fingerprint, outcome, reason: "Compared the file with the source record.", identityCheck: "" });
};
const settleKessler = async () => {
  for (const finding of ["discipline/board_action", "discipline/not_disclosed", "claims_history/claims_history"]) ok(await settle("kessler", finding, "for_committee"));
  ok(await settle("kessler", "discipline/mismatch", "explained"));
};
const decided = async () => {
  ok(await decide("brandt", "fenwick", approval));
  return load("fenwick");
};
const asked = async () => {
  ok(await askMarsh());
  return (await load("marsh")).file.requests[0];
};
const askMarsh = (day = DEMO_DATE) => cmd.askApplicant(as("nora", day), "marsh", ["malpractice_cover:okmulgee", "state_drug_registration"], "Please send these so we can finish your file.");

it("has the same kinds in the code and in the database", () => {
  const sql = readFileSync("db/migrations/018_second_review.sql", "utf8");
  const [, list] = /notice_kind_check\s+check \(kind in \(([^)]+)\)\)/.exec(sql)!;
  expect(list.split(", ").map((kind) => kind.replaceAll("'", "")).sort()).toEqual(Object.keys(EMAILED).sort());
});

describe("a change on a file", () => {
  it("tells the applicant what is needed and by when, and nobody else", async () => {
    const news = await told(askMarsh);
    expect(heard(news)).toEqual(["marsh asked"]);
    expect(news[0].says).toBe("We need something from you by Jan 11, 2027: Malpractice coverage, Oklahoma drug registration.");
  });

  it("tells whoever is responsible for the file that an answer came, whoever asked for it", async () => {
    ok(await cmd.askApplicant(as("ike"), "marsh", ["state_drug_registration"], "Please send this document to us."));
    const news = await told(async () => ok(await cmd.sendDocument(as("marsh"), "marsh", "state_drug_registration", null)));
    expect(heard(news)).toEqual(["nora answered"]);
    expect(news[0].says).toMatch(/^Joel Marsh sent ".+"\.$/);
  });

  it("tells the people who can decide it once every line is done, and again when it is done a second time", async () => {
    ok(await cmd.askApplicant(as("nora"), "kessler", ["discipline"], "Please explain your answer to question 3.3."));
    const first = await told(settleKessler);
    expect(heard(first)).toEqual(["osei ready"]); // only the committee can decide this one
    expect(first[0].says).toBe("Renata Kessler-Boyd: the file is ready for the committee.");
    expect(heard(await told(async () => ok(await cmd.sendDocument(as("kessler"), "kessler", "discipline", null))))).toEqual(["nora answered"]);

    const again = await told(async () => {
      for (;;) {
        const { state } = await load("kessler");
        const open = state.findings.find((f) => !f.resolution && f.settledBy.length > 0);
        const line = state.lines.find((l) => l.state === "review");
        if (open) ok(await settle("kessler", open.id, open.settledBy.includes("for_committee") ? "for_committee" : open.settledBy[0]));
        else if (line) ok(await cmd.reviewLine(as("nora"), "kessler", line.id, line.fingerprint));
        else return;
      }
    });
    expect(heard(again)).toEqual(["osei ready"]);
  });

  it("tells the applicant that there is a decision, and the coordinator which one", async () => {
    await settleKessler();
    const news = await told(async () => ok(await decide("osei", "kessler", { ...approval, outcome: "declined", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, grounds: "conduct", fairnessReviewer: "lund" })));
    expect(news.map(({ to, says }) => [to, says])).toEqual([
      ["lund", "Dr. Marcus Osei signed a decision to decline Renata Kessler-Boyd and asks you to review it for discrimination."],
      ["kessler", "There is a decision on your application."],
      ["nora", "Dr. Marcus Osei declined Renata Kessler-Boyd, and Dr. Ingrid Lund confirmed it. The written notice is due by Jan 7, 2027."],
      ["osei", "Dr. Ingrid Lund confirmed your decision to decline Renata Kessler-Boyd. The written notice is due by Jan 7, 2027."],
    ]);
  });

  it("tells whoever is responsible, and not whoever happened to work on it", async () => {
    const news = await told(async () => ok(await decide("brandt", "fenwick", approval)));
    // Alice Fenwick has no person of her own on the sample desk, so nobody hears it as the applicant.
    expect(news.map(({ to, says }) => [to, says])).toEqual([
      ["tessa", "There is a decision on Alice Fenwick, whom you invited."],
      ["nora", "Dr. Helen Brandt approved Alice Fenwick."],
    ]);
  });

  it("tells nobody about work that nobody else has to act on", async () => {
    const [line] = (await load("marsh")).state.lines.filter((l) => l.state === "review");
    expect(await told(async () => ok(await cmd.reviewLine(as("nora"), "marsh", line.id, line.fingerprint)))).toEqual([]);
    expect(await told(async () => ok((await cmd.openRestricted(as("nora"), "kessler", "claims_history")).result))).toEqual([]);
  });

  it("tells nobody about a change that was refused", async () => {
    expect(await told(async () => expect(await cmd.askApplicant(as("nora"), "marsh", ["state_drug_registration"], "short")).toMatchObject({ ok: false }))).toEqual([]);
  });

  it("does not happen when the notice cannot be written", async () => {
    await db.script("create function credentialing.broken() returns trigger language plpgsql as $$ begin raise exception 'the tray is on fire'; end $$; create trigger broken before insert on credentialing.notice for each row execute function credentialing.broken()");
    await expect(askMarsh()).rejects.toThrow("the tray is on fire");
    await db.script("drop trigger broken on credentialing.notice; drop function credentialing.broken()");
    expect((await load("marsh")).file.requests).toEqual([]);
  });
});

describe("monthly monitoring", () => {
  const suspended = { outcome: "answered", answer: { found: true, name: "Grace Lindqvist", status: "Suspended" } };

  it("tells compliance, the medical directors and the coordinator, and does not say what it found", async () => {
    says.answers["lindqvist/ok_medical_board"] = suspended;
    const news = (await told(async () => ok(await cmd.runMonthly(as("ruth"))))).filter((n) => n.says.includes("Lindqvist"));
    expect(heard(news)).toEqual(["brandt found", "lund found", "nora found", "ruth found"]);
    expect(new Set(news.map((n) => n.says))).toEqual(new Set(["There is a new finding about Grace Lindqvist from monthly monitoring."]));
  });

  it("tells the coordinator of the file it was added to", async () => {
    says.answers["calloway/ok_medical_board"] = { outcome: "answered", answer: { found: true, name: "James Calloway", number: "OK-DEMO-27750", status: "Suspended", expires: "2027-09-30" } };
    const news = (await told(async () => ok(await cmd.runMonthly(as("nora"))))).filter((n) => n.says.includes("Calloway"));
    expect(heard(news)).toEqual(["brandt found", "ike found", "lund found", "ruth found"]);
  });

  it("tells nobody when there is nothing new", async () => {
    const names = (await told(async () => ok(await cmd.runMonthly(as("ruth"))))).map((n) => n.says).join();
    expect(names).not.toContain("Rusk");
  });
});

describe("reminders", () => {
  const on = (day: string) => told(() => remind(db, ws, at(day)));

  it("are on the sample desk from the start", async () => {
    const news = (await rows()).filter((n) => ["source_down", "deadline"].includes(n.kind));
    expect(news.map(({ to, says }) => [to, says])).toEqual([
      ["ike", "Owen Tillery: no response on Dec 16, 2026. Source: Oklahoma Board of Osteopathic Examiners. Check again, or verify it manually."],
      ["nora", "Joel Marsh: notify the applicant of missing items by Dec 31, 2026."],
      ["nora", "Samuel Arden: notify the applicant of missing items by Dec 28, 2026."],
    ].sort((a, b) => news.findIndex((n) => n.says === a[1]) - news.findIndex((n) => n.says === b[1])));
  });

  it("come once for each deadline, however often somebody looks", async () => {
    ok(await askMarsh());
    expect((await on("2027-01-05")).filter((n) => n.to === "marsh")).toEqual([]); // six days before
    const news = (await on("2027-01-06")).filter((n) => n.to === "marsh");
    expect(news.map((n) => n.says)).toEqual(["Please send this by Jan 11, 2027: Malpractice coverage, Oklahoma drug registration."]);
    expect(await on("2027-01-06")).toEqual([]);
    expect((await on("2027-01-07")).filter((n) => n.to === "marsh")).toEqual([]);
  });

  it.each([
    ["Complete recredentialing", "Finish the review"],
    ["Complete the file", "Finish the whole file"],
    ["Notify the applicant of missing items", "Tell the applicant what is missing"],
    ["Start all source checks", "Start every source check"],
    ["Make a decision", "Decide"],
  ])("are not sent again because %s has a better name than %s", async (label, stored) => {
    const { file, state } = await load("marsh");
    const news = remindersOn({ file, state: { ...state, clock: { label, dueOn: "2026-12-31", daysLeft: 3 } } }, DEMO_DATE, PEOPLE);
    expect(news.map((n) => n.about)).toContain(`marsh ${stored} 2026-12-31`);
  });

  it("stop once the applicant has sent it", async () => {
    ok(await askMarsh());
    ok(await cmd.sendDocument(as("marsh"), "marsh", "malpractice_cover", "okmulgee"));
    const news = (await on("2027-01-06")).filter((n) => n.to === "marsh");
    expect(news.map((n) => n.says)).toEqual(["Please send this by Jan 11, 2027: Oklahoma drug registration."]);
  });

  it("go to whoever has the next step", async () => {
    const { file, state } = await load("fenwick");
    const soon = { ...state, clock: { label: "Decide", dueOn: "2026-12-30", daysLeft: 2 } };
    const waiting = remindersOn({ file, state: soon }, DEMO_DATE, PEOPLE);
    expect(waiting.map(({ to, says }) => [to, says])).toEqual([["brandt", "Alice Fenwick: decide by Dec 30, 2026."], ["lund", "Alice Fenwick: decide by Dec 30, 2026."]]);
    expect(remindersOn({ file, state: { ...soon, clock: { ...soon.clock, daysLeft: 6 } } }, DEMO_DATE, PEOPLE)).toEqual([]);

    // By January some of the checks are too old to decide on. That is work for the coordinator, who cannot decide.
    expect((await on("2027-01-22")).filter((n) => n.says.startsWith("Alice Fenwick"))).toEqual([]);
    const late = (await on("2027-01-23")).filter((n) => n.says.startsWith("Alice Fenwick"));
    expect(late.map(({ to, says }) => [to, says])).toEqual([["nora", "Alice Fenwick: some items are open, and the decision is due by Jan 28, 2027."]]);
  });

  it("are over once a file is decided, whatever is still open on it", async () => {
    ok(await askMarsh());
    const { file, state } = await load("marsh");
    expect(remindersOn({ file, state }, "2027-01-08", PEOPLE).map((n) => n.to)).toContain("marsh");
    const { decision } = (await decided()).file;
    expect(remindersOn({ file: { ...file, decision }, state }, "2027-01-08", PEOPLE)).toEqual([]);
  });

  it("never ask someone to decide a file they worked on", async () => {
    const { file, state } = await load("fenwick");
    const soon = { ...state, clock: { label: "Decide", dueOn: "2026-12-30", daysLeft: 2 } };
    const worked = { ...file, requests: [{ ...(await asked()), sentBy: "brandt" }] };
    expect(remindersOn({ file: worked, state: soon }, DEMO_DATE, PEOPLE).filter((n) => n.says.includes("decide by")).map((n) => n.to)).toEqual(["lund"]);
  });

  it("leave out a source that was asked today, and a file that is decided", async () => {
    says.answers["tillery/ok_osteopathic_board"] = { outcome: "down" };
    ok(await cmd.runChecks(as("ike"), "tillery", null));
    expect((await rows()).filter((n) => n.kind === "source_down")).toHaveLength(1); // still only the one from December 16
    ok(await decide("brandt", "fenwick", approval));
    expect((await on("2027-01-23")).filter((n) => n.says.startsWith("Alice Fenwick"))).toEqual([]);
  });

  it("come once when two people open the desk at the same moment", async () => {
    const news = await told(() => Promise.all([remind(db, ws, at("2027-01-23")), remind(db, ws, at("2027-01-23"))]));
    expect(new Set(news.map((n) => `${n.to} ${n.about}`)).size).toBe(news.length);
    expect(news.length).toBeGreaterThan(0);
  });
});

describe("a tray", () => {
  it("shows a person their own notices, newest first, and nobody else's", async () => {
    ok(await askMarsh());
    const [marsh, nora] = await Promise.all([loadTray(as("marsh")), loadTray(as("nora"))]);
    expect(marsh.map((n) => [n.kind, n.read])).toEqual([["asked", false], ["signed", false]]);
    expect(nora.some((n) => marsh.some((m) => m.id === n.id))).toBe(false);
    expect(nora.map((n) => n.at)).toEqual(nora.map((n) => n.at).sort().reverse());
    expect(await loadTray(as("nora"), 2)).toHaveLength(2);
  });

  it("shows the last hundred, and older ones for as long as they are new", async () => {
    const before = await loadTray(as("nora"));
    await db.query(`insert into credentialing.notice (workspace_id, id, person_id, kind, about, says, at) select $1::uuid, gen_random_uuid(), 'nora', 'answered', 'x' || n, 'Something came.', '2026-12-28T16:00:00Z' from generate_series(1, 120) n`, [ws]);
    const all = await loadTray(as("nora"));
    expect(all).toHaveLength(120 + before.filter((n) => !n.read).length);
    await markRead(as("nora"), all.map((n) => n.id));
    expect((await countUnread(db, ws)).nora).toBeUndefined();
    expect(await loadTray(as("nora"))).toHaveLength(100);
  });

  it("has nothing in it on another desk", async () => {
    const other = await createWorkspace(db, null);
    ok(await askMarsh());
    expect((await loadTray({ ...as("marsh"), workspaceId: other })).map((n) => n.kind)).toEqual(["signed"]);
  });

  it("counts what each person has not opened", async () => {
    const before = await countUnread(db, ws);
    expect(before).toMatchObject({ nora: 3, ike: 1, brandt: 1, marsh: 1 });
    expect(before.osei).toBeUndefined();
    const [first, ...rest] = (await loadTray(as("nora"))).filter((n) => !n.read);
    await markRead(as("nora"), rest.map((n) => n.id));
    expect(await countUnread(db, ws)).toEqual({ ...before, nora: 1 }); // the one that was not on the list is still new
    await markRead(as("nora"), [first.id]);
    expect(await countUnread(db, ws)).toEqual({ ...before, nora: undefined });
  });

  it("lets a person open their own notice and no other", async () => {
    const [mine] = (await loadTray(as("marsh"))).filter((n) => !n.read);
    expect(await markRead(as("nora"), [mine.id])).toBeNull();
    expect((await countUnread(db, ws)).marsh).toBe(1);
    expect(await markRead(as("marsh"), [mine.id])).toEqual({ caseId: "marsh", kind: "signed" });
    expect((await countUnread(db, ws)).marsh).toBeUndefined();
    expect(await markRead(as("marsh"), ["no such notice"])).toBeNull();
  });

  it("keeps the first time someone opened it", async () => {
    const [mine] = await loadTray(as("marsh"));
    await markRead(as("marsh"), [mine.id]);
    await markRead(as("marsh", "2027-01-20"), [mine.id]);
    const [row] = (await loadToldAbout(db, ws, "marsh")).filter((n) => n.id === mine.id);
    expect(row).toMatchObject({ to: "marsh", readAt: `${DEMO_DATE}T15:00:00Z` });
  });

  it("keeps every word of what someone was told", async () => {
    const refused = "cannot be changed or removed";
    await expect(db.query("update credentialing.notice set says = 'Nothing happened.' where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.query("delete from credentialing.notice where workspace_id = $1", [ws])).rejects.toThrow(refused);
    await expect(db.script("truncate credentialing.notice")).rejects.toThrow(refused);
    await expect(db.script("truncate credentialing.outbox cascade")).rejects.toThrow(refused);
    await markRead(as("marsh"), (await loadTray(as("marsh"))).map((n) => n.id));
    await expect(db.query("update credentialing.notice set read_at = null where workspace_id = $1 and person_id = 'marsh'", [ws])).rejects.toThrow(refused);
    await expect(db.query("update credentialing.notice set read_at = now() where workspace_id = $1 and person_id = 'marsh'", [ws])).rejects.toThrow(refused);
  });

  it("goes away with the desk", async () => {
    await startOver(db, ws, null);
    expect(await rows()).toEqual([]);
  });
});

it("sends no email for the made-up people on the sample desk", async () => {
  ok(await askMarsh());
  expect(await db.query("select id from credentialing.outbox")).toEqual([]);
  expect((await loadTray(as("marsh"))).map((n) => n.email)).toEqual([null, null]);
});
