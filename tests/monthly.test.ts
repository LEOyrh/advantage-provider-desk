// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadMemberships, loadRuns } from "@/db/load";
import { longDate } from "@/domain/dates";
import type { DecisionInput } from "@/domain/decide";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { opensOn } from "@/domain/review";
import type { SourceAnswer } from "@/domain/types";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { createWorkspace } from "@/server/workspace";
import type { Question, Reply } from "@/sources";

/** What the monthly check does with answers the samples do not have. Each test puts words in a source's mouth. */

const says = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => says.answers[`${q.target && q.requirementId === "owner_exclusion" ? q.target : q.subject.id}/${q.source}`] ?? real.ask(q) };
});
const answer = (who: string, source: string, said: SourceAnswer | "down") => {
  says.answers[`${who}/${source}`] = said === "down" ? { outcome: "down" } : { outcome: "answered", answer: said };
};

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

const JANUARY = "2027-01-27";
const as = (id: string, day = DEMO_DATE): Context => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(`${day}T15:00:00Z`) });
const load = async (id: string, day = DEMO_DATE) => {
  const [file] = await loadFiles(db, ws, id);
  return { file, state: evaluate(file, day) };
};
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const approval: DecisionInput = { outcome: "approved", reason: "Everything was checked at the source and is in order.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: false, fairnessReviewer: null };
const vote = { votesFor: 4, votesAgainst: 1, noConflicts: true };
const decide = async (who: string, id: string, input: DecisionInput) => {
  const { file, state } = await load(id);
  return cmd.decide(as(who), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, state)) });
};
const run = async (day = DEMO_DATE) => {
  ok(await cmd.runMonthly(as("ruth", day)));
  const [latest] = await loadRuns(db, ws);
  return (id: string) => latest.results.find((r) => r.providerId === id)!;
};
/** Settles every problem and reviews every line, the way a coordinator would. */
async function work(id: string, day = DEMO_DATE) {
  for (;;) {
    const { state } = await load(id, day);
    const open = state.findings.find((f) => !f.resolution && f.settledBy.length > 0);
    const review = state.lines.find((l) => l.state === "review");
    if (open) {
      const outcome = open.kind === "possible_match" ? "not_the_same_person" : open.settledBy.includes("for_committee") ? "for_committee" : open.settledBy[0];
      ok(await cmd.settleFinding(as("ike", day), id, { findingId: open.id, fingerprint: open.fingerprint, outcome, reason: "Compared it with the source record.", identityCheck: open.kind === "possible_match" ? "Compared on the OIG verify page." : "" }));
    } else if (review) ok(await cmd.reviewLine(as("ike", day), id, review.id, review.fingerprint));
    else return;
  }
}
const suspended: SourceAnswer = { found: true, name: "James Calloway", number: "OK-DEMO-27750", status: "Suspended", expires: "2027-09-30" };

describe("the sample network", () => {
  it("has nobody whose recredentialing an earlier run should have opened, and somebody for the next one", async () => {
    const last = (await loadRuns(db, ws)).map((run) => run.ranOn).sort().at(-1)!;
    const underReview = new Set((await loadFiles(db, ws)).filter((file) => file.record.reason === "recredentialing" && !file.decision).map((file) => file.record.subject.id));
    const waiting = (await loadMemberships(db, ws)).filter((one) => one.status === "active" && !underReview.has(one.providerId));
    expect(waiting.filter((one) => opensOn(one.nextReviewOn!) <= last).map((one) => `${one.providerId}, due ${longDate(one.nextReviewOn!)}`)).toEqual([]);
    expect(waiting.filter((one) => opensOn(one.nextReviewOn!) <= DEMO_DATE).map((one) => one.providerId).sort()).toEqual(["amadi", "lindqvist"]);
  });
});

describe("something new about a provider whose file is already open", () => {
  it("goes onto that file, so nobody can approve it without seeing it", async () => {
    answer("calloway", "ok_medical_board", suspended);
    expect((await run())("calloway")).toMatchObject({ caseId: "calloway", hits: expect.arrayContaining([expect.stringContaining("suspended")]) });

    const { file, state } = await load("calloway");
    expect(file.checks.at(-1)!.answer).toMatchObject({ status: "Suspended" });
    expect(state.lines.find((l) => l.id === "license:heartland")!.state).toBe("settle");
    expect((await loadAudit(db, ws, "calloway", 1))[0]).toMatchObject({ actor: "system", action: "found", summary: expect.stringContaining("suspended") });

    await work("calloway");
    expect((await load("calloway")).state).toMatchObject({ route: "committee", stage: "ready" });
    expect(await decide("brandt", "calloway", approval)).toMatchObject({ ok: false });
    expect(await decide("osei", "calloway", { ...approval, ...vote })).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be approved. State license: suspended/) });
  });
  it("is not added twice when the file already has the same answer", async () => {
    const before = (await load("calloway")).file.checks.length;
    expect((await run())("calloway").hits).toHaveLength(1); // the name on the exclusion list, still unsettled
    expect((await load("calloway")).file.checks).toHaveLength(before);
  });
  it("goes on it once the proof there is too old, although it says the same, and nobody hears that it is new", async () => {
    const before = (await load("calloway")).file.checks.length;
    // The name is on the file since December 15, and a check of the list is good for 30 days.
    const day = "2027-01-15";
    expect((await load("calloway", day)).state.lines.find((l) => l.id === "exclusion")!.state).toBe("check");
    expect((await run(day))("calloway").hits).toHaveLength(1);
    const { file, state } = await load("calloway", day);
    expect(state.lines.find((l) => l.id === "exclusion")).toMatchObject({ state: "settle", findings: [{ kind: "possible_match" }] });
    // Two other proofs were too old as well. This month's clean answers take their place.
    expect(file.checks.slice(before).map((c) => c.requirementId)).toHaveLength(3);
    expect(state.findings.filter((f) => f.kind === "out_of_date")).toEqual([]);
    expect((await loadAudit(db, ws, "calloway", 5)).map((e) => e.action)).not.toContain("found");
  });
  it("goes on it when it is good news about something that is open there", async () => {
    answer("calloway", "ok_medical_board", { ...suspended, status: "Active", expires: "2026-12-01" });
    await run();
    const about = async (day: string) => (await load("calloway", day)).state.lines.find((l) => l.id === "license:heartland")!;
    expect((await about(DEMO_DATE)).findings).toMatchObject([{ kind: "not_in_effect" }]);
    answer("calloway", "ok_medical_board", { ...suspended, status: "Active", expires: "2029-09-30" });
    expect((await run("2026-12-29"))("calloway").hits.join()).not.toMatch(/license/);
    expect(await about("2026-12-29")).toMatchObject({ findings: [], check: { answer: { expires: "2029-09-30" } } });
    const { length } = (await load("calloway")).file.checks;
    await run("2026-12-30");
    expect((await load("calloway")).file.checks, "nothing waits for it now").toHaveLength(length);
  });
  it("stays off it when it is good news that nobody waits for, so nobody has to review the line again", async () => {
    const before = (await load("calloway")).file.checks;
    answer("calloway", "ok_medical_board", { ...suspended, status: "Active", expires: "2029-09-30" });
    await run();
    const { file, state } = await load("calloway");
    expect(file.checks).toEqual(before);
    expect(state.lines.find((l) => l.id === "license:heartland")).toMatchObject({ state: "done", check: { answer: { expires: "2027-09-30" } } });
  });
  it("stays off it when a list has let somebody go who was confirmed here, because that ends nothing", async () => {
    const { state } = await load("calloway");
    const match = state.findings.find((f) => f.kind === "possible_match")!;
    ok(await cmd.settleFinding(as("ike"), "calloway", { findingId: match.id, fingerprint: match.fingerprint, outcome: "same_person", reason: "Compared it with the source record.", identityCheck: "Compared on the OIG verify page." }));
    const before = (await load("calloway")).file.checks;
    answer("calloway", "oig_exclusions", { found: false });
    // A look on the same day is not one from a later day, so it would not count anyway.
    const day = "2026-12-29";
    expect((await run(day))("calloway")).toMatchObject({ hits: [], caseId: null });
    const after = await load("calloway", day);
    expect(after.file.checks).toEqual(before);
    expect(after.state.lines.find((l) => l.id === "exclusion")!.state).toBe("barred");
  });
  it("asks nobody again about a name that was ruled out, also when the proof on the file is too old to show it", async () => {
    await work("calloway");
    const { state } = await load("calloway", JANUARY);
    expect(state.lines.find((l) => l.id === "exclusion")!.findings).toMatchObject([{ kind: "out_of_date" }]);
    expect((await run(JANUARY))("calloway")).toMatchObject({ hits: [], caseId: null, knownHits: [expect.stringContaining("James Calloway")] });
  });
  it("leaves the file alone when a source is only down", async () => {
    answer("calloway", "ok_medical_board", "down");
    expect((await run())("calloway").hits.join()).toMatch(/did not respond/);
    expect((await load("calloway")).state.lines.find((l) => l.id === "license:heartland")!.state).toBe("done");
  });
});

describe("what the monthly check notices", () => {
  const clean: SourceAnswer = { found: true, name: "Grace Lindqvist", status: "Active" };
  it.each<[string, string, SourceAnswer]>([
    ["a license with no record any more", "ok_medical_board", { found: false }],
    ["a license with no status", "ok_medical_board", { ...clean, status: undefined }],
    ["a license that ran out", "ok_medical_board", { ...clean, expires: "2026-12-01" }],
    ["a license end date nobody can read", "ok_medical_board", { ...clean, expires: "12/01/2026" }],
    ["a record that belongs to someone else", "ok_medical_board", { ...clean, name: "Grace Lind" }],
    ["an action from years ago that was reported late", "fsmb", { ...clean, status: undefined, actions: [{ on: "2019-03-01", text: "Texas, fine for late records." }] }],
    ["an answer with nothing in it", "fsmb", {} as SourceAnswer],
    ["a late report in the Data Bank", "npdb", { ...clean, status: undefined, actions: [{ on: "2018-01-01", text: "Settlement, $900,000." }] }],
    ["a name on the preclusion list", "cms_preclusion", { found: true }],
  ])("%s", async (_, source, said) => {
    answer("lindqvist", source, said);
    const result = (await run())("lindqvist");
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.caseId).toBe(`lindqvist-${DEMO_DATE}`);
    expect(JSON.stringify([result, await loadAudit(db, ws, null, 1000)])).not.toMatch(/900,000/);
  });
  it("says nothing about a clean answer", async () => {
    answer("lindqvist", "ok_medical_board", clean);
    expect((await run())("lindqvist")).toMatchObject({ hits: [], caseId: null });
  });
  it("lets the medical director close a file that only had a source down", async () => {
    answer("lindqvist", "fsmb", "down");
    await run();
    const id = `lindqvist-${DEMO_DATE}`;
    says.answers = {};
    ok(await cmd.runChecks(as("nora"), id, null));
    await work(id);
    ok(await decide("brandt", id, approval));
  });
});

describe("after the committee looked at a monthly finding", () => {
  const fine: SourceAnswer = { found: true, name: "Grace Lindqvist", actions: [{ on: "2026-12-20", text: "Oklahoma, fine for late paperwork." }] };
  const id = `lindqvist-${DEMO_DATE}`;
  const member = async () => (await loadMemberships(db, ws)).find((m) => m.providerId === "lindqvist")!;
  const keep = async (months = 36) => {
    answer("lindqvist", "fsmb", fine);
    await run();
    await work(id);
    ok(await decide("osei", id, { ...approval, ...vote, reviewInMonths: months }));
  };

  it("asks everything again the next month, and does not bring the same finding back", async () => {
    // Her full review is years away, so nothing else is open.
    await db.query("update credentialing.membership set next_review_on = '2029-01-01' where workspace_id = $1 and provider_id = 'lindqvist'", [ws]);
    const asked = (await run("2026-12-27"))("lindqvist").asked;
    await keep();
    expect((await run(JANUARY))("lindqvist")).toMatchObject({ asked, hits: [], caseId: null });
  });
  it("still notices something else the next month", async () => {
    await keep();
    answer("lindqvist", "oig_exclusions", { found: true, matches: [{ name: "Grace Lindqvist", text: "Excluded in January 2027." }] });
    answer("lindqvist", "fsmb", { ...fine, actions: [...fine.actions!, { on: "2026-12-20", text: "Texas, reprimand." }] });
    const { hits } = (await run(JANUARY))("lindqvist");
    expect(hits).toHaveLength(2);
    expect(hits.join()).toMatch(/Excluded in January 2027.*Texas, reprimand|Texas, reprimand.*Excluded in January 2027/);
  });
  it("never moves the full review further away", async () => {
    const due = (await member()).nextReviewOn;
    await keep();
    expect((await member()).nextReviewOn).toBe(due);
  });
  it("can bring the full review closer", async () => {
    await db.query("update credentialing.membership set next_review_on = '2029-01-01' where workspace_id = $1 and provider_id = 'lindqvist'", [ws]);
    await keep(12);
    expect((await member()).nextReviewOn).toBe("2027-12-28");
  });
});

describe("an owner the profile did not have", () => {
  it("is checked before approval, joins the profile with it, and is asked about every month after", async () => {
    // The document really says it, so the reading is honest. Only the profile is behind.
    const body = (await load("redbud")).file.documents.find((d) => d.kind === "ownership")!.body.replace("2. Victor Stroud, 35%", "2. Victor Stroud, 5%\n  3. Harold Quill, 30%");
    await db.query("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'new-form', 'redbud', 'ownership', 'Facility application and owners', $2, $3::date)", [ws, body, DEMO_DATE]);
    const read = (field: string, value: string, quote: string) =>
      db.query("insert into credentialing.reading (workspace_id, id, case_id, document_id, field, value, quote, read_by, reader, grounded) values ($1, $2, 'redbud', 'new-form', $3, $4, $5, 'ai', 'test', true)", [ws, `${field} ${value}`, field, value, quote]);
    await read("legal_name", "Redbud Trail Home Health", "Redbud Trail Home Health");
    await read("npi", "1990000086", "National Provider Identifier: 1990000086");
    await read("attestation_date", "2026-11-19", "Date signed: November 19, 2026");
    await read("agency_action", "no", "or the end of an agreement?  No");
    await read("barred_people", "no", "barred from a federal health program?  No");
    for (const owner of ["Carol Winslow, 65%", "Victor Stroud, 5%", "Harold Quill, 30%"]) await read("owner", owner, owner);

    ok(await cmd.runChecks(as("ike"), "redbud", null));
    const { state } = await load("redbud");
    expect(state.lines.find((l) => l.targetName === "Harold Quill")!.check).toMatchObject({ target: "harold-quill" });
    await work("redbud");
    ok(await decide("osei", "redbud", { ...approval, ...vote }));

    // The signed file still shows the profile as it was that day.
    const { file } = await load("redbud");
    expect(file.record.subject.kind === "organization" && file.record.subject.owners.map((o) => o.name)).toEqual(["Carol Winslow", "Victor Stroud"]);

    answer("harold-quill", "oig_exclusions", { found: true, matches: [{ name: "Harold Quill", text: "Excluded in January 2027." }] });
    expect((await run(JANUARY))("redbud").hits.join()).toMatch(/Harold Quill/);
    const opened = await load(`redbud-${JANUARY}`, JANUARY);
    expect(opened.state.lines.map((l) => l.targetName)).toEqual(["Harold Quill"]);
  });
});
