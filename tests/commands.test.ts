// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadMemberships, loadRuns } from "@/db/load";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import { canRequest } from "@/domain/remedy";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import type { DecisionInput } from "@/domain/decide";
import type { Outcome } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { LIMITS, addressMark, createWorkspace, demoTime, findWorkspace, hasRoom, mayAskRegistry, mayStartOver, startOver } from "@/server/workspace";
import { decideFully, signedTwice } from "./support/decline";

/** The whole system against a real Postgres, in memory: commands, constraints and triggers together. */

let db: Db;
let ws: string;
const now = new Date(`${DEMO_DATE}T15:00:00Z`);

beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
});
beforeEach(async () => {
  ws = await createWorkspace(db, null);
});

const as = (id: string, space = ws): Context => ({ db, workspaceId: space, person: PEOPLE.find((p) => p.id === id)!, now });
const load = async (id: string) => {
  const [file] = await loadFiles(db, ws, id);
  return { file, state: evaluate(file, DEMO_DATE) };
};
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, message: RegExp) => {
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
const refusals = async () => (await db.query<{ summary: string }>("select summary from credentialing.access_event where workspace_id = $1 and what = 'refused' order by seq", [ws])).map((l) => l.summary);
/** Opens the file, then signs what is on the page. */
async function decide(who: string, id: string, input: DecisionInput) {
  const { file, state } = await load(id);
  return decideFully(as(who), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, state)) });
}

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
      const hash = (f: typeof file) => evidenceHash(evidenceRecord(f, evaluate(f, DEMO_DATE)));
      expect(hash(same)).toBe(hash(file));
    }
  });
  it("keeps one visitor's work away from everyone else", async () => {
    const other = await createWorkspace(db, null);
    ok(await decide("brandt", "fenwick", approval));
    const [untouched] = await loadFiles(db, other, "fenwick");
    expect(untouched.decision).toBeNull();
    await db.query("delete from credentialing.workspace where id = $1", [other]);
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
    ok(await decide("brandt", "marsh", approval));
    const member = (await loadMemberships(db, ws)).find((m) => m.providerId === "marsh");
    expect(member).toMatchObject({ status: "active", since: DEMO_DATE, nextReviewOn: "2029-12-28" });
  });

  it("keeps the first reading next to the correction", async () => {
    ok(await cmd.readByHand(as("nora"), "marsh", { documentId: "marsh-board", field: "certified_specialty", value: "Adult-Gerontology Primary Care", quote: "Adult-Gerontology Primary Care" }));
    const readings = (await load("marsh")).file.readings.filter((r) => r.field === "certified_specialty");
    expect(readings.map((r) => [r.readBy, r.grounded])).toEqual([["ai", false], ["person", true]]);
  });

  it("holds a person's reading to the same rule as the AI's", async () => {
    no(await cmd.readByHand(as("nora"), "marsh", { documentId: "marsh-board", field: "certified_specialty", value: "Cardiology", quote: "Adult-Gerontology Primary Care" }), /does not contain this value/);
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
  it("is dated on the day it is in Oklahoma, in the evening too", async () => {
    const input = { name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board, spoke with licensing at 10:40" };
    ok(await cmd.checkByHand({ ...as("ike"), now: new Date("2026-12-29T03:30:00Z") }, "tillery", "license:muskogee", input));
    expect((await load("tillery")).file.checks.find((c) => c.method === "by_hand")).toMatchObject({ checkedOn: "2026-12-28" });
  });
  it("can be checked by hand by two people, and then neither of them can decide", async () => {
    const input = { name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board, spoke with licensing at 10:40" };
    no(await cmd.checkByHand(as("ike"), "tillery", "license:muskogee", { ...input, reference: "phone" }), /How you checked/);
    ok(await cmd.checkByHand(as("ike"), "tillery", "license:muskogee", input));
    ok(await cmd.checkByHand(as("nora"), "tillery", "license:muskogee", input));
    await reviewAll("tillery", "ike");
    const checks = (await load("tillery")).file.checks.filter((c) => c.method === "by_hand");
    expect(checks).toMatchObject([{ checkedBy: "ike", reference: input.reference }, { checkedBy: "nora" }]);
    for (const who of ["ike", "nora"]) expect(peopleWhoWorkedOn((await load("tillery")).file)).toContain(who);
    ok(await decide("brandt", "tillery", approval));
  });
  it("shows it when the record two people found has another name", async () => {
    for (const who of ["ike", "nora"]) ok(await cmd.checkByHand(as(who), "tillery", "license:muskogee", { name: "Bob Stranger", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board at 10:40" }));
    expect((await load("tillery")).state.lines.find((l) => l.id === "license:muskogee")!.findings.map((f) => f.kind)).toEqual(["mismatch"]);
  });
  it("cannot approve a license two people found to be expired, whatever else is wrong with it", async () => {
    for (const who of ["ike", "nora"]) ok(await cmd.checkByHand(as(who), "tillery", "license:muskogee", { name: "Owen Tillery", number: "WRONG-1", status: "On probation", expires: "2020-01-01", reference: "Phoned the board at 10:40" }));
    for (const f of (await load("tillery")).state.findings) ok(await settle("tillery", f.id, "for_committee"));
    no(await decide("osei", "tillery", { ...approval, ...vote }), /cannot be approved. State license has expired/);
  });
  it("can be asked again after it answered badly, because things change", async () => {
    ok(await cmd.runChecks(as("nora"), "kessler", "discipline"));
    no(await cmd.runChecks(as("nora"), "kessler", "identity"), /no sources to check/);
  });
});

describe("rules people cannot get around", () => {
  it("keeps every command to the right role", async () => {
    const { state } = await load("fenwick");
    no(await decide("nora", "fenwick", approval), /Your role/);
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
    no(await settle("calloway", "exclusion/possible_match", "explained"), /cannot be resolved that way/);
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    expect((await load("calloway")).state.route).toBe("medical_director");
  });
  it("sends a file with discipline to the committee and not the medical director", async () => {
    await settleKessler();
    no(await decide("brandt", "kessler", approval), /needs a committee decision/);
    expect(await refusals()).toEqual(['Tried to approve or decline the provider and was refused. Message: "This file needs a committee decision."']);
    ok(await decide("osei", "kessler", { ...approval, ...vote, reviewInMonths: 12 }));
    expect((await loadMemberships(db, ws)).find((m) => m.providerId === "kessler")?.nextReviewOn).toBe("2027-12-28");
  });
  it("keeps someone who worked on a file from deciding it, and writes down that they tried", async () => {
    await db.query("insert into credentialing.line_review (workspace_id, id, case_id, line_id, fingerprint, reviewed_by, reviewed_on) values ($1, 'x', 'fenwick', 'dea', 'f', 'brandt', $2::date)", [ws, DEMO_DATE]);
    no(await decide("brandt", "fenwick", approval), /You worked on this file/);
    expect(await refusals()).toEqual(['Tried to approve or decline the provider and was refused. Message: "You worked on this file, so someone else has to make the decision."']);
  });
  it("closes the file once it is decided", async () => {
    ok(await decide("brandt", "fenwick", approval));
    no(await decide("lund", "fenwick", approval), /decision has already been made/);
    no(await cmd.runChecks(as("nora"), "fenwick", null), /closed because a decision has been made/);
  });
  it("asks for a letter again if new evidence arrives after someone settled a problem", async () => {
    ok(await cmd.askApplicant(as("nora"), "kessler", ["discipline"], "Please explain your answer to question 3.3."));
    await settleKessler();
    expect((await load("kessler")).state.stage).toBe("ready");
    ok(await cmd.sendDocument(as("kessler"), "kessler", "discipline", null));
    expect((await load("kessler")).state.stage).toBe("working");
  });
});

describe("what a separate review of the code found", () => {
  const no5: DecisionInput = { ...approval, outcome: "declined", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, grounds: "conduct", fairnessReviewer: "lund" };

  it("counts asking the applicant and asking a source as work on the file", async () => {
    ok(await cmd.askApplicant(as("ike"), "marsh", ["state_drug_registration"], "Please send this document to us."));
    expect([...peopleWhoWorkedOn((await load("marsh")).file)]).toEqual(["ike"]);
    ok(await cmd.runChecks(as("ike"), "tillery", "license:muskogee"));
    expect((await load("tillery")).file.checks.at(-1)!.checkedBy).toBe("ike");
  });
  it("takes a second reviewer who could decide files, and nobody else", async () => {
    await settleKessler();
    for (const id of ["kessler", "ruth", "ike", "nobody-here"]) no(await decide("osei", "kessler", { ...no5, fairnessReviewer: id }), /second reviewer/);
    ok(await decide("osei", "kessler", no5));
  });
  it("lets the committee decline a clean file, with a vote", async () => {
    no(await decide("osei", "fenwick", { ...no5, votesFor: null, votesAgainst: null }), /Record the committee's vote/);
    ok(await decide("osei", "fenwick", no5));
    expect((await load("fenwick")).file.decision).toMatchObject({ route: "committee", votesAgainst: 5 });
  });
  it("can ask for a paper again when the one that came is no longer good", async () => {
    const line = "malpractice_cover:okmulgee";
    const at = (id: string, day: string) => ({ ...as(id), now: new Date(`${day}T15:00:00Z`) });
    ok(await cmd.askApplicant(as("nora"), "marsh", [line], "Please send this document to us."));
    no(await cmd.askApplicant(as("nora"), "marsh", [line], "Please send this document to us."), /already requested/);
    ok(await cmd.sendDocument(as("marsh"), "marsh", "malpractice_cover", "okmulgee"));
    no(await cmd.sendDocument(as("marsh"), "marsh", "malpractice_cover", "okmulgee"), /was not requested/);
    ok(await cmd.askApplicant(at("nora", "2027-07-02"), "marsh", [line], "Your policy ended. Please send the new one."));
  });
  it("wants a value in a form the rules can use", async () => {
    const read = (field: string, value: string, quote: string) => cmd.readByHand(as("nora"), "fenwick", { documentId: field === "policy_expires" ? "fenwick-insurance" : "fenwick-application", field, value, quote });
    no(await read("policy_expires", "07/01/2027", "07/01/2026 to 07/01/2027"), /Write it as 2027-06-30/);
    no(await read("discipline_disclosed", "Yes", "3.1 Are you certified by a specialty board?  Yes"), /copy the whole question/);
    no(await read("job", "2019-09 to present at Riverside Family Clinic", "09/2019 to present   Riverside Family Clinic"), /To correct a list/);
    no(await read("policy_expires", "2027-07-01", "07/01/2026 to 07/01/2027"), /copy the whole line/);
    no(await read("policy_expires", "2026-07-01", "Policy period:    07/01/2026 to 07/01/2027"), /does not look like the end date/);
    ok(await read("policy_expires", "2027-07-01", "Policy period:    07/01/2026 to 07/01/2027"));
  });
  it("does not let a yes on the form be turned into a no with a longer quote", async () => {
    const { file } = await load("fenwick");
    const form = file.documents.find((d) => d.id === "fenwick-application")!.body;
    for (const [field, question] of [["board_certified", "3.1 Are"], ["prescribes_controlled", "3.2 Do"]]) {
      const quote = form.slice(form.indexOf(question), form.indexOf("3.4 Has"));
      expect(quote).toMatch(/Yes[^]*No\s*$/);
      no(await cmd.readByHand(as("nora"), "fenwick", { documentId: "fenwick-application", field, value: "no", quote }), /copy the whole question/);
    }
    expect((await load("fenwick")).file.readings).toEqual(file.readings);
  });
  it("stops one desk from filling the database", async () => {
    const [{ lines }] = await db.query<{ lines: number }>("select count(*)::int as lines from credentialing.audit_event where workspace_id = $1", [ws]);
    await db.query("insert into credentialing.audit_event (workspace_id, at, actor, action, summary) select $1::uuid, now(), 'nora', 'opened', 'Again.' from generate_series(1, $2::int)", [ws, LIMITS.changes - lines - 1]);
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    no(await cmd.runChecks(as("nora"), "marsh", null), /limit of 2000 changes/);
    no(await cmd.runMonthly(as("ruth")), /limit of 2000 changes/);
  });
  it("stops one desk from filling the database with people on rosters", async () => {
    const [{ lines }] = await db.query<{ lines: number }>("select ((select count(*) from credentialing.roster_line where workspace_id = $1) + (select count(*) from credentialing.staff_answer where workspace_id = $1))::int as lines", [ws]);
    const more = (n: number) => db.query("insert into credentialing.staff_answer (workspace_id, id, npi, name, asked_on, found) select $1::uuid, gen_random_uuid(), '1990000' || lpad(i::text, 3, '0'), 'Somebody Else', '2026-12-28', false from generate_series(1, $2::int) i", [ws, n]);
    for (let left = LIMITS.people - lines - 1; left > 0; left -= 900) await more(Math.min(left, 900));
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    await more(1);
    no(await cmd.runChecks(as("nora"), "marsh", null), /3000 roster entries/);
  });
  it.each(["123-45-6789", "123456789", "123.45.6789", "123 - 45 - 6789", "123\u201345\u20136789", "SSN123-45-6789", "123 45 6789", "\uff11\uff12\uff13-45-6789", "123    45    6789", "123.....45.....6789", "1 2 3 4 5 6 7 8 9", "1-2-3-4-5-6-7-8-9"])("keeps a Social Security number out of the file: %s", async (number) => {
    no(await settle("calloway", "exclusion/possible_match", "not_the_same_person", { identityCheck: `His number is ${number}, not listed` }), /Leave out the Social Security number/);
    const check = { name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board at 10:40" };
    for (const field of ["name", "number", "status", "reference"]) no(await cmd.checkByHand(as("ike"), "tillery", "license:muskogee", { ...check, [field]: `Active ${number}` }), /Leave out the Social Security number/);
  });
  it("does not resolve an issue whose evidence changed since the page was opened", async () => {
    no(await settle("calloway", "exclusion/possible_match", "not_the_same_person", { fingerprint: "the page from this morning" }), /evidence changed while this page was open/);
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
  });
  it("never asks the applicant about a Data Bank result, whatever is wrong with it", async () => {
    const { file } = await load("fenwick");
    const about = (requirementId: string) => {
      file.checks.find((c) => c.requirementId === requirementId)!.answer!.name = "Bob Stranger";
      const line = evaluate(file, DEMO_DATE).lines.find((l) => l.requirement.id === requirementId)!;
      expect(line.findings.map((f) => f.kind)).toEqual(["mismatch"]);
      return [canRequest(line, file), canRequest({ ...line, state: "ask_applicant" }, file)];
    };
    expect(about("discipline")).toEqual([true, true]);
    expect(about("claims_history")).toEqual([false, false]);
  });
  it("opens a Data Bank result to the coordinator of the file and to whoever decides, and nobody else can request it", async () => {
    const open = async (who: string) => (await cmd.openRestricted(as(who), "kessler", "claims_history")).result;
    expect((await load("kessler")).file.record.assignedTo).toBe("nora");
    for (const who of ["nora", "brandt", "lund", "osei"]) ok(await open(who));
    no(await open("ike"), /assigned to this file/);
    ok(await cmd.runChecks(as("ike"), "kessler", "discipline"));
    no(await cmd.runChecks(as("ike"), "kessler", "claims_history"), /assigned to this file/);
    no(await open("ike"), /assigned to this file/);
    ok(await cmd.runChecks(as("nora"), "kessler", "claims_history"));
  });
  it("leaves the Data Bank out when a coordinator checks all sources on a file that is not theirs", async () => {
    const report = async () => (await load("marsh")).state.lines.find((l) => l.id === "claims_history")!;
    expect((await report()).state).toBe("check");
    ok(await cmd.runChecks(as("ike"), "marsh", null));
    expect((await report()).state).toBe("check");
    no(await cmd.runChecks(as("ike"), "marsh", null), /no sources to check/);
    ok(await cmd.runChecks(as("nora"), "marsh", null));
    expect((await report()).state).toBe("review");
  });
  it("lets nobody resolve, review or ask about a Data Bank result that they may not open", async () => {
    const refused = /assigned to this file/;
    const found = (await load("kessler")).state.findings.find((f) => f.id === "claims_history/claims_history")!;
    const resolve = (who: string) => cmd.settleFinding(as(who), "kessler", { findingId: found.id, fingerprint: found.fingerprint, outcome: "for_committee", reason: "The committee should weigh this report.", identityCheck: "" });
    no(await cmd.askColleague(as("ike"), "kessler", "claims_history", { to: "brandt", question: "Is this report about the same operation?" }), refused);
    ok(await cmd.askColleague(as("nora"), "kessler", "claims_history", { to: "brandt", question: "Is this report about the same operation?" }));
    const [{ id }] = (await load("kessler")).file.escalations;
    no(await cmd.takeBackQuestion(as("ike"), "kessler", id), refused);
    ok(await cmd.takeBackQuestion(as("nora"), "kessler", id));
    no(await resolve("ike"), refused);
    ok(await resolve("nora"));
    ok(await cmd.runChecks(as("nora"), "marsh", null));
    const clean = (await load("marsh")).state.lines.find((l) => l.id === "claims_history")!;
    expect(clean.state).toBe("review");
    no(await cmd.reviewLine(as("ike"), "marsh", clean.id, clean.fingerprint), refused);
    ok(await cmd.reviewLine(as("nora"), "marsh", clean.id, clean.fingerprint));
  });
  it("does not take a phone or NPI number for one", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person", { identityCheck: "Phoned 405-555-0134 about NPI 1990000053, compared on the OIG page." }));
  });
  it("stores the record a decision rests on, and its hash can be made again from what is stored", async () => {
    await settleKessler();
    ok(await decide("osei", "kessler", { ...approval, ...vote }));
    const { file } = await load("kessler");
    expect(evidenceHash(file.decision!.evidence)).toBe(file.decision!.evidenceHash);
    expect(stillMatches(file)).toBe(true);
    expect(JSON.stringify(file.decision!.evidence)).not.toMatch(/bile duct|185,000/);
  });
});

describe("what a reader of the docs found", () => {
  it("does not take a signature for evidence that changed since the page was opened", async () => {
    const { file, state } = await load("fenwick");
    const page = { ...approval, fingerprint: evidenceHash(evidenceRecord(file, state)) };
    // Nora asks the board again and signs for the new answer while Dr. Brandt still has the old page open.
    await db.query(
      `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
       select workspace_id, 'again', case_id, requirement_id, target, source, outcome, answer || '{"expires":"2028-06-30"}', checked_on, method, 'nora'
       from credentialing.source_check where workspace_id = $1 and case_id = 'fenwick' and requirement_id = 'license'`,
      [ws],
    );
    const line = (await load("fenwick")).state.lines.find((l) => l.requirement.id === "license")!;
    ok(await cmd.reviewLine(as("nora"), "fenwick", line.id, line.fingerprint));
    expect((await load("fenwick")).state.stage).toBe("ready");

    const brandt = as("brandt");
    no(await cmd.decide(brandt, "fenwick", page), /evidence changed while this page was open/);
    ok(await decide("brandt", "fenwick", approval));
  });
});

describe("room for every visitor", () => {
  const add = (n: number, over: { from?: string; created?: string; used?: string } = {}) =>
    db.query(
      "insert into credentialing.workspace (id, opened_from, created_at, last_used_at) select gen_random_uuid(), $2, now() - $3::interval, now() - $4::interval from generate_series(1, $1::int)",
      [n, over.from ?? null, over.created ?? "2 hours", over.used ?? "2 hours"],
    );
  beforeEach(() => db.query("delete from credentialing.workspace where id <> $1", [ws]));

  it("stops one address without stopping the others", async () => {
    await add(LIMITS.fromOneAddressADay, { from: "loop" });
    expect(await hasRoom(db, "loop")).toBe(false);
    expect(await hasRoom(db, "someone else")).toBe(true);
  });
  it("counts a copy someone started over toward the same address", async () => {
    await add(LIMITS.fromOneAddressADay - 1, { from: "loop" });
    const first = await createWorkspace(db, "loop");
    const second = (await startOver(db, first, "loop"))!;
    expect(await findWorkspace(db, first)).toBeNull();
    expect(await findWorkspace(db, second)).not.toBeNull();
    expect(await hasRoom(db, "loop")).toBe(false);
  });
  const later = (hours: number) => db.query("update credentialing.workspace set created_at = created_at - make_interval(mins => $1::int), opened_at = array(select one - make_interval(mins => $1::int) from unnest(opened_at) one)", [hours * 60]);
  it("counts every time someone starts over, for a day", async () => {
    await add(LIMITS.fromOneAddressADay - 3, { from: "loop" });
    let copy = await createWorkspace(db, "loop");
    for (let i = 0; i < 2; i++) {
      expect(await mayStartOver(db, "loop")).toBe(true);
      copy = (await startOver(db, copy, "loop"))!;
    }
    expect(await mayStartOver(db, "loop")).toBe(false);
    expect(await hasRoom(db, "loop")).toBe(false);
    expect(await mayStartOver(db, "someone else")).toBe(true);
    // The copy is from yesterday by now, and so is everything before it.
    await later(25);
    expect(await mayStartOver(db, "loop")).toBe(true);
    await startOver(db, copy, "loop");
    expect(await db.query("select cardinality(opened_at) as opened from credentialing.workspace where opened_from = 'loop' and created_at > now() - interval '1 hour'")).toEqual([{ opened: 1 }]);
  });
  /** Starts over until the app says no, or `most` times. */
  const startOverAndOver = async (copy: string, from: string, most: number = LIMITS.fromOneAddressADay * 2) => {
    let times = 0;
    for (; times < most && (await mayStartOver(db, from)); times++) copy = (await startOver(db, copy, from))!;
    return { copy, times };
  };
  it("counts the last 24 hours, whenever somebody begins", async () => {
    const first = await createWorkspace(db, "loop");
    await later(23.9);
    const before = await startOverAndOver(first, "loop", LIMITS.fromOneAddressADay - 5);
    // The first copy is more than a day old by now. The ones after it are twelve minutes old.
    await later(0.2);
    const after = await startOverAndOver(before.copy, "loop");
    expect(before.times + after.times).toBe(LIMITS.fromOneAddressADay);
  });
  it("lets somebody start over again a day after they used it all up, also when the mark of their address has changed since", async () => {
    const monday = await startOverAndOver(await createWorkspace(db, "monday"), "monday");
    expect(monday.times).toBe(LIMITS.fromOneAddressADay - 1);
    await later(22);
    const tuesday = await startOverAndOver(monday.copy, "tuesday");
    expect(tuesday.times).toBe(1);
    await later(3);
    expect(await mayStartOver(db, "tuesday")).toBe(true);
  });
  it("lets somebody start over a few times every day, for as long as they like", async () => {
    let copy = await createWorkspace(db, "loop");
    for (let day = 1; day <= 8; day++) {
      for (let i = 0; i < LIMITS.fromOneAddressADay / 4; i++) {
        expect(await mayStartOver(db, "loop"), `day ${day}`).toBe(true);
        copy = (await startOver(db, copy, "loop"))!;
      }
      // They stop at five in the afternoon and begin again at nine.
      await later(16);
    }
  });
  it("gives no new questions to the registry for starting over, or for doing it twice at once", async () => {
    let copy = await createWorkspace(db, "loop");
    for (let asked = 0; asked < LIMITS.lookups; asked++) {
      expect(await mayAskRegistry(db, copy), String(asked)).toBe(true);
      if (asked % 20 === 0) copy = (await startOver(db, copy, "loop"))!;
    }
    expect(await mayAskRegistry(db, copy)).toBe(false);
    const both = await Promise.all([startOver(db, copy, "loop"), startOver(db, copy, "loop")]);
    expect(both.filter((made) => made === null)).toHaveLength(1);
    expect(await mayAskRegistry(db, both.find((made) => made !== null)!)).toBe(false);
  });
  it("slows down when everyone comes at once", async () => {
    await add(LIMITS.fromEveryoneAMinute, { created: "10 seconds", used: "10 seconds" });
    expect(await hasRoom(db, "someone else")).toBe(false);
  });
  it("never takes away a copy someone used today, however many come after it", async () => {
    await add(LIMITS.workspaces);
    expect(await hasRoom(db, "someone else")).toBe(false);
    expect(await findWorkspace(db, ws)).not.toBeNull();
  });
  it("makes room by removing the ones idle for longest", async () => {
    await db.query("update credentialing.workspace set last_used_at = now() - interval '5 days', created_at = now() - interval '9 days' where id = $1", [ws]);
    await add(LIMITS.workspaces - 1, { used: "2 days", created: "3 days" });
    expect(await hasRoom(db, "someone else")).toBe(true);
    expect(await findWorkspace(db, ws)).toBeNull();
  });
  it("keeps a copy alive while someone uses it", async () => {
    await db.query("update credentialing.workspace set last_used_at = now() - interval '13 days', created_at = now() - interval '20 days' where id = $1", [ws]);
    await findWorkspace(db, ws);
    const [row] = await db.query<{ fresh: boolean }>("select last_used_at > now() - interval '1 minute' as fresh from credentialing.workspace where id = $1", [ws]);
    expect(row.fresh).toBe(true);
  });
  it("does not store the address", () => {
    expect(addressMark("203.0.113.7")).toMatch(/^[0-9a-f]{64}$/);
    expect(addressMark("203.0.113.7")).not.toBe(addressMark("203.0.113.8"));
    const marks = ["AUTH_SECRET", "DATABASE_URL", "POSTGRES_URL"].map((name) => {
      vi.stubEnv(name, `only in ${name}`);
      const mark = addressMark("203.0.113.7");
      vi.unstubAllEnvs();
      return mark;
    });
    expect(new Set([...marks, addressMark("203.0.113.7")]).size).toBe(4); // any of the three makes it secret
  });
  it("treats a made-up cookie as no visitor", async () => {
    for (const id of ["-".repeat(36), "x", "", undefined]) expect(await findWorkspace(db, id)).toBeNull();
  });
});

describe("monthly monitoring", () => {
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
    ok(await settle(id, "license:claremore/not_in_effect", "for_committee", {}, "nora"));
    ok(await settle(id, "discipline/board_action", "for_committee", {}, "nora"));
    no(await decide("osei", id, { ...approval, ...vote }), /cannot be approved. State license: suspended/);
    ok(await decide("osei", id, { ...approval, outcome: "declined", reviewInMonths: null, grounds: "license", votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund" }));
    expect((await loadMemberships(db, ws)).find((m) => m.providerId === "hartwell")).toMatchObject({ status: "ended", endedOn: DEMO_DATE });
  });

  it("does not ask people to clear the same wrong match every month", async () => {
    ok(await settle("calloway", "exclusion/possible_match", "not_the_same_person"));
    ok(await decide("brandt", "calloway", approval));
    ok(await cmd.runMonthly({ ...as("ruth"), now: new Date("2027-01-27T15:00:00Z") }));
    const [run] = await loadRuns(db, ws);
    expect(run.results.find((r) => r.providerId === "calloway")).toMatchObject({ hits: [], knownHits: [expect.stringContaining("OIG")] });
  });

  it("does not flag old discipline the committee already weighed", async () => {
    await settleKessler();
    ok(await decide("osei", "kessler", { ...approval, ...vote }));
    ok(await cmd.runMonthly({ ...as("ruth"), now: new Date("2027-01-27T15:00:00Z") }));
    const [run] = await loadRuns(db, ws);
    expect(run.results.find((r) => r.providerId === "kessler")?.hits).toEqual([]);
  });
});

describe("the log", () => {
  it("gets one line for each change, and none when nothing changed", async () => {
    const count = async () => (await loadAudit(db, ws, null, 1000)).length;
    const before = await count();
    no(await decide("nora", "fenwick", approval), /Your role/);
    no(await decide("brandt", "tillery", approval), /still open/);
    expect(await count()).toBe(before);
    ok(await decide("brandt", "fenwick", approval));
    // The decision, and what the directory and claims were told because of it.
    expect(await count()).toBe(before + 2);
  });
  it("names the person who did it, and when", async () => {
    const latest = async (id: string) => (await loadAudit(db, ws, id, 1))[0];
    const second = `${now.toISOString().slice(0, 19)}Z`;
    ok(await cmd.askApplicant(as("ike"), "marsh", ["state_drug_registration"], "Please send this document to us."));
    expect(await latest("marsh")).toMatchObject({ actor: "ike", at: second });
    ok(await decide("brandt", "fenwick", approval));
    const [then, signed] = await loadAudit(db, ws, "fenwick", 2);
    expect([then, signed]).toMatchObject([{ actor: "system", action: "told", at: second }, { actor: "brandt", action: "decided", at: second }]);
  });
  it("records who opened a Data Bank result, but never what it said", async () => {
    const { result, answer } = await cmd.openRestricted(as("nora"), "kessler", "claims_history");
    ok(result);
    expect(JSON.stringify(answer)).toContain("bile duct");
    const [latest] = await loadAudit(db, ws, "kessler", 1);
    expect(latest).toMatchObject({ actor: "nora", action: "opened_restricted" });
    await settleKessler();
    ok(await decide("osei", "kessler", { ...approval, ...vote }));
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

  const decision = async (over: Record<string, unknown> = {}, second = false) => {
    const row = {
      workspace_id: ws, case_id: "fenwick", outcome: "approved", route: "medical_director", decided_by: "brandt", decided_on: DEMO_DATE,
      reason: "Everything is in order here.", grounds: null, review_in_months: 36, votes_for: null, votes_against: null, no_conflicts: false,
      fairness_reviewer: null, evidence_hash: "x", evidence: { route: "medical_director", lines: [{ id: "license", state: "done" }] }, ...over,
    };
    if (second) await signedTwice(db, row);
    return sql("insert into credentialing.decision overriding user value select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [JSON.stringify([row])]);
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
  it("will not take a second reviewer who worked on the file", async () => {
    await sql("insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, resolved_by, resolved_on) values ($1, 'r', 'fenwick', 'x', 'f', 'explained', 'Looked at both records.', 'lund', $2::date)", [ws, DEMO_DATE]);
    await expect(decision({ route: "committee", decided_by: "osei", outcome: "declined", review_in_months: null, votes_for: 0, votes_against: 5, no_conflicts: true, grounds: "conduct", fairness_reviewer: "lund" })).rejects.toThrow(/worked on a file/);
  });
  it.each([
    ["asked the applicant", "insert into credentialing.applicant_request (workspace_id, id, case_id, requirement_id, message, sent_by, sent_on, due_on) values ($1, 'q', 'fenwick', 'dea', 'm', 'brandt', $2::date, $2::date)"],
    ["asked a source", "insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, source, outcome, checked_on, method, checked_by) values ($1, 's', 'fenwick', 'dea', 'dea', 'down', $2::date, 'automatic', 'brandt')"],
    ["read a value", "insert into credentialing.reading (workspace_id, id, case_id, document_id, field, value, quote, read_by, reader, grounded) values ($1, 'v', 'fenwick', 'fenwick-dea', 'dea_number', 'x', 'x', 'person', 'brandt', true)"],
  ])("counts someone who %s as having worked on it", async (_, statement) => {
    await sql(statement, statement.includes("$2") ? [ws, DEMO_DATE] : [ws]);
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
    await expect(decision({ ...declined, votes_for: 3, votes_against: 2, grounds: "conduct", fairness_reviewer: "lund" })).rejects.toThrow(/check constraint/);
    await expect(decision({ ...committee, votes_for: 2, votes_against: 3, no_conflicts: true })).rejects.toThrow(/check constraint/);
    for (const id of ["kessler", "ruth", "nora"]) await expect(decision({ ...declined, grounds: "conduct", fairness_reviewer: id }), id).rejects.toThrow(/cannot check a decision for discrimination/);
    await expect(decision({ ...declined, grounds: "board_certification_only", fairness_reviewer: "lund" })).rejects.toThrow(/check constraint/);
    await expect(decision({ ...declined, grounds: "conduct", fairness_reviewer: "lund", reason: "No.             " })).rejects.toThrow(/check constraint/);
    await decision({ ...declined, grounds: "conduct", fairness_reviewer: "lund" }, true);
  });
  it("will not take a decision that the evidence inside it does not support", async () => {
    const lines = (...states: string[]) => states.map((state, i) => ({ id: String(i), state }));
    for (const evidence of [{}, { route: "medical_director", lines: [] }, { route: "medical_director", lines: "none" }]) await expect(decision({ evidence }), JSON.stringify(evidence)).rejects.toThrow(/has to carry the evidence/);
    await expect(decision({ evidence: { route: "committee", lines: lines("done") } })).rejects.toThrow(/goes to the committee/);
    for (const state of ["review", "barred", "check"]) await expect(decision({ evidence: { route: "medical_director", lines: lines("done", state) } }), state).rejects.toThrow(/anything open cannot be approved/);
    const committee = { route: "committee", decided_by: "osei", votes_for: 0, votes_against: 5, no_conflicts: true, evidence: { route: "committee", lines: lines("done", "barred") } };
    await expect(decision({ ...committee, votes_for: 5, votes_against: 0 })).rejects.toThrow(/anything open cannot be approved/);
    await decision({ ...committee, outcome: "declined", review_in_months: null, grounds: "excluded", fairness_reviewer: "lund" }, true);
  });
  it("will not approve someone confirmed on an exclusion list, whatever the evidence says", async () => {
    await sql(`insert into credentialing.resolution (workspace_id, id, case_id, finding_id, fingerprint, outcome, reason, identity_check, resolved_by, resolved_on)
               values ($1, 'r', 'calloway', 'exclusion/possible_match', 'f', 'same_person', 'It is the same person.', 'Compared on the OIG verify page.', 'ike', $2::date)`, [ws, DEMO_DATE]);
    await expect(decision({ case_id: "calloway" })).rejects.toThrow(/exclusion list cannot be approved/);
  });
  it("will not empty a table of evidence", async () => {
    for (const table of ["audit_event", "decision", "source_check", "deployment", "workspace"]) await expect(sql(`truncate credentialing.${table} cascade`), table).rejects.toThrow(/cannot be changed or removed/);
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
    for (const empty of ["", "          ", "Looked."]) await expect(settle("exclusion/possible_match", "not_the_same_person", empty)).rejects.toThrow(/check constraint/);
    await settle("exclusion/possible_match", "not_the_same_person", "Compared on the OIG verify page.");
    await expect(sql("delete from credentialing.resolution where workspace_id = $1", [ws])).rejects.toThrow(/cannot be changed/);
  });
  it("closes a decided file to new evidence", async () => {
    await decision();
    await expect(sql("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'late', 'fenwick', 'license', 't', 'b', $2::date)", [ws, DEMO_DATE])).rejects.toThrow(/decided and closed/);
  });
  it("will not link a row to another visitor's file", async () => {
    const other = await createWorkspace(db, null);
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
