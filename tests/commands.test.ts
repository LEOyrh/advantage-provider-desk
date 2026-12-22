import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadMemberships, loadRuns } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import type { DecisionInput } from "@/domain/decide";
import type { Outcome } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import { createWorkspace, deleteWorkspace, demoTime } from "@/server/workspace";

/** The whole system against a real Postgres, in memory: commands, constraints and triggers together. */

let db: Db;
let ws: string;
const now = new Date(`${DEMO_DATE}T15:00:00Z`);

beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  ws = await createWorkspace(db);
});

const as = (id: string, space = ws): cmd.Context => ({ db, workspaceId: space, person: PEOPLE.find((p) => p.id === id)!, now });
const load = async (id: string) => {
  const [file] = await loadFiles(db, ws, id);
  return { file, state: evaluate(file, DEMO_DATE) };
};
const ok = (result: cmd.Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: cmd.Result, message: RegExp) => {
  expect(result.ok).toBe(false);
  expect((result as { error: string }).error).toMatch(message);
};

const approval: DecisionInput = {
  outcome: "approved",
  reason: "Everything was checked at the source and nothing is open.",
  grounds: null,
  reviewInMonths: 36,
  votesFor: null,
  votesAgainst: null,
  noConflicts: false,
  fairnessReviewer: null,
};
const vote = { votesFor: 4, votesAgainst: 1, noConflicts: true };

async function settle(id: string, finding: string, outcome: Outcome, extra: Partial<cmd.Settlement> = {}, who = "ike") {
  const { state } = await load(id);
  const found = state.findings.find((f) => f.id === finding)!;
  return cmd.settleFinding(as(who), id, {
    findingId: finding,
    fingerprint: found.fingerprint,
    outcome,
    reason: "Compared the file with the source record.",
    identityCheck: found.kind === "possible_match" ? "Compared with the number on the OIG verify page. It is different." : "",
    ...extra,
  });
}

/** Leaves the discipline and the settlement for the committee, and explains the old name. */
async function settleKessler() {
  for (const finding of ["discipline/board_action", "discipline/not_disclosed", "claims_history/claims_history"]) ok(await settle("kessler", finding, "for_committee", {}, "nora"));
  ok(await settle("kessler", "discipline/mismatch", "explained", {}, "nora"));
}

async function reviewAll(id: string, who = "nora") {
  for (const line of (await load(id)).state.lines.filter((l) => l.state === "review")) ok(await cmd.reviewLine(as(who), id, line.id, line.fingerprint));
}

describe("the opening state", () => {
  it("comes back from the database exactly as it was built", async () => {
    const stored = await loadFiles(db, ws);
    for (const { file } of buildCases()) {
      const same = stored.find((f) => f.record.id === file.record.id)!;
      expect(evaluate(same, DEMO_DATE).progress).toEqual(evaluate(file, DEMO_DATE).progress);
      expect(evaluate(same, DEMO_DATE).evidenceHash).toEqual(evaluate(file, DEMO_DATE).evidenceHash);
    }
  });
  it("keeps one visitor's work away from everyone else", async () => {
    const other = await createWorkspace(db);
    ok(await cmd.decide(as("brandt"), "fenwick", approval));
    const [untouched] = await loadFiles(db, other, "fenwick");
    expect(untouched.decision).toBeNull();
    await deleteWorkspace(db, other);
    expect(await loadFiles(db, other)).toEqual([]);
    expect((await load("fenwick")).file.decision?.outcome).toBe("approved");
  });
});

describe("a file from missing papers to a signature", () => {
  it("goes all the way", async () => {
    const start = (await load("marsh")).state;
    ok(await cmd.readByHand(as("nora"), "marsh", { documentId: "marsh-board", field: "certified_specialty", value: "Adult-Gerontology Primary Care", quote: "Adult-Gerontology Primary Care" }));
    ok(await cmd.askApplicant(as("nora"), "marsh", ["malpractice_cover:okmulgee", "state_drug_registration", "work_history"], "Please send these so we can finish your file."));
    expect((await load("marsh")).state.lines.find((l) => l.id === "malpractice_cover:okmulgee")!.state).toBe("with_applicant");
    expect(start.lines.find((l) => l.id === "malpractice_cover:okmulgee")!.state).toBe("ask_applicant");

    ok(await cmd.sendDocument(as("marsh"), "marsh", "malpractice_cover", "okmulgee"));
    ok(await cmd.sendDocument(as("marsh"), "marsh", "state_drug_registration", null));
    ok(await cmd.sendDocument(as("marsh"), "marsh", "work_history", null));
    ok(await cmd.runChecks(as("nora"), "marsh", null));
    ok(await settle("marsh", "work_history/gap", "explained", {}, "nora"));
    await reviewAll("marsh");

    const { state } = await load("marsh");
    expect(state.stage).toBe("ready");
    expect(state.route).toBe("medical_director");
    ok(await cmd.decide(as("brandt"), "marsh", approval));
    const member = (await loadMemberships(db, ws)).find((m) => m.providerId === "marsh");
    expect(member).toMatchObject({ status: "active", since: DEMO_DATE, nextReviewOn: "2029-12-28" });
  });

  it("keeps the first reading next to the correction", async () => {
    ok(await cmd.readByHand(as("nora"), "marsh", { documentId: "marsh-board", field: "certified_specialty", value: "Adult-Gerontology Primary Care", quote: "Adult-Gerontology Primary Care" }));
    const readings = (await load("marsh")).file.readings.filter((r) => r.field === "certified_specialty");
    expect(readings.map((r) => [r.readBy, r.grounded])).toEqual([["ai", false], ["person", true]]);
  });

  it("holds a person's reading to the same rule as the AI's", async () => {
    no(await cmd.readByHand(as("nora"), "marsh", { documentId: "marsh-board", field: "certified_specialty", value: "Cardiology", quote: "Adult-Gerontology Primary Care" }), /do not show this value/);
  });
});

describe("a source that is down", () => {
  it("can be tried again until it answers", async () => {
    ok(await cmd.runChecks(as("ike"), "tillery", "license:muskogee"));
    expect((await load("tillery")).state.lines.find((l) => l.id === "license:muskogee")!.state).toBe("check");
    ok(await cmd.runChecks(as("ike"), "tillery", "license:muskogee"));
    expect((await load("tillery")).state.lines.find((l) => l.id === "license:muskogee")!.state).toBe("review");
    expect((await load("tillery")).file.checks.filter((c) => c.requirementId === "license").map((c) => c.outcome)).toEqual(["down", "down", "answered"]);
  });
  it("can be checked by hand, and then that person cannot decide", async () => {
    const input = { number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board, spoke with licensing at 10:40" };
    no(await cmd.checkByHand(as("ike"), "tillery", "license:muskogee", { ...input, reference: "phone" }), /How you checked/);
    ok(await cmd.checkByHand(as("ike"), "tillery", "license:muskogee", input));
    await reviewAll("tillery", "ike");
    const [check] = (await load("tillery")).file.checks.filter((c) => c.method === "by_hand");
    expect(check).toMatchObject({ checkedBy: "ike", reference: input.reference });
    ok(await cmd.decide(as("brandt"), "tillery", approval));
  });
});

describe("rules people cannot get around", () => {
  it("keeps every command to the right role", async () => {
    const { state } = await load("fenwick");
    no(await cmd.decide(as("nora"), "fenwick", approval), /Your role/);
    no(await cmd.reviewLine(as("brandt"), "fenwick", "application", state.lines[0].fingerprint), /Your role/);
    no(await cmd.runChecks(as("marsh"), "marsh", null), /Your role/);
    no(await cmd.sendDocument(as("nora"), "marsh", "malpractice_cover", "okmulgee"), /Your role/);
    no((await cmd.openRestricted(as("ruth"), "fenwick", "claims_history")).result, /Your role/);
    no((await cmd.openRestricted(as("marsh"), "marsh", "claims_history")).result, /Your role/);
  });
  it("keeps an applicant inside their own file", async () => {
    no(await cmd.sendDocument(as("marsh"), "kessler", "discipline", null), /your own file/);
  });
  it("refuses a review of evidence that has changed", async () => {
    no(await cmd.reviewLine(as("nora"), "marsh", "application", "0000000000000000"), /evidence changed/);
  });
  it("wants an identity check for a name match, without the number in it", async () => {
    no(await settle("calloway", "exclusion/possible_match", "not_the_same_person", { identityCheck: "" }), /How you compared/);
    no(await settle("calloway", "exclusion/possible_match", "not_the_same_person", { identityCheck: "His number is 123-45-6789, not listed" }), /Leave out the Social Security number/);
    no(await settle("calloway", "exclusion/possible_match", "explained"), /cannot be settled that way/);
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    expect((await load("calloway")).state.route).toBe("medical_director");
  });
  it("sends a file with discipline to the committee and not the medical director", async () => {
    await settleKessler();
    no(await cmd.decide(as("brandt"), "kessler", approval), /goes to the committee/);
    ok(await cmd.decide(as("osei"), "kessler", { ...approval, ...vote, reviewInMonths: 12 }));
    expect((await loadMemberships(db, ws)).find((m) => m.providerId === "kessler")?.nextReviewOn).toBe("2027-12-28");
  });
  it("closes the file once it is decided", async () => {
    ok(await cmd.decide(as("brandt"), "fenwick", approval));
    no(await cmd.decide(as("lund"), "fenwick", approval), /already has a decision/);
    no(await cmd.runChecks(as("nora"), "fenwick", null), /decided and closed/);
  });
  it("asks for a letter again if new evidence arrives after someone settled a problem", async () => {
    ok(await cmd.askApplicant(as("nora"), "kessler", ["discipline"], "Please explain your answer to question 3.3."));
    await settleKessler();
    expect((await load("kessler")).state.stage).toBe("ready");
    ok(await cmd.sendDocument(as("kessler"), "kessler", "discipline", null));
    expect((await load("kessler")).state.stage).toBe("working");
  });
});

describe("the monthly check", () => {
  it("opens a file for the new suspension and for nothing else", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    const [run] = await loadRuns(db, ws);
    const flagged = run.results.filter((r) => r.hits.length > 0);
    expect(flagged.map((r) => r.providerId).sort()).toEqual(["calloway", "hartwell"]);
    const opened = (await loadFiles(db, ws)).filter((f) => f.record.reason === "monitoring");
    expect(opened.map((f) => f.record.subject.id)).toEqual(["hartwell"]);
    no(await cmd.runMonthly(as("ruth")), /already ran today/);
  });

  it("cannot keep a suspended doctor in the network, whatever the vote", async () => {
    ok(await cmd.runMonthly(as("ruth")));
    const id = `hartwell-${DEMO_DATE}`;
    ok(await settle(id, "license:claremore/board_action", "for_committee", {}, "nora"));
    ok(await settle(id, "discipline/board_action", "for_committee", {}, "nora"));
    no(await cmd.decide(as("osei"), id, { ...approval, ...vote }), /cannot be approved. State license: suspended/);
    ok(await cmd.decide(as("osei"), id, { ...approval, outcome: "declined", reviewInMonths: null, grounds: "license", votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund" }));
    expect((await loadMemberships(db, ws)).find((m) => m.providerId === "hartwell")).toMatchObject({ status: "ended", endedOn: DEMO_DATE });
  });

  it("does not ask people to clear the same wrong match every month", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    ok(await cmd.decide(as("brandt"), "calloway", approval));
    ok(await cmd.runMonthly({ ...as("ruth"), now: new Date("2027-01-27T15:00:00Z") }));
    const [run] = await loadRuns(db, ws);
    expect(run.results.find((r) => r.providerId === "calloway")).toMatchObject({ hits: [], knownHits: [expect.stringContaining("OIG")] });
  });

  it("does not flag old discipline the committee already weighed", async () => {
    await settleKessler();
    ok(await cmd.decide(as("osei"), "kessler", { ...approval, ...vote }));
    ok(await cmd.runMonthly({ ...as("ruth"), now: new Date("2027-01-27T15:00:00Z") }));
    const [run] = await loadRuns(db, ws);
    expect(run.results.find((r) => r.providerId === "kessler")?.hits).toEqual([]);
  });
});

describe("the log", () => {
  it("gets one line for each change, and none when nothing changed", async () => {
    const count = async () => (await loadAudit(db, ws, null, 1000)).length;
    const before = await count();
    no(await cmd.decide(as("nora"), "fenwick", approval), /Your role/);
    no(await cmd.decide(as("brandt"), "tillery", approval), /still open/);
    expect(await count()).toBe(before);
    ok(await cmd.decide(as("brandt"), "fenwick", approval));
    expect(await count()).toBe(before + 1);
  });
  it("records who opened a Data Bank result, but never what it said", async () => {
    const { result, answer } = await cmd.openRestricted(as("nora"), "kessler", "claims_history");
    ok(result);
    expect(JSON.stringify(answer)).toContain("bile duct");
    const [latest] = await loadAudit(db, ws, "kessler", 1);
    expect(latest).toMatchObject({ actor: "nora", action: "opened_restricted" });
    await settleKessler();
    ok(await cmd.decide(as("osei"), "kessler", { ...approval, ...vote }));
    ok(await cmd.runMonthly(as("ruth")));
    expect(JSON.stringify([await loadAudit(db, ws, null, 1000), await loadRuns(db, ws)])).not.toMatch(/bile duct|185,000/);
    expect(JSON.stringify((await load("kessler")).state.findings)).not.toMatch(/bile duct|185,000/);
  });
});

/** These go around the app and talk to the database directly. */
describe("the database on its own", () => {
  const sql = (text: string, params: unknown[] = []) => db.query(text, params);

  it("will not change or remove evidence", async () => {
    for (const table of ["document", "reading", "source_check", "line_review", "audit_event", "monitoring_run"]) {
      await expect(sql(`update credentialing.${table} set workspace_id = workspace_id where workspace_id = $1`, [ws]), table).rejects.toThrow(/cannot be changed/);
      await expect(sql(`delete from credentialing.${table} where workspace_id = $1`, [ws]), table).rejects.toThrow(/cannot be changed/);
    }
  });

  const decision = (over: Record<string, unknown> = {}) => {
    const row = {
      workspace_id: ws, case_id: "fenwick", outcome: "approved", route: "medical_director", decided_by: "brandt", decided_on: DEMO_DATE,
      reason: "Everything is in order here.", grounds: null, review_in_months: 36, votes_for: null, votes_against: null, no_conflicts: false,
      fairness_reviewer: null, evidence_hash: "x", evidence: {}, ...over,
    };
    return sql("insert into credentialing.decision select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [JSON.stringify([row])]);
  };

  it("accepts a proper decision, once", async () => {
    await decision();
    await expect(decision()).rejects.toThrow(/duplicate key/);
    await expect(sql("update credentialing.decision set reason = 'Something else entirely.' where workspace_id = $1", [ws])).rejects.toThrow(/cannot be changed/);
  });
  it("will not take a signature from the wrong person", async () => {
    await expect(decision({ decided_by: "ruth" })).rejects.toThrow(/cannot sign/);
    await expect(decision({ decided_by: "nora" })).rejects.toThrow(/cannot sign/);
    await expect(decision({ route: "committee", votes_for: 5, votes_against: 0, no_conflicts: true })).rejects.toThrow(/cannot sign/);
  });
  it("will not take a signature from someone who worked on the file", async () => {
    await sql("insert into credentialing.line_review (workspace_id, id, case_id, line_id, fingerprint, reviewed_by, reviewed_on) values ($1, 'x', 'fenwick', 'dea', 'f', 'brandt', $2::date)", [ws, DEMO_DATE]);
    await expect(decision()).rejects.toThrow(/worked on a file/);
  });
  it("wants a full vote, a statement about conflicts, grounds and a second reviewer", async () => {
    const committee = { route: "committee", decided_by: "osei" };
    await expect(decision(committee)).rejects.toThrow(/check constraint/);
    await expect(decision({ ...committee, votes_for: 2, votes_against: 0, no_conflicts: true })).rejects.toThrow(/check constraint/);
    await expect(decision({ ...committee, votes_for: 5, votes_against: 0 })).rejects.toThrow(/check constraint/);
    const declined = { ...committee, outcome: "declined", review_in_months: null, votes_for: 0, votes_against: 5, no_conflicts: true };
    await expect(decision(declined)).rejects.toThrow(/check constraint/);
    await expect(decision({ ...declined, grounds: "conduct" })).rejects.toThrow(/check constraint/);
    await expect(decision({ ...declined, grounds: "conduct", fairness_reviewer: "osei" })).rejects.toThrow(/check constraint/);
    await expect(decision({ ...declined, grounds: "board_certification_only", fairness_reviewer: "lund" })).rejects.toThrow(/check constraint/);
    await decision({ ...declined, grounds: "conduct", fairness_reviewer: "lund" });
  });
  it("wants a name and a method for a check by hand", async () => {
    const check = (by: string, how: string) =>
      sql(`insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, source, outcome, answer, checked_on, method, checked_by, reference)
           values ($1, 'h', 'tillery', 'license', 'ok_osteopathic_board', 'answered', '{"found":true}', $2::date, 'by_hand', ${by}, ${how})`, [ws, DEMO_DATE]);
    await expect(check("null", "'Phoned the board at 10:40'")).rejects.toThrow(/check constraint/);
    await expect(check("'ike'", "null")).rejects.toThrow(/check constraint/);
    await check("'ike'", "'Phoned the board at 10:40'");
  });
  it("wants an identity check to settle a name match, and takes no other answer for one", async () => {
    const settle = (finding: string, outcome: string, identityCheck: string | null) =>
      sql(`insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, identity_check, resolved_by, resolved_on)
           values ($1, 'r', 'calloway', $2, 'f', $3, 'Looked at both records.', $4, 'ike', $5::date)`, [ws, finding, outcome, identityCheck, DEMO_DATE]);
    await expect(settle("exclusion/possible_match", "not_the_same_person", null)).rejects.toThrow(/check constraint/);
    await expect(settle("exclusion/possible_match", "explained", null)).rejects.toThrow(/check constraint/);
    await settle("exclusion/possible_match", "not_the_same_person", "Compared on the OIG verify page.");
    await expect(sql("delete from credentialing.resolution where workspace_id = $1", [ws])).rejects.toThrow(/cannot be changed/);
  });
  it("closes a decided file to new evidence", async () => {
    await decision();
    await expect(sql("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'late', 'fenwick', 'license', 't', 'b', $2::date)", [ws, DEMO_DATE])).rejects.toThrow(/decided and closed/);
  });
  it("will not link a row to another visitor's file", async () => {
    const other = await createWorkspace(db);
    await sql("delete from credentialing.workspace where id = $1", [other]);
    await expect(sql("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'd', 'fenwick', 'license', 't', 'b', $2::date)", [other, DEMO_DATE])).rejects.toThrow(/foreign key/);
  });
});

describe("demo time", () => {
  it("starts on the demo date and then runs normally", () => {
    const opened = new Date("2027-02-03T04:05:06Z");
    expect(demoTime(opened, opened).toISOString()).toBe(`${DEMO_DATE}T15:00:00.000Z`);
    expect(demoTime(opened, new Date("2027-02-05T04:05:06Z")).toISOString().slice(0, 10)).toBe("2026-12-30");
  });
});
