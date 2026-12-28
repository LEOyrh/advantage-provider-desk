// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles } from "@/db/load";
import { canStillDecline, cannotDecide, type DecisionInput } from "@/domain/decide";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { bestToAsk, canBeAsked, isResponsibleFor, describeHowResolved, lineHistory, canActOn, resolutionSteps } from "@/domain/remedy";
import type { Outcome } from "@/domain/types";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { remindersOn } from "@/domain/notices";
import { createWorkspace } from "@/server/workspace";
import type { Question, Reply } from "@/sources";

/** What happens after something fails: the second check by hand, a question to a colleague, a letter, and the steps people see. */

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

const person = (id: string) => PEOPLE.find((p) => p.id === id)!;
const name = (id: string) => PEOPLE.find((p) => p.id === id)?.name ?? id;
const as = (id: string, day = DEMO_DATE): Context => ({ db, workspaceId: ws, person: person(id), now: new Date(`${day}T15:00:00Z`) });
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, why: RegExp) => expect(result).toMatchObject({ ok: false, error: expect.stringMatching(why) });
const load = async (id: string, day = DEMO_DATE) => {
  const [file] = await loadFiles(db, ws, id);
  return { file, state: evaluate(file, day) };
};
const line = async (id: string, lineId: string) => (await load(id)).state.lines.find((l) => l.id === lineId)!;
const heard = async (kind: string) => (await db.query<{ to: string; says: string }>(`select person_id as "to", says from credentialing.notice where workspace_id = $1 and kind = $2 order by seq`, [ws, kind])).map((n) => [n.to, n.says]);

const approval: DecisionInput = { outcome: "approved", reason: "Everything was checked at the source and nothing is open.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, noConflicts: false, fairnessReviewer: null };
const decide = async (who: string, id: string) => {
  const { file, state } = await load(id);
  return cmd.decide(as(who), id, { ...approval, fingerprint: evidenceHash(evidenceRecord(file, state)) });
};
const settle = async (id: string, finding: string, outcome: Outcome) => {
  const found = (await load(id)).state.findings.find((f) => f.id === finding)!;
  return cmd.settleFinding(as("nora"), id, { findingId: finding, fingerprint: found.fingerprint, outcome, reason: "Compared the file with the source record.", identityCheck: "" });
};
const review = async (who: string, id: string, lineId: string) => cmd.reviewLine(as(who), id, lineId, (await line(id, lineId)).fingerprint);

const LICENSE = "license:muskogee";
const seen = { name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board, licensing desk, 10:40 AM" };
const BOARD = "tillery/ok_osteopathic_board";
const suspended = { outcome: "answered", answer: { found: true, name: "Owen Tillery", number: "DO-DEMO-5512", status: "Suspended", expires: "2027-06-30" } };
/** Long after every check in the samples has run out, and before the license does. */
const LATE = "2027-06-20";
const byHand = (who: string, what: Partial<typeof seen> = {}) => cmd.checkByHand(as(who), "tillery", LICENSE, { ...seen, ...what });
const steps = async (id: string, lineId: string) => {
  const { file, state } = await load(id);
  return resolutionSteps(file, state.lines.find((l) => l.id === lineId)!, name).map((s) => `${s.stands}: ${s.way}`);
};

describe("a check by hand", () => {
  it("counts once a second person has done the same and wrote down the same", async () => {
    ok(await byHand("ike"));
    const first = await line("tillery", LICENSE);
    expect([first.state, first.findings.map((f) => f.kind)]).toEqual(["confirm", ["second_look"]]);
    no(await review("nora", "tillery", LICENSE), /./);
    no(await byHand("ike"), /someone else has to repeat it/);

    ok(await byHand("nora", { name: "owen tillery", reference: "Looked it up on the board's website" }));
    const both = await line("tillery", LICENSE);
    expect(both).toMatchObject({ state: "review", check: { checkedBy: "nora" }, repeat: { checkedBy: "ike" } });
    expect([...peopleWhoWorkedOn((await load("tillery")).file)]).toEqual(expect.arrayContaining(["ike", "nora"]));
  });

  it("does not tell the second person what the first one wrote", async () => {
    ok(await byHand("ike", { status: "On probation", expires: "2020-01-01", number: "WRONG-1", name: "Bob Stranger", reference: "Phoned the board, Ms. Perkins says it has run out" }));
    const { file, state } = await load("tillery");
    const first = state.lines.find((l) => l.id === LICENSE)!;
    const told = JSON.stringify([first.findings, resolutionSteps(file, first, name), describeHowResolved(file, first, name), lineHistory(first, await loadAudit(db, ws, "tillery")), await loadAudit(db, ws, "tillery"), await heard("second_look")]).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id"); // a random id can contain 2020
    for (const secret of ["probation", "2020", "WRONG-1", "Stranger", "Perkins"]) expect(told).not.toContain(secret);
    expect(await heard("second_look")).toEqual([["nora", "Owen Tillery: Ike Sandoval verified an item manually. A second person has to repeat the check."]]);

    ok(await byHand("nora"));
    const after = await load("tillery");
    expect(JSON.stringify(lineHistory(after.state.lines.find((l) => l.id === LICENSE)!, await loadAudit(db, ws, "tillery")))).toContain("Perkins");
  });

  it("is looked at again when the two do not say the same", async () => {
    ok(await byHand("ike"));
    ok(await byHand("nora", { expires: "2027-06-03" }));
    const both = await line("tillery", LICENSE);
    expect([both.state, both.findings.map((f) => f.kind), both.findings[0].detail]).toEqual(["confirm", ["hands_differ"], "They have different values for the end date. One of the two people has to check again."]);
    ok(await byHand("nora"));
    expect((await line("tillery", LICENSE)).state).toBe("review");
  });

  it("notices each thing two people can write down differently", async () => {
    ok(await byHand("ike"));
    for (const [what, word] of [[{ name: "Bob Stranger" }, "name"], [{ number: "DO-DEMO-5521" }, "number"], [{ status: "Inactive" }, "status"]] as const) {
      ok(await byHand("nora", what));
      expect((await line("tillery", LICENSE)).findings[0].detail).toContain(`have different values for the ${word}.`);
    }
  });

  it("gives way to the source once it answers, and to nothing else", async () => {
    ok(await byHand("ike"));
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE)); // still down
    expect(await line("tillery", LICENSE)).toMatchObject({ state: "confirm", check: { method: "by_hand", checkedBy: "ike" } });
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE)); // up again
    expect(await line("tillery", LICENSE)).toMatchObject({ state: "review", check: { method: "automatic" }, repeat: null });
  });

  it("does not count when the first one has got too old, and stays hidden all that time", async () => {
    ok(await byHand("ike"));
    const alone = (await load("tillery", LATE)).state.lines.find((l) => l.id === LICENSE)!;
    expect([alone.state, alone.hidden]).toEqual(["check", true]);
    ok(await cmd.checkByHand(as("nora", LATE), "tillery", LICENSE, seen));
    const late = (await load("tillery", LATE)).state.lines.find((l) => l.id === LICENSE)!;
    expect([late.state, late.repeat, late.hidden]).toEqual(["confirm", null, true]);
  });

  it("is no secret any more once two people did it, even when both are old", async () => {
    ok(await byHand("ike"));
    ok(await byHand("nora"));
    const { file, state } = await load("tillery", LATE);
    const old = state.lines.find((l) => l.id === LICENSE)!;
    expect([old.state, old.hidden]).toEqual(["check", false]);
    const ways = resolutionSteps(file, old, name);
    expect(ways.map((s) => `${s.stands}: ${s.way}`)).toEqual(["now: ask_source", "next: by_hand", "next: repeat", "next: ask_colleague"]);
    expect(ways.map((s) => s.says).join(" ")).not.toContain("differ");
  });

  it("cannot push aside what the source itself said", async () => {
    says.answers[BOARD] = suspended;
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE));
    says.answers[BOARD] = { outcome: "down" };
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE));
    const { file, state } = await load("tillery");
    const still = state.lines.find((l) => l.id === LICENSE)!;
    expect(still).toMatchObject({ state: "settle", check: { answer: { status: "Suspended" } }, findings: [{ kind: "not_in_effect" }] });
    expect(state.route).toBe("committee");
    expect(resolutionSteps(file, still, name).find((s) => s.way === "ask_source")!.note).toBe("It did not respond on Dec 28, 2026. The result from Dec 28, 2026 is still valid.");
    no(await byHand("ike"), /does not need a source check/);
  });

  it("goes to the committee when the source had said something else before it fell silent", async () => {
    says.answers[BOARD] = suspended;
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE));
    says.answers[BOARD] = { outcome: "down" };
    ok(await cmd.runChecks(as("ike", LATE), "tillery", LICENSE));
    // What it said has run out, so now the silence is the problem.
    expect((await load("tillery", LATE)).state.lines.find((l) => l.id === LICENSE)!.findings.map((f) => f.kind)).toEqual(["source_down"]);
    for (const who of ["ike", "nora"]) ok(await cmd.checkByHand(as(who, LATE), "tillery", LICENSE, seen));
    const { state } = await load("tillery", LATE);
    const now = state.lines.find((l) => l.id === LICENSE)!;
    expect([now.state, now.findings.map((f) => f.kind)]).toEqual(["settle", ["board_action"]]);
    expect(now.findings[0].detail).toContain('showed "Suspended" on Dec 28, 2026');
    expect(state.routeReasons.join(" ")).toContain("suspended before");
  });

  it("by one person cannot carry a decision, in the database either", async () => {
    ok(await byHand("ike"));
    no(await decide("brandt", "tillery"), /still open/);
    const { file, state } = await load("tillery");
    const evidence = structuredClone(evidenceRecord(file, state)) as unknown as { lines: { state: string }[] };
    for (const l of evidence.lines) l.state = "done";
    const write = () =>
      db.query(
        `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, review_in_months, evidence, evidence_hash)
         values ($1, 'tillery', 'approved', 'medical_director', 'brandt', $2, 'Everything is in order here.', 36, $3, $4)`,
        [ws, DEMO_DATE, JSON.stringify(evidence), "a".repeat(64)],
      );
    await expect(write()).rejects.toThrow(/repeated by a second person/);
    ok(await byHand("nora"));
    const now = await load("tillery");
    const second = structuredClone(evidenceRecord(now.file, now.state)) as unknown as { lines: { state: string }[] };
    for (const l of second.lines) l.state = "done";
    evidence.lines = second.lines;
    await expect(write()).resolves.toBeDefined();
  });

  it("changes nothing on a file that was decided before", async () => {
    const { file } = await load("fenwick");
    const old = file.checks.find((c) => c.requirementId === "license")!;
    Object.assign(old, { method: "by_hand", checkedBy: "ike", reference: "Phoned the board at 9:15 AM" });
    const kinds = (f: typeof file) => evaluate(f, DEMO_DATE).findings.map((x) => x.kind);
    expect(kinds(file)).toContain("second_look");
    const evidence = structuredClone(evidenceRecord(file, evaluate(file, DEMO_DATE)));
    file.decision = { outcome: "approved", route: "medical_director", decidedBy: "brandt", decidedOn: DEMO_DATE, reason: "In order.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, fairnessReviewer: null, evidence, evidenceHash: evidenceHash(evidence) };
    expect(kinds(file)).not.toContain("second_look");
  });
});

describe("a question to a colleague", () => {
  const ask = (to: string, lineId = "claims_history", question = "Is one settlement of this size unusual for this field?", who = "nora") => cmd.askColleague(as(who), "kessler", lineId, { to, question });

  it("holds the line until the answer is there, and shuts whoever answered out of the decision", async () => {
    ok(await ask("brandt"));
    const [asked] = (await load("kessler")).file.escalations;
    expect(asked).toMatchObject({ lineId: "claims_history", to: "brandt", askedBy: "nora", dueOn: "2026-12-31", reply: null });
    expect((await line("kessler", "claims_history")).state).toBe("with_colleague");
    no(await review("nora", "kessler", "claims_history"), /./);
    no(await settle("kessler", "claims_history/claims_history", "for_committee"), /Wait for the answer or withdraw the question/);
    expect(await heard("escalated")).toEqual([["brandt", "Nora Pell has a question for you about Renata Kessler-Boyd. Please answer by Dec 31, 2026."]]);
    expect(peopleWhoWorkedOn((await load("kessler")).file)).not.toContain("brandt");

    ok(await cmd.answerColleague(as("brandt"), "kessler", asked.id, "Not for a surgeon with twenty years of practice."));
    ok(await settle("kessler", "claims_history/claims_history", "for_committee"));
    expect((await line("kessler", "claims_history")).state).toBe("done");
    expect(peopleWhoWorkedOn((await load("kessler")).file)).toContain("brandt");
    expect(await heard("replied")).toEqual([["nora", "Dr. Helen Brandt answered your question about Renata Kessler-Boyd."]]);
    no(await cmd.answerColleague(as("brandt"), "kessler", asked.id, "Something else after all, on reflection."), /closed/);
  });

  it("goes only to someone who may see the line", async () => {
    for (const who of ["ruth", "ike", "osei", "tessa", "kessler", "nora"]) no(await ask(who), /cannot be asked/);
    no(await ask("nobody"), /Choose someone/);
    for (const who of ["osei", "tessa", "marsh"]) no(await ask(who, "discipline"), /cannot be asked/);
    ok(await ask("ruth", "discipline"));
    no(await ask("ike", "discipline"), /already asked/);
    const lines = (await load("kessler")).state.lines;
    const restricted = lines.find((l) => l.requirement.restricted)!;
    expect([bestToAsk(restricted), canBeAsked(person("lund"), person("nora"), restricted), canBeAsked(person("ruth"), person("nora"), restricted)]).toEqual(["medical_director", true, false]);
  });

  it("always leaves one medical director out of the file, to check a decline", async () => {
    ok(await ask("brandt"));
    no(await ask("lund", "discipline"), /has to stay independent of this file/);
    ok(await ask("brandt", "discipline"));
    for (const { id } of (await load("kessler")).file.escalations) ok(await cmd.answerColleague(as("brandt"), "kessler", id, "I would say that this is common."));
    no(await ask("lund", "discipline"), /has to stay independent of this file/);
    ok(await ask("ruth", "discipline"));
    const { file } = await load("kessler");
    expect(canStillDecline(PEOPLE, peopleWhoWorkedOn(file))).toBe(true);
    expect(canStillDecline(PEOPLE, new Set(["brandt", "lund"]))).toBe(false);
  });

  it("keeps even a file that can only be declined open until it is answered", async () => {
    const calloway = await load("calloway");
    const match = calloway.state.findings.find((f) => f.kind === "possible_match")!;
    ok(await cmd.settleFinding(as("ike"), "calloway", { findingId: match.id, fingerprint: match.fingerprint, outcome: "same_person", reason: "The numbers are the same on both.", identityCheck: "Compared on the verify page" }));
    const { file, state } = await load("calloway");
    expect([state.stage, state.barred.length, cannotDecide(state, person("osei"), new Set(), null)]).toEqual(["ready", 1, null]);
    file.escalations.push({ id: "q", lineId: "discipline", to: "ruth", question: "Is this one ours as well?", askedBy: "ike", askedOn: DEMO_DATE, dueOn: "2026-12-31", reply: null });
    const asked = evaluate(file, DEMO_DATE);
    expect([asked.stage, cannotDecide(asked, person("osei"), new Set(), null)]).toEqual(["working", expect.stringMatching(/answered or withdrawn/)]);
  });

  it("is answered only by the person who was asked, in the database too", async () => {
    ok(await ask("brandt"));
    const [{ id }] = (await load("kessler")).file.escalations;
    no(await cmd.answerColleague(as("lund"), "kessler", id, "I would say that this is common."), /Only the person who was asked/);
    no(await cmd.answerColleague(as("osei"), "kessler", id, "I would say that this is common."), /Your role/);
    const reply = (who: string) => db.query(`insert into credentialing.escalation_reply (workspace_id, case_id, escalation_id, kind, says, replied_by, replied_on) values ($1, 'kessler', $2, 'answered', 'I would say that this is common.', $3, $4)`, [ws, id, who, DEMO_DATE]);
    await expect(reply("lund")).rejects.toThrow(/only the person who was asked/);
    await expect(reply("brandt")).resolves.toBeDefined();
    await expect(db.query("update credentialing.escalation_reply set says = 'Something else entirely.' where workspace_id = $1", [ws])).rejects.toThrow();
    await expect(db.query("delete from credentialing.escalation where workspace_id = $1", [ws])).rejects.toThrow();
  });

  it("can be taken back, and then the line goes on where it was", async () => {
    const before = (await line("kessler", "claims_history")).state;
    ok(await ask("brandt"));
    const [{ id }] = (await load("kessler")).file.escalations;
    no(await cmd.takeBackQuestion(as("brandt"), "kessler", id), /Your role/);
    ok(await cmd.takeBackQuestion(as("nora"), "kessler", id));
    expect((await line("kessler", "claims_history")).state).toBe(before);
    ok(await ask("ruth", "discipline"));
    const other = (await load("kessler")).file.escalations.find((e) => e.lineId === "discipline")!;
    ok(await cmd.takeBackQuestion(as("ike"), "kessler", other.id));
    expect(peopleWhoWorkedOn((await load("kessler")).file)).not.toContain("brandt");
    no(await cmd.answerColleague(as("brandt"), "kessler", id, "I would say that this is common."), /closed/);
    ok(await ask("lund"));
  });

  it("keeps Social Security numbers out, and wants a real question and a real answer", async () => {
    no(await ask("brandt", "claims_history", "Is 123-45-6789 the same person as on this report?"), /Social Security number/);
    for (const short of ["Why?", "\u{1F914}".repeat(9)]) no(await ask("brandt", "claims_history", short), /The question/);
    no(await ask("brandt", "claims_history", "Why? ".repeat(120)), /under 500/);
    ok(await ask("brandt"));
    const [{ id }] = (await load("kessler")).file.escalations;
    no(await cmd.answerColleague(as("brandt"), "kessler", id, "No."), /The answer/);
    no(await cmd.answerColleague(as("brandt"), "kessler", id, "No, 123-45-6789 is another person."), /Social Security number/);
  });

  it("does not stay between two people once it is late", async () => {
    ok(await ask("brandt"));
    const { file } = await load("kessler");
    const [{ id }] = file.escalations;
    const on = (day: string) => remindersOn({ file, state: evaluate(file, day) }, day, PEOPLE).filter((n) => n.about.includes(id)).map((n) => n.to).sort();
    expect(on("2026-12-30")).toEqual([]);
    expect(on("2026-12-31")).toEqual(["brandt"]);
    expect(on("2027-01-01")).toEqual(["brandt", "nora", "ruth"]);
  });

  it("stays with the reviewers when it is about a Data Bank result", async () => {
    ok(await ask("brandt", "claims_history", "Is a settlement of 210,000 dollars usual here?"));
    const [{ id }] = (await load("kessler")).file.escalations;
    ok(await cmd.answerColleague(as("brandt"), "kessler", id, "Yes, 210,000 dollars is not much for this field."));
    expect(JSON.stringify(await loadAudit(db, ws, "kessler"))).not.toContain("210,000");
    const { file, state } = await load("kessler");
    const evidence = evidenceRecord(file, state);
    expect(JSON.stringify(evidence)).not.toContain("210,000");
    file.decision = { outcome: "declined", route: "committee", decidedBy: "osei", decidedOn: DEMO_DATE, reason: "In order.", grounds: "conduct", reviewInMonths: null, votesFor: 0, votesAgainst: 5, fairnessReviewer: "lund", evidence, evidenceHash: evidenceHash(evidence) };
    expect(stillMatches(file)).toBe(true);
    file.escalations[0].reply!.says = "No, that is unusual for this field.";
    expect(stillMatches(file)).toBe(false);
  });

  it("and so does the reason someone gives when they settle one", async () => {
    const found = (await load("kessler")).state.findings.find((f) => f.id === "claims_history/claims_history")!;
    ok(await cmd.settleFinding(as("nora"), "kessler", { findingId: found.id, fingerprint: found.fingerprint, outcome: "for_committee", reason: "One settlement of 185,000 dollars after surgery.", identityCheck: "" }));
    expect(JSON.stringify(await loadAudit(db, ws, "kessler"))).not.toContain("185,000");
    const { file, state } = await load("kessler");
    const evidence = evidenceRecord(file, state);
    expect(JSON.stringify(evidence)).not.toContain("185,000");
    file.decision = { outcome: "declined", route: "committee", decidedBy: "osei", decidedOn: DEMO_DATE, reason: "In order.", grounds: "conduct", reviewInMonths: null, votesFor: 0, votesAgainst: 5, fairnessReviewer: "lund", evidence, evidenceHash: evidenceHash(evidence) };
    expect(stillMatches(file)).toBe(true);
    file.resolutions.at(-1)!.reason = "One settlement of 85,000 dollars after surgery.";
    expect(stillMatches(file)).toBe(false);
  });

  it("stands in the log and in the signed evidence, word for word, when it is about anything else", async () => {
    ok(await ask("ruth", "discipline"));
    expect(JSON.stringify(await loadAudit(db, ws, "kessler"))).toContain("Is one settlement of this size unusual");
    const { file, state } = await load("kessler");
    expect(JSON.stringify(evidenceRecord(file, state))).toContain("Is one settlement of this size unusual");
  });

  it("stops a decision while it is open, in the database too", async () => {
    ok(await cmd.askColleague(as("nora"), "marsh", "work_history", { to: "ruth", question: "Does our policy want this gap in writing?" }));
    const { file, state } = await load("marsh");
    const evidence = structuredClone(evidenceRecord(file, state)) as unknown as { lines: { state: string }[] };
    for (const l of evidence.lines) l.state = "done";
    const insert = () =>
      db.query(
        `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, review_in_months, evidence, evidence_hash)
         values ($1, 'marsh', 'approved', 'medical_director', 'brandt', $2, 'Everything is in order here.', 36, $3, $4)`,
        [ws, DEMO_DATE, JSON.stringify(evidence), "a".repeat(64)],
      );
    const decline = () =>
      db.query(
        `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, grounds, votes_for, votes_against, no_conflicts, fairness_reviewer, evidence, evidence_hash)
         values ($1, 'marsh', 'declined', 'committee', 'osei', $2, 'The gap was never explained to us.', 'conduct', 0, 5, true, 'lund', $3, $4)`,
        [ws, DEMO_DATE, JSON.stringify(evidence), "a".repeat(64)],
      );
    await expect(insert()).rejects.toThrow(/has not answered/);
    await expect(decline()).rejects.toThrow(/has not answered/);
  });

  it("shuts whoever answered out of the decision, in the database too", async () => {
    ok(await cmd.askColleague(as("nora"), "marsh", "work_history", { to: "brandt", question: "Does our policy want this gap in writing?" }));
    const [{ id }] = (await load("marsh")).file.escalations;
    ok(await cmd.answerColleague(as("brandt"), "marsh", id, "Yes, a short letter is enough for this."));
    const { file, state } = await load("marsh");
    const evidence = structuredClone(evidenceRecord(file, state)) as unknown as { lines: { state: string }[] };
    for (const l of evidence.lines) l.state = "done";
    const insert = (who: string) =>
      db.query(
        `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, review_in_months, evidence, evidence_hash)
         values ($1, 'marsh', 'approved', 'medical_director', $2, $3, 'Everything is in order here.', 36, $4, $5)`,
        [ws, who, DEMO_DATE, JSON.stringify(evidence), "a".repeat(64)],
      );
    await expect(insert("brandt")).rejects.toThrow(/worked on a file/);
    await expect(insert("lund")).resolves.toBeDefined();
  });
});

describe("a letter from the applicant", () => {
  const letter = "I looked after my father from March to August 2023 and did not work in that time.";
  const write = (who = "marsh", text = letter, id = "work_history") => cmd.writeLetter(as(who), who, id, null, text);

  it("is taken only for something a person can weigh, and only when we asked", async () => {
    no(await write("kessler", letter, "discipline"), /was not requested/);
    ok(await cmd.askApplicant(as("nora"), "marsh", ["state_drug_registration"], "Please send this so we can finish your file."));
    no(await write("marsh", letter, "state_drug_registration"), /cannot replace this document/);
  });

  it("goes on the file as what they said, and a person still has to settle it", async () => {
    ok(await cmd.askApplicant(as("nora"), "kessler", ["discipline"], "Please explain your answer to question 3.3."));
    no(await write("kessler", "Sorry about that.", "discipline"), /Your letter/);
    no(await write("kessler", "My number is 123-45-6789 and I am sorry about this.", "discipline"), /Social Security number/);
    ok(await write("kessler", "The probation ended in 2021. I did not think that I had to list it, and I should have.", "discipline"));
    const after = await line("kessler", "discipline");
    expect([after.state, after.letters.length]).toEqual(["settle", 1]);
    expect(after.letters[0].body).toContain("The probation ended in 2021.");
    expect(after.letters[0].body).toContain("Renata Kessler-Boyd");
    no(await write("kessler", letter, "discipline"), /was not requested/);
  });
});

describe("the ways out of a line that failed", () => {
  it("are there for every failed line, with one to take now", async () => {
    for (const file of await loadFiles(db, ws)) {
      for (const l of evaluate(file, DEMO_DATE).lines) {
        const ways = resolutionSteps(file, l, name);
        const failed = !["done", "barred"].includes(l.state) && l.findings.some((f) => !f.resolution);
        expect(ways.length > 0, `${file.record.id} ${l.id}`).toBe(failed);
        if (failed) expect(ways.filter((w) => w.stands === "now"), `${file.record.id} ${l.id}`).toHaveLength(1);
      }
    }
  });

  it("lead from a source that is down to a line that passes", async () => {
    expect(await steps("tillery", LICENSE)).toEqual(["now: ask_source", "next: by_hand", "next: repeat", "next: ask_colleague"]);
    ok(await cmd.runChecks(as("ike"), "tillery", LICENSE));
    expect(await steps("tillery", LICENSE)).toEqual(["done: ask_source", "now: by_hand", "next: repeat", "next: ask_colleague"]);
    ok(await byHand("ike"));
    expect(await steps("tillery", LICENSE)).toEqual(["done: ask_source", "done: by_hand", "now: repeat", "next: ask_colleague"]);
    ok(await byHand("nora"));
    expect(await steps("tillery", LICENSE)).toEqual([]);
    ok(await review("nora", "tillery", LICENSE));

    const { file, state } = await load("tillery");
    const passed = state.lines.find((l) => l.id === LICENSE)!;
    expect(passed.state).toBe("done");
    expect(describeHowResolved(file, passed, name)).toEqual(["The Oklahoma Board of Osteopathic Examiners was checked twice and did not respond.", "Ike Sandoval and Nora Pell each verified it manually and recorded the same result."]);
    expect(lineHistory(passed, await loadAudit(db, ws, "tillery")).map((b) => [b.who, b.says.split(".")[0], b.went])).toEqual([
      ["system", "The Oklahoma Board of Osteopathic Examiners did not respond", "wrong"],
      ["ike", "The Oklahoma Board of Osteopathic Examiners did not respond", "wrong"],
      ["ike", "Verified manually", null],
      ["nora", "Verified manually", null],
      ["nora", expect.stringMatching(/^Reviewed/), "right"],
    ]);
  });

  it("say which one is next while someone else has the question", async () => {
    ok(await cmd.askColleague(as("nora"), "kessler", "discipline", { to: "ruth", question: "Does our policy want this in writing?" }));
    const { file, state } = await load("kessler");
    const now = resolutionSteps(file, state.lines.find((l) => l.id === "discipline")!, name).find((s) => s.stands === "now");
    expect(now).toMatchObject({ way: "ask_colleague", note: "Ruth Adair was asked on Dec 28, 2026 and has until Dec 31, 2026." });
  });

  it("say nothing about a line on which nothing went wrong", async () => {
    const { file, state } = await load("fenwick");
    expect(state.lines.flatMap((l) => [...resolutionSteps(file, l, name), ...describeHowResolved(file, l, name)])).toEqual([]);
  });
});

describe("whose turn it is", () => {
  const turn = (l: Line) => ["nora", "ike", "brandt", "ruth", "tessa", "tillery"].filter((id) => PEOPLE.some((p) => p.id === id) && canActOn(person(id), l));
  it("is the other coordinator's after a check by hand, and both can look again when they differ", async () => {
    expect(turn(await line("tillery", LICENSE))).toEqual(["nora", "ike"]);
    ok(await byHand("ike"));
    expect(turn(await line("tillery", LICENSE))).toEqual(["nora"]);
    ok(await byHand("nora", { status: "Inactive" }));
    expect(turn(await line("tillery", LICENSE))).toEqual(["nora", "ike"]);
  });
  it("falls to whoever has the file, and to the other one only when it has to be somebody else", async () => {
    const falls = async () => {
      const { file, state } = await load("tillery");
      return ["nora", "ike", "ruth"].filter((id) => isResponsibleFor(person(id), file, state.lines.find((l) => l.id === LICENSE)!, PEOPLE));
    };
    expect(await falls()).toEqual(["ike"]);
    ok(await byHand("ike"));
    expect(await falls()).toEqual(["nora"]);
    ok(await cmd.askColleague(as("nora"), "tillery", LICENSE, { to: "ruth", question: "Is there another number for this board?" }));
    expect(await falls()).toContain("ruth");
  });
  it("is the colleague's while they have the question", async () => {
    ok(await cmd.askColleague(as("nora"), "tillery", LICENSE, { to: "ruth", question: "Is there another number for this board?" }));
    expect(turn(await line("tillery", LICENSE))).toContain("ruth");
  });
});
