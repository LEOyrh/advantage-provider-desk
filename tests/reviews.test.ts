// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAudit, loadFiles, loadLastChanges, loadMemberships, loadPeople, loadRuns } from "@/db/load";
import { addDays } from "@/domain/dates";
import type { DecisionInput } from "@/domain/decide";
import { nextSteps } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { answersOf, askedAgain, opensOn, reviewProblems, signBy, waitsForSignature, type Known } from "@/domain/review";
import type { SourceAnswer } from "@/domain/types";
import { DEMO_DATE } from "@/seed/world";
import { confirmPassword } from "@/server/again";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { remind } from "@/server/notices";
import { readPapers, sendAll } from "@/server/papers";
import { startOf } from "@/server/carry";
import { signReview } from "@/server/sign-review";
import { createWorkspace } from "@/server/workspace";
import type { Question, Reply } from "@/sources";
import { PASSWORD } from "./support/accounts";
import { NOW, applicant, here, openForApplicants } from "./support/applicants";
import { reader } from "./support/reader";
import { signingReview, typedFor } from "./support/signing";
import { decideFully, signedTwice } from "./support/decline";

/** The full review: it opens by itself, the provider signs it, everything is checked again, and one that nobody finishes can be ended. */

const says = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("server-only", () => ({}));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => says.answers[`${q.subject.id}/${q.source}`] ?? real.ask(q) };
});
const answer = (who: string, source: string, said: SourceAnswer) => (says.answers[`${who}/${source}`] = { outcome: "answered", answer: said });

openForApplicants();

const GRACE = `lindqvist-review-${DEMO_DATE}`;
const DUE = "2027-03-05";
let ws: string;
beforeEach(async () => {
  says.answers = {};
  ws = await createWorkspace(here.site.db, null);
  await dueOn("lindqvist", DUE); // Close to the end, so she gets the two weeks and can be late.
});

const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, why: RegExp) => expect(result).toEqual({ ok: false, error: expect.stringMatching(why) });
const as = async (id: string, day = DEMO_DATE): Promise<Context> => ({ db: here.site.db, workspaceId: ws, person: (await loadPeople(here.site.db, ws)).find((p) => p.id === id)!, now: new Date(`${day}T18:00:00Z`) });
const load = async (id: string) => (await loadFiles(here.site.db, ws, id))[0];
const state = async (id: string, day = DEMO_DATE) => evaluate(await load(id), day);
const monthly = async (day = DEMO_DATE) => ok(await cmd.runMonthly(await as("ruth", day)));
const reviews = async () => (await loadFiles(here.site.db, ws)).filter((f) => f.record.reason === "recredentialing").map((f) => f.record.id).sort();
const dueOn = (who: string, day: string) => here.site.db.query("update credentialing.membership set next_review_on = $3::date where workspace_id = $1 and provider_id = $2", [ws, who, day]);
const news = (caseId: string) => here.site.db.query<{ to: string; kind: string; says: string }>("select person_id as \"to\", kind, says from credentialing.notice where workspace_id = $1 and case_id = $2 order by seq", [ws, caseId]);

type Change = Parameters<typeof signingReview>[3];
const signing = async (id: string, change: Change = {}) => signingReview(here.site.db, ws, await load(id), change);
const signed = async (id: string, change: Change = {}, day = DEMO_DATE) => signReview(await as(id, day), id, await signing(id, change));

const vote = { votesFor: 5, votesAgainst: 0, noConflicts: true };
const APPROVE: DecisionInput = { outcome: "approved", reason: "Everything on the file is in order again.", grounds: null, reviewInMonths: 36, ...vote, fairnessReviewer: null };
const END: DecisionInput = { outcome: "declined", reason: "Asked three times, and the signature never came.", grounds: "unfinished", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund" };
const decide = async (who: string, id: string, input: DecisionInput, day = DEMO_DATE) => {
  const file = await load(id);
  return decideFully(await as(who, day), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, day))) });
};
/** Everything a coordinator does between the papers and the decision. */
async function work(id: string, day = DEMO_DATE, by?: string) {
  const who = by ?? (await load(id)).record.assignedTo;
  if ((await state(id, day)).lines.some((line) => line.state === "check")) ok(await cmd.runChecks(await as(who, day), id, null));
  for (const f of (await state(id, day)).findings.filter((one) => !one.resolution)) {
    const outcome = (["explained", "accepted_alternative", "not_the_same_person", "for_committee"] as const).find((one) => f.settledBy.includes(one))!;
    ok(await cmd.settleFinding(await as(who, day), id, { findingId: f.id, fingerprint: f.fingerprint, outcome, reason: "We looked at it together.", identityCheck: "Compared the Social Security number online." }));
  }
  for (const line of (await state(id, day)).lines.filter((one) => one.state === "review")) ok(await cmd.reviewLine(await as(who, day), id, line.id, line.fingerprint));
}

describe("a question to a colleague about an item that a new form takes off the file", () => {
  /** She signs that she does not prescribe controlled drugs, so the item is gone. The question about it is still open. */
  const asked = async () => {
    await monthly();
    ok(await cmd.askColleague(await as("nora"), GRACE, "dea", { to: "ruth", question: "Does she still need this registration?" }));
    ok(await signed(GRACE));
    const file = await load(GRACE);
    const now = evaluate(file, DEMO_DATE);
    expect(now.lines.map((line) => line.id)).not.toContain("dea");
    expect(now.leftover.map((e) => e.lineId)).toEqual(["dea"]);
    return file.escalations[0].id;
  };
  it.each([
    ["answered", async (id: string) => cmd.answerColleague(await as("ruth"), GRACE, id, "No, only people who prescribe them do."), "Answered the question about \"DEA registration\": No, only people who prescribe them do."],
    ["withdrawn", async (id: string) => cmd.takeBackQuestion(await as("nora"), GRACE, id), "Withdrew the question about \"DEA registration\"."],
  ])("can still be %s", async (_, close, says) => {
    const id = await asked();
    expect(nextSteps(await state(GRACE), null)).toContain("Waiting for 1 answer from a colleague");
    ok(await close(id));
    expect((await state(GRACE)).leftover).toEqual([]);
    expect((await loadAudit(here.site.db, ws, GRACE)).map((e) => e.summary)).toContain(says);
  });
  it("keeps the chair from signing a decline that could never be confirmed", async () => {
    const id = await asked();
    const wanted = (await state(GRACE)).lines.filter((line) => line.state === "ask_applicant").map((line) => line.id);
    ok(await cmd.askApplicant(await as("nora"), GRACE, wanted, "Please send us a copy of these documents."));
    const late = "2027-06-10";
    expect(await state(GRACE, late)).toMatchObject({ unfinished: true });
    no(await decide("osei", GRACE, END, late), /A question to a colleague is still open/);
    ok(await cmd.takeBackQuestion(await as("nora", late), GRACE, id));
    ok(await decide("osei", GRACE, END, late));
    expect((await load(GRACE)).decision).toMatchObject({ outcome: "declined", fairnessReviewer: "lund" });
  });
});

describe("when it opens", () => {
  it("is six months before the last one runs out, and leaves two weeks to sign at the least", () => {
    expect([opensOn("2027-08-28"), opensOn("2027-03-05")]).toEqual(["2027-03-01", "2026-09-06"]);
    expect(signBy("2027-03-01", "2027-08-28")).toBe("2027-05-30");
    expect(signBy("2026-12-28", "2027-02-02")).toBe("2027-01-11");
    expect(signBy("2027-02-28", "2027-02-02")).toBe("2027-03-14");
  });

  it("is with the monthly check, for everybody whose turn it is, and once", async () => {
    expect(await reviews()).toEqual(["calloway"]);
    await monthly();
    expect(await reviews()).toEqual([`amadi-review-${DEMO_DATE}`, "calloway", GRACE]);
    const [run] = await loadRuns(here.site.db, ws);
    expect(run.results.flatMap((r) => r.reviewId ?? []).sort()).toEqual([`amadi-review-${DEMO_DATE}`, GRACE]);
    expect((await loadAudit(here.site.db, ws, null)).find((e) => e.action === "monitored")!.summary).toMatch(/Opened recredentialing for 2 providers\.$/);
    await monthly("2027-01-28");
    expect(await reviews()).toHaveLength(3);
  });

  it.each([[0, 1], [1, 0]])("counts the days, %i more than 180", async (more, opened) => {
    await dueOn("lindqvist", addDays(DEMO_DATE, 180 + more));
    await monthly();
    expect((await reviews()).filter((id) => id === GRACE)).toHaveLength(opened);
  });

  it("is not for a medical group, which has a contract and no file", async () => {
    await dueOn("cottonwood", "2027-03-01");
    await monthly();
    expect(await reviews()).toEqual([`amadi-review-${DEMO_DATE}`, "calloway", GRACE]);
  });

  it("says what it is, whose it is and by when, and asks them to sign", async () => {
    await monthly();
    const { record, requests, documents, checks } = await load(GRACE);
    expect(record).toMatchObject({ reason: "recredentialing", receivedOn: DEMO_DATE, dueOn: DUE, assignedTo: "nora", subject: { id: "lindqvist" } });
    expect({ documents, checks }).toEqual({ documents: [], checks: [] });
    expect(requests).toMatchObject([{ requirementId: "application", dueOn: "2027-01-11" }]);
    expect((await as(GRACE)).person).toMatchObject({ name: "Grace Lindqvist", role: "applicant", caseId: GRACE });
    expect((await news(GRACE)).map(({ to, kind }) => [to, kind]).sort()).toEqual([[GRACE, "asked"], ["nora", "review"]]);
    expect((await news(GRACE)).map((n) => n.says).join(" ")).toContain("sign by Jan 11, 2027");
    expect(await state(GRACE)).toMatchObject({ unfinished: false, clock: { label: "Complete recredentialing", dueOn: DUE } });
    expect((await loadAudit(here.site.db, ws, GRACE)).map((e) => [e.actor, e.action])).toContainEqual(["system", "review_opened"]);
    // They stay in the network, and claims hears nothing.
    expect((await loadMemberships(here.site.db, ws)).find((m) => m.providerId === "lindqvist")).toMatchObject({ status: "active", nextReviewOn: DUE });
  });

  it("waits while another file about them is open, and comes with the next check after that", async () => {
    answer("lindqvist", "fsmb", { found: true, name: "Grace Lindqvist", actions: [{ on: "2026-12-20", text: "Oklahoma, fine for late paperwork." }] });
    await monthly();
    const found = `lindqvist-${DEMO_DATE}`;
    expect(await reviews()).not.toContain(GRACE);
    await work(found);
    ok(await decide("osei", found, APPROVE));
    await monthly("2027-01-28");
    expect(await reviews()).toContain("lindqvist-review-2027-01-28");
  });
});

describe("the form", () => {
  const known = async () => (await startOf(here.site.db, ws, await load(GRACE))).known;
  const problems = async (change: Record<string, string>) => reviewProblems(await known(), typedFor(await known(), change), DEMO_DATE).map((p) => p.field);
  beforeEach(() => monthly());

  it("asks a doctor seven questions, and none about school or earlier jobs", async () => {
    expect(askedAgain("practitioner").map((s) => s.id)).toEqual(["board", "controlled", "discipline", "privileges", "felony", "limits", "drugs"]);
    expect(askedAgain("organization").map((s) => s.id)).toEqual(["officer", "agencies", "barred"]);
  });
  it("wants every answer, and a sentence where one is needed", async () => {
    expect(reviewProblems(await known(), {}, DEMO_DATE)).toHaveLength(8);
    expect(await problems({})).toEqual([]);
    expect(await problems({ stillRight: "no" })).toEqual(["changed"]);
    expect(await problems({ discipline: "yes" })).toEqual(["disciplineNote"]);
    expect(await problems({ discipline: "yes", disciplineNote: "A fine in Texas in 2021 for late records." })).toEqual([]);
    expect(await problems({ stillRight: "no", changed: "My number is 123-45-6789 since May." })).toEqual(["changed"]);
  });
  it("does not take a name or a number that somebody sends along", async () => {
    const answers = answersOf(await known(), typedFor(await known(), { npi: "1234567893", name: "Somebody Else", specialty: "Surgery" }), DEMO_DATE);
    expect(answers).toMatchObject({ npi: "1990000094", name: "Grace Lindqvist", specialty: "" });
  });

  it("is refused with a question open, without the tick, under another name, or after something changed", async () => {
    no(await signed(GRACE, { typed: { felony: "" } }), /yes or no/);
    no(await signed(GRACE, { agreed: false }), /Check the box/);
    no(await signed(GRACE, { typedName: "Grace Lind" }), /Grace Lindqvist/);
    no(await signed(GRACE, { shown: "x" }), /changed after this page was opened/);
    no(await signReview(await as("nora"), GRACE, await signing(GRACE)), /./);
    no(await signReview(await as(`amadi-review-${DEMO_DATE}`), GRACE, await signing(GRACE)), /./);
    expect((await load(GRACE)).documents).toEqual([]);
  });

  it("becomes a paper on the file that says what they saw and answered, and the request is done", async () => {
    ok(await signed(GRACE, { typed: { stillRight: "no", changed: "I see patients on Fridays too since May.", discipline: "yes", disciplineNote: "A fine in Texas in 2021." } }));
    const { documents, readings, requests } = await load(GRACE);
    expect(documents).toMatchObject([{ kind: "application", title: "Recredentialing form", requestId: requests[0].id }]);
    for (const line of ["Full legal name: Grace Lindqvist", "National Provider Identifier: 1990000094", "What has changed: I see patients on Fridays too since May.", "    Details: A fine in Texas in 2021.", "Signed: Grace Lindqvist"]) expect(documents[0].body).toContain(line);
    expect(readings.length).toBeGreaterThan(5);
    expect(readings.every((r) => r.grounded && r.readBy === "person" && r.reader === GRACE)).toBe(true);
    const now = await state(GRACE);
    expect(waitsForSignature(await load(GRACE), now)).toBe(false);
    expect(now.findings.map((f) => f.kind)).toEqual(expect.arrayContaining(["changed", "declared"]));
    expect(now.findings.find((f) => f.kind === "changed")).toMatchObject({ settledBy: ["explained", "for_committee"], detail: expect.stringContaining("Fridays") });
    expect((await loadAudit(here.site.db, ws, GRACE))[0]).toMatchObject({ actor: GRACE, action: "review_signed" });
    expect((await news(GRACE)).at(-1)).toMatchObject({ to: "nora", kind: "answered" });
    no(await signed(GRACE), /nothing to sign right now/);
  });
  it("says that nothing changed when nothing did", async () => {
    ok(await signed(GRACE));
    expect((await load(GRACE)).documents[0].body).toContain("SECTION 2. IS THIS INFORMATION STILL CORRECT\nYes, everything is correct.");
    expect((await state(GRACE)).findings.filter((f) => f.kind === "changed")).toEqual([]);
  });
});

describe("who owns the organization, on the form", () => {
  const known = (shares: string[]): Known => ({
    subject: { kind: "organization", name: "Ashgrove Home Health", npi: "1990000367", facilityType: "Home health agency", locations: [] },
    owners: shares.map((share, i) => ({ name: `Owner ${String.fromCharCode(65 + i)}`, share })),
    saidYes: [],
    changes: [],
  });
  const SOLD = { stillRight: "no", changed: "Owner A sold their share in May." };

  it("goes by the boxes only while they say that something has changed", () => {
    const two = known(["60", "40"]);
    const typed = typedFor(two, { ...SOLD, owns1: "0", newOwner1: "Anders Quist", newShare1: "60 %" });
    expect(answersOf(two, typed, DEMO_DATE)).toMatchObject({ owners: [{ name: "Owner B", share: "40" }, { name: "Anders Quist", share: "60" }], gone: ["Owner A"] });
    // They changed their mind. What is still in the boxes says nothing.
    expect(answersOf(two, { ...typed, stillRight: "yes" }, DEMO_DATE)).toMatchObject({ owners: two.owners, gone: [], changed: "" });
  });

  it("has room for twenty", () => {
    const full = known(Array.from({ length: 20 }, () => "5"));
    const more = { ...SOLD, newOwner1: "Anders Quist", newShare1: "5" };
    expect(reviewProblems(full, typedFor(full, more), DEMO_DATE)).toEqual([{ field: "newOwner1", text: "List at most 20." }]);
    expect(reviewProblems(full, typedFor(full, { ...more, owns1: "0" }), DEMO_DATE)).toEqual([]);
  });
});

describe("from the signature to the decision", () => {
  it("is a file like any other: papers, every source again, and the next three years", async () => {
    await monthly();
    ok(await signed(GRACE));
    ok(await sendAll(await as(GRACE), GRACE));
    ok(await readPapers(await as(GRACE), GRACE, { reader: reader() }));
    await work(GRACE);
    const now = await state(GRACE);
    expect(now).toMatchObject({ stage: "ready", clock: { label: expect.any(String) } });
    expect(now.lines.filter((line) => line.source).every((line) => line.check?.checkedOn === DEMO_DATE)).toBe(true);
    no(await decide("osei", GRACE, END), /only when recredentialing is past due/);
    ok(await decide(now.route === "committee" ? "osei" : "brandt", GRACE, now.route === "committee" ? APPROVE : { ...APPROVE, votesFor: null, votesAgainst: null }));
    expect((await loadMemberships(here.site.db, ws)).find((m) => m.providerId === "lindqvist")).toMatchObject({ status: "active", since: "2024-06-04", nextReviewOn: "2029-12-28" });
    const [hers] = (await loadLastChanges(here.site.db, ws)).filter((c) => c.entry.providerId === "lindqvist");
    expect(hers.entry).toMatchObject({ status: "in_network", since: "2024-06-04" });
    // And the next check has nothing to open.
    await monthly("2027-01-28");
    expect(await reviews()).toHaveLength(3);
  });

  it("does not keep the committee from acting on a suspension that comes in before they have signed", async () => {
    await monthly("2026-12-27");
    const id = "lindqvist-review-2026-12-27";
    answer("lindqvist", "ok_medical_board", { found: true, name: "Grace Lindqvist", status: "Suspended" });
    await monthly();
    // It is the first thing to do on the file, although no copy of the license is on it yet.
    const [line] = (await state(id)).lines.filter((one) => one.requirement.id === "license");
    expect(line).toMatchObject({ state: "settle", documents: [] });
    const f = line.findings.find((one) => one.kind === "not_in_effect")!;
    ok(await cmd.settleFinding(await as("nora"), id, { findingId: f.id, fingerprint: f.fingerprint, outcome: "for_committee", reason: "For them to weigh.", identityCheck: "" }));
    expect(await state(id)).toMatchObject({ stage: "ready", route: "committee", unfinished: false, barred: [expect.stringContaining("suspended")] });
    // Also when the last day has come and the signature has not. The license is the reason, and not a form.
    expect(await state(id, DUE)).toMatchObject({ stage: "ready", unfinished: false });
    ok(await decide("osei", id, { ...END, grounds: "license", reason: "The board suspended the license this month." }));
    expect((await loadMemberships(here.site.db, ws)).find((m) => m.providerId === "lindqvist")).toMatchObject({ status: "ended" });
  });

  it("compares nothing with a paper that has to come again", async () => {
    await monthly();
    ok(await signed(GRACE));
    ok(await sendAll(await as(GRACE), GRACE));
    ok(await readPapers(await as(GRACE), GRACE, { reader: reader() }));
    ok(await cmd.runChecks(await as("nora"), GRACE, null));
    const file = await load(GRACE);
    const [license] = (await state(GRACE)).lines.filter((one) => one.requirement.id === "license");
    const kinds = (change: Record<string, object>) => {
      const readings = file.readings.map((one) => (one.documentId === license.documents[0].id ? { ...one, ...change[one.field] } : one));
      return evaluate({ ...file, readings }, DEMO_DATE).lines.find((one) => one.id === license.id)!.findings.map((f) => f.kind);
    };
    const another = { license_number: { value: "MD-DEMO-0000" } };
    expect(kinds(another)).toEqual(["mismatch"]);
    expect(kinds({ ...another, license_expires: { grounded: false } }), "somebody has to read it again first").toEqual(["unreadable"]);
  });

  it("does not say that they left something out before they have answered", async () => {
    await monthly("2026-12-27");
    const id = "lindqvist-review-2026-12-27";
    answer("lindqvist", "fsmb", { found: true, name: "Grace Lindqvist", actions: [{ on: "2026-12-20", text: "Oklahoma, fine for late paperwork." }] });
    await monthly();
    const kinds = async () => (await state(id)).findings.map((f) => f.kind);
    expect(await kinds()).toContain("board_action");
    expect(await kinds()).not.toContain("not_disclosed");
    ok(await signed(id));
    expect(await kinds()).toContain("not_disclosed");
  });

  it("is signed by an officer for an organization, whose name nobody has yet", async () => {
    await dueOn("cedarfork", "2027-05-01");
    await monthly();
    const id = (await reviews()).find((one) => one.startsWith("cedarfork"))!;
    expect(await load(id)).toMatchObject({ record: { assignedTo: "ike" }, requests: [{ requirementId: "facility_application" }] });
    no(await signed(id, { typed: { officer: "" } }), /name of the person who will sign/);
    no(await signed(id, { typedName: "Cedar Fork Dialysis Center" }), /Marian Oakes/);
    ok(await signed(id, { typedName: "marian oakes" }));
    const [form] = (await load(id)).documents;
    expect(form).toMatchObject({ kind: "ownership" });
    expect(form.body).toContain("Authorized officer: Marian Oakes, Administrator");
    expect((await state(id)).route).toBe("committee");
  });
});

/** Straight into the database, past every rule of the app. */
const write = async (id: string, day: string, line: { id: string; state: string; findings?: object[]; check?: object | null } = { id: "application", state: "with_applicant" }) => {
  await signedTwice(here.site.db, { workspace_id: ws, case_id: id, decided_by: "osei", decided_on: day, reason: "It was not finished in time.", grounds: "unfinished", votes_for: 0, votes_against: 5, fairness_reviewer: "lund", evidence_hash: "x" });
  await here.site.db.query(
    `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, grounds, votes_for, votes_against, no_conflicts, fairness_reviewer, evidence, evidence_hash)
     values ($1, $2, 'declined', 'committee', 'osei', $3::date, 'It was not finished in time.', 'unfinished', 0, 5, true, 'lund', $4::jsonb, 'x')`,
    [ws, id, day, JSON.stringify({ route: "committee", lines: [line] })],
  );
};

describe("one that nobody finishes", () => {
  const LATE = "2027-03-05";
  const BEFORE = "2027-03-04";
  beforeEach(() => monthly());

  it("can be ended from the day it was due, by the committee and for that reason only", async () => {
    expect((await state(GRACE, BEFORE)).unfinished).toBe(false);
    no(await decide("osei", GRACE, END, BEFORE), /still open/);
    expect(await state(GRACE, LATE)).toMatchObject({ unfinished: true });
    no(await decide("brandt", GRACE, END, LATE), /still open/);
    no(await decide("osei", GRACE, APPROVE, LATE), /file is incomplete/);
    no(await decide("osei", GRACE, { ...END, grounds: "standards" }, LATE), /file is incomplete/);
    no(await decide("osei", GRACE, { ...END, fairnessReviewer: null }, LATE), /second reviewer/);
    ok(await decide("osei", GRACE, END, LATE));
    expect((await loadMemberships(here.site.db, ws)).find((m) => m.providerId === "lindqvist")).toMatchObject({ status: "ended", endedOn: LATE });
    const hers = (await loadLastChanges(here.site.db, ws)).filter((c) => c.entry.providerId === "lindqvist");
    expect(hers.map((c) => [c.entry.status, c.entry.since])).toEqual(hers.map(() => ["out", LATE]));
    expect((await news(GRACE)).filter((n) => n.to === GRACE).at(-1)!.says).toBe("There is a decision on your recredentialing.");
    // They have left, so nobody asks them for another one.
    const before = await reviews();
    await monthly("2027-03-06");
    expect(await reviews()).toEqual(before);
  });

  it("tells the chair once, and never ends anything by itself", async () => {
    const said = async () => (await news(GRACE)).filter((n) => n.to === "osei").map((n) => n.says);
    await remind(here.site.db, ws, new Date(`${BEFORE}T18:00:00Z`));
    expect(await said()).toEqual([]);
    for (const day of [LATE, "2027-03-06", "2027-06-01"]) await remind(here.site.db, ws, new Date(`${day}T18:00:00Z`));
    expect(await said()).toEqual(["Grace Lindqvist did not complete the recredentialing that was due Mar 5, 2027. The committee can remove them from the network."]);
    expect((await loadMemberships(here.site.db, ws)).find((m) => m.providerId === "lindqvist")).toMatchObject({ status: "active" });
  });

  it("goes on when they do it late after all", async () => {
    expect((await state(GRACE, LATE)).unfinished).toBe(true);
    ok(await signed(GRACE, {}, LATE));
    // Now it is the plan's turn to ask for the papers. Whoever was not asked has not missed anything.
    expect((await state(GRACE, LATE)).unfinished).toBe(false);
    no(await decide("osei", GRACE, END, LATE), /still open/);
    const missing = (await state(GRACE, LATE)).lines.filter((line) => line.state === "ask_applicant").map((line) => line.id);
    ok(await cmd.askApplicant(await as("nora", LATE), GRACE, missing, "Please send us these papers."));
    expect((await state(GRACE, LATE)).unfinished).toBe(false);
    expect((await state(GRACE, "2027-04-30")).unfinished).toBe(true);
  });

  it("is not on them when the plan is the one who is late", async () => {
    ok(await signed(GRACE));
    ok(await sendAll(await as(GRACE), GRACE));
    ok(await readPapers(await as(GRACE), GRACE, { reader: reader() }));
    expect(await state(GRACE, "2027-04-30")).toMatchObject({ unfinished: false, stage: "working" });
    no(await decide("osei", GRACE, END, "2027-04-30"), /still open/);
  });

  it("waits for the day they were given, when the review was opened too late", async () => {
    await dueOn("rusk", "2026-12-20");
    await monthly("2026-12-29");
    const id = "rusk-review-2026-12-29";
    expect((await load(id)).requests).toMatchObject([{ dueOn: "2027-01-12" }]);
    expect((await state(id, "2027-01-12")).unfinished).toBe(false);
    expect((await state(id, "2027-01-13")).unfinished).toBe(true);
    await expect(write(id, "2027-01-12")).rejects.toThrow(/only a full review/);
    await write(id, "2027-01-13");
  });

  it("is not a reason either when nothing is missing that they were asked for, whatever the app says", async () => {
    // Their part is done and the plan is at work, or it is about a paper that nobody has asked for.
    for (const state of ["review", "check", "ask_applicant"]) await expect(write(GRACE, LATE, { id: "application", state }), state).rejects.toThrow(/only a full review/);
    await expect(write(GRACE, LATE, { id: "malpractice_cover", state: "with_applicant" })).rejects.toThrow(/only a full review/);
    // Signed one day late, and before anybody had decided.
    ok(await signed(GRACE, {}, LATE));
    await expect(write(GRACE, LATE)).rejects.toThrow(/only a full review/);
  });

  it("is not a reason when they were asked about something else on the same line, whatever the app says", async () => {
    const missing = (more: object) => ({ id: "application/missing", kind: "missing", resolution: null, ...more });
    const line = (findings: object[], check: object | null = null) => ({ id: "application", state: "with_applicant", check, findings });
    for (const finding of [missing({ id: "application/2/missing" }), missing({ id: "application/unreadable", kind: "unreadable" }), missing({ id: "application/out_of_date", kind: "out_of_date" })])
      await expect(write(GRACE, LATE, line([missing({}), finding])), finding.id).rejects.toThrow(/only a full review/);
    // What is settled does not count, and neither does what somebody else has to do.
    await write(GRACE, LATE, line([missing({}), missing({ id: "application/2/missing", resolution: { id: "r" } }), missing({ id: "application/out_of_date", kind: "out_of_date" }), missing({ id: "application/changed", kind: "changed" })], { id: "c" }));
  });

  it("is not a reason when the request was over already, whatever the app says", async () => {
    const [{ id }] = (await load(GRACE)).requests;
    await here.site.db.query("insert into credentialing.request_end (workspace_id, request_id, case_id, ended_on) values ($1, $2, $3, '2027-02-01')", [ws, id, GRACE]);
    await expect(write(GRACE, LATE)).rejects.toThrow(/only a full review/);
  });

  it("is not a reason on a first application, whatever the app says", async () => {
    no(await decide("osei", "tillery", END), /./);
    await expect(write("tillery", LATE)).rejects.toThrow(/only a full review/);
    await expect(write(GRACE, BEFORE)).rejects.toThrow(/only a full review/);
    await write(GRACE, LATE);
  });
});

describe("somebody who applied on this site", () => {
  it("has their papers from the last time, and signs with their password", async () => {
    const robin = await applicant();
    ws = robin.workspaceId;
    ok(await sendAll(await as(robin.caseId), robin.caseId));
    ok(await readPapers(await as(robin.caseId), robin.caseId, { reader: reader() }));
    await work(robin.caseId);
    const before = await state(robin.caseId);
    ok(await decide(before.route === "committee" ? "osei" : "brandt", robin.caseId, before.route === "committee" ? APPROVE : { ...APPROVE, votesFor: null, votesAgainst: null }));
    await dueOn(robin.caseId, "2027-05-01");
    await monthly();

    const id = (await reviews()).find((one) => one !== robin.caseId)!;
    const [first, file] = [await load(robin.caseId), await load(id)];
    // The papers, and what was read from them. Not the application, and nothing that is asked once in a lifetime.
    const once = ["application", "training_letter"];
    const kinds = ({ documents }: typeof file) => documents.map((d) => d.kind).sort();
    expect(kinds(first)).toEqual(expect.arrayContaining(once));
    expect(kinds(file)).toEqual(kinds(first).filter((kind) => !once.includes(kind)));
    expect(file.documents.length).toBeGreaterThan(2);
    expect(file.readings.length).toBeGreaterThan(5);
    for (const doc of file.documents) expect(first.documents.map((d) => d.body)).toContain(doc.body);
    expect(file.documents.map((d) => d.id).filter((one) => first.documents.some((d) => d.id === one))).toEqual([]);
    expect(file).toMatchObject({ checks: [], reviews: [], resolutions: [], decision: null });

    const entered = await confirmPassword(robin.desk(), PASSWORD);
    if (!entered.ok) throw new Error(entered.error);
    const input = await signing(id);
    // The same person, from a session that has ended since they entered the password.
    no(await signReview(await as(id), id, input, { ...entered, account: { ...entered.account, sessionId: "ended" } }), /signed out/);
    expect((await load(id)).documents.some((d) => d.title === "Recredentialing form")).toBe(false);
    ok(await signReview({ ...(await as(id)), now: NOW }, id, input, entered));
    const kept = (await robin.signed()).find((one) => one.caseId === id);
    expect(kept).toMatchObject({ intact: true, document: (await load(id)).documents.find((d) => d.title === "Recredentialing form")!.body });
  });

  it("cannot sign for somebody else on the same desk", async () => {
    const robin = await applicant();
    await monthly();
    const entered = await confirmPassword(robin.desk(), PASSWORD);
    if (!entered.ok) throw new Error(entered.error);
    no(await signReview(await as(GRACE), GRACE, await signing(GRACE), entered), /not yours to sign/);
    expect((await load(GRACE)).documents).toEqual([]);
  });
});
