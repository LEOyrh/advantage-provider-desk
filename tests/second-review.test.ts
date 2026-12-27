// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormState } from "@/app/actions";
import { SignedDecision } from "@/components/signed";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadAudit, loadFiles, loadLastChanges, loadMemberships } from "@/db/load";
import { addDays } from "@/domain/dates";
import { cannotDecide, type DecisionInput } from "@/domain/decide";
import { nextSteps, routeWords } from "@/domain/describe";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { remindersOn } from "@/domain/notices";
import { waitsForPerson } from "@/domain/overview";
import { openDecline, waitingDecline } from "@/domain/second-review";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import * as cmd from "@/server/commands";
import type { Context, Result } from "@/server/context";
import { confirmDecline, sendBackDecline, withdrawDecline } from "@/server/declines";
import { remind } from "@/server/notices";
import { createWorkspace } from "@/server/workspace";
import type { Question, Reply } from "@/sources";

/** A decline between its two signatures: who can end it and how, what ends it by itself, and who gets to know of it. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/queue",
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
const says = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => says.answers[`${q.subject.id}/${q.source}`] ?? real.ask(q) };
});
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));
const actions = await import("@/app/actions");

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  says.answers = {};
  ws = await createWorkspace(db, null);
});

const NEXT = addDays(DEMO_DATE, 1);
const person = (id: string) => PEOPLE.find((p) => p.id === id)!;
const as = (id: string, day = DEMO_DATE): Context => ({ db, workspaceId: ws, person: person(id), now: new Date(`${day}T15:00:00Z`) });
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, why: RegExp) => expect(result).toEqual({ ok: false, error: expect.stringMatching(why) });
const load = async (id: string) => (await loadFiles(db, ws, id))[0];
const state = async (id: string, day = DEMO_DATE) => evaluate(await load(id), day);
const last = async (id: string) => (await load(id)).proposedDeclines.at(-1)!;
const news = (caseId: string) => db.query<{ to: string; kind: string; says: string }>(`select person_id as "to", kind, says from credentialing.notice where workspace_id = $1 and case_id = $2 order by seq`, [ws, caseId]);
const refusals = async () => (await db.query<{ summary: string }>("select summary from credentialing.access_event where workspace_id = $1 and what = 'refused' order by seq", [ws])).map((l) => l.summary);
const logged = async (caseId: string) => (await loadAudit(db, ws, caseId)).map((e) => [e.actor, e.action]);

const WHY = "The committee does not accept the explanation for the wrong answer.";
const DECLINE: DecisionInput = { outcome: "declined", reason: WHY, grounds: "conduct", reviewInMonths: null, votesFor: 1, votesAgainst: 4, noConflicts: true, fairnessReviewer: "lund" };
const APPROVE: DecisionInput = { outcome: "approved", reason: "Everything was checked and nothing is open.", grounds: null, reviewInMonths: 12, votesFor: 4, votesAgainst: 1, noConflicts: true, fairnessReviewer: null };
const decide = async (who: string, id: string, input: DecisionInput, day = DEMO_DATE) => {
  const file = await load(id);
  return cmd.decide(as(who, day), id, { ...input, declines: file.proposedDeclines.length, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, day))) });
};
const settle = async (id: string, finding: string, outcome: string, day = DEMO_DATE) => {
  const { fingerprint } = (await state(id, day)).findings.find((f) => f.id === finding)!;
  ok(await cmd.settleFinding(as("nora", day), id, { findingId: finding, fingerprint, outcome, reason: "Compared it with what the source has.", identityCheck: "Compared the Social Security number online." } as never));
};
/** Everything a coordinator has to do on the file of Dr. Kessler-Boyd. */
const prepare = async () => {
  for (const finding of ["discipline/board_action", "discipline/not_disclosed", "claims_history/claims_history"]) await settle("kessler", finding, "for_committee");
  await settle("kessler", "discipline/mismatch", "explained");
};
/** The chair signs, and it waits for Dr. Lund. Returns what the page of the file carries. */
const propose = async (id = "fenwick", input: Partial<DecisionInput> = {}, day = DEMO_DATE) => {
  ok(await decide("osei", id, { ...DECLINE, ...input }, day));
  return (await last(id)).id;
};
/** A doctor in the network whose license the board has suspended. The monthly check finds it. */
const HARTWELL = `hartwell-${DEMO_DATE}`;
const suspended = async () => {
  ok(await cmd.runMonthly(as("ruth")));
  for (const finding of ["license:claremore/not_in_effect", "discipline/board_action"]) await settle(HARTWELL, finding, "for_committee");
  return propose(HARTWELL, { grounds: "license", votesFor: 0, votesAgainst: 5 });
};
const place = async (id: string) => (await loadMemberships(db, ws)).find((m) => m.providerId === id);

describe("after the committee chair has signed a decline", () => {
  it("keeps the file open and tells only the second reviewer", async () => {
    await prepare();
    const before = (await news("kessler")).length;
    expect(await decide("osei", "kessler", DECLINE)).toEqual({ ok: true, message: "Signed. The decline becomes final when Dr. Ingrid Lund has confirmed it." });
    const file = await load("kessler");
    expect(file.decision).toBeNull();
    expect(file.proposedDeclines).toEqual([
      { id: expect.any(String), by: "osei", on: DEMO_DATE, reason: WHY, grounds: "conduct", votesFor: 1, votesAgainst: 4, reviewer: "lund", evidenceHash: evidenceHash(evidenceRecord(file, evaluate(file, DEMO_DATE))), end: null },
    ]);
    expect((await news("kessler")).slice(before)).toEqual([{ to: "lund", kind: "second_review", says: "Dr. Marcus Osei signed a decision to decline Renata Kessler-Boyd and asks you to review it for discrimination." }]);
    expect((await logged("kessler")).filter(([who]) => who === "osei")).toEqual([["osei", "proposed"]]);
  });

  it("changes nothing in the network until the second reviewer confirms it, and then everything that follows from a decline", async () => {
    const id = await suspended();
    const told = await loadLastChanges(db, ws);
    expect(await place("hartwell")).toMatchObject({ status: "active", endedOn: null });
    expect(told.filter((c) => c.entry.providerId === "hartwell").map((c) => c.entry.status)).not.toContain("out");
    expect(await confirmDecline(as("lund", NEXT), HARTWELL, id)).toEqual({ ok: true, message: "Confirmed. The decline is final. The written notice is due by Jan 8, 2027." });
    const file = await load(HARTWELL);
    expect(file.decision).toMatchObject({ outcome: "declined", route: "committee", decidedBy: "osei", decidedOn: NEXT, fairnessReviewer: "lund", reason: WHY, grounds: "license", votesFor: 0, votesAgainst: 5 });
    expect(file.proposedDeclines).toMatchObject([{ on: DEMO_DATE, end: { kind: "confirmed", by: "lund", on: NEXT, reason: null } }]);
    expect(file.decision!.evidenceHash).toBe(file.proposedDeclines[0].evidenceHash);
    expect(stillMatches(file)).toBe(true);
    expect(await place("hartwell")).toMatchObject({ status: "ended", endedOn: NEXT });
    const hers = (await loadLastChanges(db, ws)).filter((c) => c.entry.providerId === "hartwell");
    expect(hers.map((c) => [c.entry.status, c.entry.since])).toEqual(hers.map(() => ["out", NEXT]));
    expect(hers.length).toBeGreaterThan(0);
    // The hospital where she works hears of it as well, as it always has.
    expect((await state("persimmon", NEXT)).lines.find((l) => l.targetName === "Lena Hartwell")).toMatchObject({ check: { answer: { found: false } } });
    const [final] = (await loadAudit(db, ws, HARTWELL)).filter((e) => e.action === "decided");
    expect(final).toMatchObject({ actor: "lund", summary: `Reviewed the decision to decline Lena Hartwell for discrimination and confirmed it, so it is final. Dr. Marcus Osei gave this reason: ${WHY}`, detail: { noticeDueOn: "2027-01-08" } });
  });

  it("tells the applicant, the coordinator and the chair once it is final", async () => {
    await prepare();
    const id = await propose("kessler");
    const before = (await news("kessler")).length;
    ok(await confirmDecline(as("lund"), "kessler", id));
    expect((await news("kessler")).slice(before)).toEqual([
      { to: "kessler", kind: "decided", says: "There is a decision on your application." },
      { to: "nora", kind: "decided", says: "Dr. Marcus Osei declined Renata Kessler-Boyd, and Dr. Ingrid Lund confirmed it. The written notice is due by Jan 7, 2027." },
      { to: "osei", kind: "decided", says: "Dr. Ingrid Lund confirmed your decision to decline Renata Kessler-Boyd. The written notice is due by Jan 7, 2027." },
    ]);
  });

  it("takes no other decision, an approval or a second decline", async () => {
    await propose();
    const file = await load("fenwick");
    for (const who of ["brandt", "osei", "lund"]) expect(cannotDecide(evaluate(file, DEMO_DATE), person(who), peopleWhoWorkedOn(file), openDecline(file)), who).toMatch(/waiting for the second review/);
    no(await decide("brandt", "fenwick", { ...APPROVE, votesFor: null, votesAgainst: null }), /waiting for the second review/);
    no(await decide("osei", "fenwick", APPROVE), /waiting for the second review/);
    no(await decide("osei", "fenwick", { ...DECLINE, fairnessReviewer: "brandt" }), /waiting for the second review/);
    expect((await load("fenwick")).proposedDeclines).toHaveLength(1);
  });
});

describe("who can answer it", () => {
  it.each(["osei", "brandt", "nora", "ruth", "kessler", "tessa"])("refuses %s, and writes down that they tried", async (who) => {
    await prepare();
    const id = await propose("kessler");
    const why = ["osei", "brandt"].includes(who) ? /Only the second reviewer named on this decline can confirm it or send it back/ : /Your role does not have permission/;
    no(await confirmDecline(as(who), "kessler", id), why);
    no(await sendBackDecline(as(who), "kessler", id, "The reason does not match the evidence."), why);
    expect(await refusals()).toEqual([expect.stringMatching(/^Tried to confirm the decline and was refused/), expect.stringMatching(/^Tried to send the decline back and was refused/)]);
    expect(await load("kessler")).toMatchObject({ decision: null, proposedDeclines: [{ end: null }] });
  });
  it("lets only the chair who signed it withdraw it", async () => {
    const id = await propose();
    no(await withdrawDecline(as("lund"), "fenwick", id), /Your role does not have permission/);
    const other = { ...as("osei"), person: { ...person("osei"), id: "brandt" } };
    no(await withdrawDecline(other, "fenwick", id), /Only the person who signed this decline can withdraw it/);
    expect(await refusals()).toHaveLength(2);
    ok(await withdrawDecline(as("osei"), "fenwick", id));
  });
  it("refuses a second reviewer who has worked on the file in the meantime", async () => {
    const id = await propose();
    // Asking somebody is not part of the evidence, so the decline still stands.
    await db.query("insert into credentialing.applicant_request (workspace_id, id, case_id, requirement_id, message, sent_by, sent_on, due_on) values ($1, 'q', 'fenwick', 'dea', 'm', 'lund', $2::date, $2::date)", [ws, DEMO_DATE]);
    no(await confirmDecline(as("lund"), "fenwick", id), /You worked on this file/);
  });
  it("takes an answer once, and only to the decline that was on the page", async () => {
    const first = await propose();
    ok(await sendBackDecline(as("lund"), "fenwick", first, "The vote was counted before everybody was there."));
    no(await confirmDecline(as("lund"), "fenwick", first), /no longer waiting for a review/);
    const second = await propose();
    no(await confirmDecline(as("lund"), "fenwick", first), /no longer waiting for a review/);
    no(await withdrawDecline(as("osei"), "fenwick", first), /no longer waiting for a review/);
    ok(await confirmDecline(as("lund"), "fenwick", second));
    no(await confirmDecline(as("lund"), "fenwick", second), /no longer waiting for a review/);
    no(await withdrawDecline(as("osei"), "fenwick", second), /no longer waiting for a review/);
  });
});

describe("the ways back to the chair", () => {
  it("sends it back with a reason, and the chair can decide again either way", async () => {
    const id = await propose();
    no(await sendBackDecline(as("lund"), "fenwick", id, "No."), /needs a full sentence/);
    no(await sendBackDecline(as("lund"), "fenwick", id, "Their number is 123-45-6789, please check."), /Leave out the Social Security number/);
    expect(await sendBackDecline(as("lund", NEXT), "fenwick", id, "The reason does not match the evidence on the file.")).toEqual({ ok: true, message: "Sent back to Dr. Marcus Osei." });
    expect(await last("fenwick")).toMatchObject({ end: { kind: "sent_back", by: "lund", on: NEXT, reason: "The reason does not match the evidence on the file." } });
    expect((await news("fenwick")).at(-1)).toEqual({ to: "osei", kind: "returned", says: "Dr. Ingrid Lund sent the decision to decline Alice Fenwick back to you. Open the file to read the reason." });
    expect((await logged("fenwick")).slice(0, 2)).toEqual([["lund", "sent_back"], ["osei", "proposed"]]);
    ok(await decide("osei", "fenwick", APPROVE, NEXT));
    expect((await load("fenwick")).decision).toMatchObject({ outcome: "approved", fairnessReviewer: null });
  });
  it.each([
    ["sent it back", (id: string) => sendBackDecline(as("lund"), "fenwick", id, "The reason does not match the evidence on the file.")],
    ["withdrew it", (id: string) => withdrawDecline(as("osei"), "fenwick", id)],
  ])("leaves the file to the committee after somebody %s", async (_, over) => {
    const alone = { ...APPROVE, votesFor: null, votesAgainst: null };
    expect(nextSteps(await state("fenwick"), null)).toEqual(["Medical director approval"]);
    ok(await over(await propose()));
    for (const director of ["lund", "brandt"]) no(await decide(director, "fenwick", alone), /needs a committee decision/);
    no(await decide("osei", "fenwick", alone), /Record the committee's vote/);
    const now = await state("fenwick");
    expect(nextSteps(now, null)).toEqual(["Committee decision"]);
    expect(routeWords(now)).toBe("The committee chair has signed a decision to decline this provider before, so the committee has to decide again.");
    ok(await decide("osei", "fenwick", APPROVE));
    expect((await load("fenwick")).decision).toMatchObject({ outcome: "approved", route: "committee", votesFor: 4, votesAgainst: 1 });
  });
  it("takes no signature from a page that was opened before the decline came back", async () => {
    const file = await load("fenwick");
    const old = { fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, DEMO_DATE))) };
    ok(await sendBackDecline(as("lund"), "fenwick", await propose(), "The reason does not match the evidence on the file."));
    for (const input of [DECLINE, APPROVE]) no(await cmd.decide(as("osei"), "fenwick", { ...input, ...old }), /after you opened this page/);
    expect((await load("fenwick")).proposedDeclines).toHaveLength(1);
    ok(await cmd.decide(as("osei"), "fenwick", { ...DECLINE, ...old, declines: 1 }));
  });
  it("lets the chair withdraw it and sign another one, for another reviewer", async () => {
    const id = await propose();
    ok(await withdrawDecline(as("osei"), "fenwick", id));
    expect((await news("fenwick")).at(-1)).toEqual({ to: "lund", kind: "returned", says: "Dr. Marcus Osei withdrew the decision to decline Alice Fenwick, so you don't have to review it." });
    no(await confirmDecline(as("lund"), "fenwick", id), /no longer waiting for a review/);
    const next = await propose("fenwick", { fairnessReviewer: "brandt" });
    no(await confirmDecline(as("lund"), "fenwick", next), /Only the second reviewer named/);
    ok(await confirmDecline(as("brandt"), "fenwick", next));
    expect((await load("fenwick")).decision).toMatchObject({ outcome: "declined", fairnessReviewer: "brandt" });
  });
  it.each([
    ["confirms and the chair withdraws", (id: string) => [confirmDecline(as("lund"), "fenwick", id), withdrawDecline(as("osei"), "fenwick", id)]],
    ["confirms twice", (id: string) => [confirmDecline(as("lund"), "fenwick", id), confirmDecline(as("lund"), "fenwick", id)]],
    ["confirms and sends it back", (id: string) => [confirmDecline(as("lund"), "fenwick", id), sendBackDecline(as("lund"), "fenwick", id, "The reason does not match the evidence.")]],
  ])("takes one of the two when the reviewer %s at the same moment", async (_, both) => {
    const id = await propose();
    const results = await Promise.all(both(id));
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
    const file = await load("fenwick");
    expect(file.decision !== null).toBe(file.proposedDeclines[0].end!.kind === "confirmed");
  });
});

describe("evidence that changes before the second review", () => {
  const isOver = async (id: string, proposal: string, day = DEMO_DATE) => {
    expect((await last(id)).end).toEqual({ kind: "lapsed", by: null, reason: null, on: day });
    no(await confirmDecline(as("lund", day), id, proposal), /no longer waiting for a review/);
    expect((await load(id)).decision).toBeNull();
    const { name } = (await load(id)).record.subject;
    expect((await news(id)).filter((n) => n.kind === "returned")).toEqual([
      { to: "osei", kind: "returned", says: `The evidence for ${name} changed before the second review, so your decline was canceled. The file needs a new decision.` },
      { to: "lund", kind: "returned", says: `The evidence for ${name} changed, so the decline was canceled and you don't have to review it.` },
    ]);
    expect((await logged(id)).filter(([, what]) => what === "lapsed")).toEqual([["system", "lapsed"]]);
  };

  it("ends it when a document comes in", async () => {
    ok(await cmd.askApplicant(as("nora"), "kessler", ["discipline"], "Please explain your answer to question 3.3."));
    await prepare();
    const id = await propose("kessler");
    ok(await cmd.sendDocument(as("kessler"), "kessler", "discipline", null));
    await isOver("kessler", id);
  });
  it("ends it when the monthly check finds something new, and the confirmation has to wait for that check", async () => {
    const id = await suspended();
    says.answers["hartwell/oig_exclusions"] = { outcome: "answered", answer: { found: true, matches: [{ name: "Lena Hartwell", text: "Nurse, Reno.", since: "2026-12-30" }] } };
    const [run, confirmation] = await Promise.all([cmd.runMonthly(as("ruth", "2027-01-04")), confirmDecline(as("lund", "2027-01-04"), HARTWELL, id)]);
    ok(run);
    no(confirmation, /no longer waiting for a review/);
    await isOver(HARTWELL, id, "2027-01-04");
    expect(await place("hartwell")).toMatchObject({ status: "active" });
  });
  it("ends it when somebody is confirmed as excluded on the file of a place where they work", async () => {
    await db.query("insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'group-file', 'cottonwood', 'monitoring', '2026-12-20', 'nora')", [ws]);
    const id = await propose();
    await db.query(
      `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
       values ($1, gen_random_uuid(), 'group-file', 'staff_exclusion', '1990000011', 'oig_exclusions', 'answered', $2::text::jsonb, $3::date, 'automatic', 'nora')`,
      [ws, JSON.stringify({ found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa.", since: "2021-04-20" }] }), DEMO_DATE],
    );
    await settle("group-file", "staff_exclusion:1990000011/possible_match", "same_person");
    await isOver("fenwick", id);
  });
  it("refuses to confirm it when the change has not been noticed yet", async () => {
    const id = await propose();
    await db.query("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'late', 'fenwick', 'explanation', 'A letter', 'Something new.', $2::date)", [ws, DEMO_DATE]);
    const file = await load("fenwick");
    expect(openDecline(file)).not.toBeNull();
    expect(waitingDecline(file, evaluate(file, DEMO_DATE))).toBeNull();
    no(await confirmDecline(as("lund"), "fenwick", id), /can no longer be confirmed. The file needs a new decision/);
    no(await sendBackDecline(as("lund"), "fenwick", id, "The reason does not match the evidence."), /can no longer be confirmed/);
    // The chair does not have to clear it away first.
    ok(await decide("osei", "fenwick", DECLINE));
    expect((await load("fenwick")).proposedDeclines.map((p) => p.end?.kind ?? null)).toEqual(["lapsed", null]);
  });
  it("leaves the file to the committee in the same case", async () => {
    await propose();
    await db.query("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'late', 'fenwick', 'explanation', 'A letter', 'Something new.', $2::date)", [ws, DEMO_DATE]);
    no(await decide("brandt", "fenwick", { ...APPROVE, votesFor: null, votesAgainst: null }), /needs a committee decision/);
    ok(await decide("osei", "fenwick", APPROVE));
    expect(await load("fenwick")).toMatchObject({ decision: { outcome: "approved", route: "committee", votesFor: 4 }, proposedDeclines: [{ end: { kind: "lapsed" } }] });
  });
  it("ends it on the day a check runs out, and not before", async () => {
    const id = await propose();
    const until = (await state("fenwick")).goodUntil!.on;
    await remind(db, ws, as("lund", until).now);
    expect((await last("fenwick")).end).toBeNull();
    const over = addDays(until, 1);
    no(await confirmDecline(as("lund", over), "fenwick", id), /can no longer be confirmed/);
    await remind(db, ws, as("lund", over).now);
    await isOver("fenwick", id, over);
  });
  it("can still be confirmed on the last day of the checks", async () => {
    const id = await propose();
    ok(await confirmDecline(as("lund", (await state("fenwick")).goodUntil!.on), "fenwick", id));
  });
});

describe("a recredentialing that nobody finished", () => {
  const GRACE = `lindqvist-review-${DEMO_DATE}`;
  const LATE = "2027-03-05";
  const END: Partial<DecisionInput> = { grounds: "unfinished", reason: "Asked three times, and the signature never came.", votesFor: 0, votesAgainst: 5 };
  beforeEach(async () => {
    await db.query("update credentialing.membership set next_review_on = $2::date where workspace_id = $1 and provider_id = 'lindqvist'", [ws, LATE]);
    ok(await cmd.runMonthly(as("ruth")));
  });

  it("takes two signatures as well, on two different days", async () => {
    const id = await propose(GRACE, END, LATE);
    expect(await place("lindqvist")).toMatchObject({ status: "active" });
    const waiting = waitingDecline(await load(GRACE), await state(GRACE, "2027-03-07"));
    expect(waiting).toMatchObject({ grounds: "unfinished" });
    expect(nextSteps(await state(GRACE, "2027-03-07"), waiting)).toEqual(["Second review of the decline"]);
    ok(await confirmDecline(as("lund", "2027-03-07"), GRACE, id));
    expect(await place("lindqvist")).toMatchObject({ status: "ended", endedOn: "2027-03-07" });
  });
  it("goes on when they send what was missing before the second review", async () => {
    const id = await propose(GRACE, END, LATE);
    await db.query("insert into credentialing.document (workspace_id, id, case_id, kind, title, body, received_on) values ($1, 'late', $2, 'explanation', 'A letter', 'I was ill for two months.', $3::date)", [ws, GRACE, LATE]);
    no(await confirmDecline(as("lund", LATE), GRACE, id), /can no longer be confirmed/);
    expect(await place("lindqvist")).toMatchObject({ status: "active" });
  });
});

it("does not count the days that a text counts as a change", async () => {
  // Checked too long ago, which says "121 days ago" on one day and "122 days ago" on the next.
  const file = structuredClone(await load("fenwick"));
  file.record.reason = "recredentialing";
  const day = addDays((await state("fenwick")).goodUntil!.on, 1);
  const then = evaluate(file, day);
  const record = evidenceRecord(file, then);
  const next = evaluate(file, addDays(day, 1));
  expect(evidenceHash(evidenceRecord(file, next))).not.toBe(evidenceHash(record));
  file.proposedDeclines.push({ id: "p", by: "osei", on: day, reason: WHY, grounds: "unfinished", votesFor: 0, votesAgainst: 5, reviewer: "lund", evidenceHash: evidenceHash(record), end: null });
  expect(waitingDecline(file, next)?.id).toBe("p");
});

describe("the time a file has", () => {
  it("goes on, and both people hear that the day is close", async () => {
    await propose();
    const file = await load("fenwick");
    const now = await state("fenwick");
    expect(now.clock).toEqual(evaluate({ ...file, proposedDeclines: [] }, DEMO_DATE).clock);
    const close = addDays(now.clock!.dueOn, -2);
    const reminders = remindersOn({ file, state: { ...now, clock: { ...now.clock!, daysLeft: 2 } } }, close, PEOPLE).filter((n) => n.kind === "deadline");
    expect(reminders.map((n) => n.to)).toEqual(["lund", "osei"]);
    expect(reminders[0].says).toMatch(/^Alice Fenwick: the decline still needs its second review, and the decision is due by /);
  });
});

describe("the database", () => {
  const propose = (over: Record<string, unknown> = {}) => {
    const row = { workspace_id: ws, id: "00000000-0000-4000-8000-000000000001", case_id: "fenwick", proposed_by: "osei", proposed_on: DEMO_DATE, reason: WHY, grounds: "conduct", votes_for: 1, votes_against: 4, no_conflicts: true, reviewer: "lund", evidence_hash: "x", ...over };
    return db.query("insert into credentialing.proposed_decline overriding user value select * from jsonb_populate_record(null::credentialing.proposed_decline, $1::text::jsonb)", [JSON.stringify(row)]);
  };
  const end = (over: Record<string, unknown> = {}) => {
    const row = { workspace_id: ws, proposal_id: "00000000-0000-4000-8000-000000000001", case_id: "fenwick", kind: "confirmed", reason: null, ended_by: "lund", ended_on: DEMO_DATE, ...over };
    return db.query("insert into credentialing.proposed_decline_end select * from jsonb_populate_record(null::credentialing.proposed_decline_end, $1::text::jsonb)", [JSON.stringify(row)]);
  };
  const decision = (over: Record<string, unknown> = {}) => {
    const row = {
      workspace_id: ws, case_id: "fenwick", outcome: "declined", route: "committee", decided_by: "osei", decided_on: DEMO_DATE, reason: WHY, grounds: "conduct", review_in_months: null, votes_for: 1, votes_against: 4, no_conflicts: true,
      fairness_reviewer: "lund", evidence_hash: "x", evidence: { route: "committee", lines: [{ id: "license", state: "done" }] }, ...over,
    };
    return db.query("insert into credentialing.decision overriding user value select * from jsonb_populate_recordset(null::credentialing.decision, $1::text::jsonb)", [JSON.stringify([row])]);
  };
  const approval = { outcome: "approved", grounds: null, review_in_months: 12, votes_for: 4, votes_against: 1, fairness_reviewer: null };
  const unconfirmed = /second reviewer has not confirmed this decline/;

  it("takes no decline that nobody has proposed, or that is waiting, or that did not go through", async () => {
    await expect(decision()).rejects.toThrow(unconfirmed);
    await propose();
    await expect(decision()).rejects.toThrow(unconfirmed);
    await end({ kind: "sent_back", reason: "The reason does not match." });
    await expect(decision()).rejects.toThrow(unconfirmed);
  });
  it("takes one that the named person confirmed that day, word for word", async () => {
    await propose();
    await end();
    for (const change of [{ evidence_hash: "y" }, { reason: "Another reason than the one they signed." }, { grounds: "standards" }, { votes_against: 5 }, { votes_for: 0 }, { decided_on: NEXT }, { fairness_reviewer: "brandt" }])
      await expect(decision(change), JSON.stringify(change)).rejects.toThrow(unconfirmed);
    await decision();
  });
  it("goes by the last one that was proposed", async () => {
    await propose();
    await end();
    await propose({ id: "00000000-0000-4000-8000-000000000002" });
    await expect(decision()).rejects.toThrow(unconfirmed);
    await end({ proposal_id: "00000000-0000-4000-8000-000000000002", kind: "withdrawn", ended_by: "osei" });
    await expect(decision()).rejects.toThrow(unconfirmed);
  });
  it("takes no approval and no second proposal while one is waiting", async () => {
    await propose();
    await expect(decision(approval)).rejects.toThrow(/waiting for its second reviewer/);
    await expect(propose({ id: "00000000-0000-4000-8000-000000000002" })).rejects.toThrow(/is waiting already/);
    await end({ kind: "withdrawn", ended_by: "osei" });
    await expect(decision({ ...approval, route: "medical_director", decided_by: "lund", votes_for: null, votes_against: null, evidence: { route: "medical_director", lines: [{ id: "license", state: "done" }] } })).rejects.toThrow(/only the committee can decide it/);
    await decision(approval);
  });
  it("lets only the chair propose, to somebody who could decide files", async () => {
    for (const proposed_by of ["brandt", "nora", "ruth", "kessler"]) await expect(propose({ proposed_by }), proposed_by).rejects.toThrow(/only the committee chair can propose/);
    for (const reviewer of ["nora", "ruth", "kessler", "tessa"]) await expect(propose({ reviewer }), reviewer).rejects.toThrow(/cannot check a decision for discrimination/);
    await expect(propose({ reviewer: "osei" })).rejects.toThrow(/check constraint/);
  });
  it("wants a full vote, a statement about conflicts, a category and a reason", async () => {
    for (const change of [{ votes_for: 4, votes_against: 1 }, { votes_for: 0, votes_against: 2 }, { no_conflicts: false }, { grounds: "board_certification_only" }, { reason: "No.             " }]) await expect(propose(change), JSON.stringify(change)).rejects.toThrow(/check constraint/);
  });
  it("lets only the named reviewer answer and only the chair withdraw", async () => {
    await propose();
    for (const ended_by of ["osei", "brandt", "nora", "kessler"]) {
      await expect(end({ ended_by }), ended_by).rejects.toThrow(/only the second reviewer can answer/);
      await expect(end({ kind: "sent_back", reason: "The reason does not match.", ended_by }), ended_by).rejects.toThrow(/only the second reviewer can answer/);
    }
    for (const ended_by of ["lund", "brandt", "nora"]) await expect(end({ kind: "withdrawn", ended_by }), ended_by).rejects.toThrow(/only the second reviewer can answer/);
    await expect(end({ ended_by: null })).rejects.toThrow(/only the second reviewer can answer/);
    await expect(end({ kind: "lapsed" })).rejects.toThrow(/check constraint/);
    await expect(end({ kind: "sent_back" })).rejects.toThrow(/check constraint/);
    await end();
    await expect(end({ kind: "withdrawn", ended_by: "osei" })).rejects.toThrow(/duplicate key/);
  });
  it("takes no end from before the day it was signed", async () => {
    await propose();
    for (const over of [{}, { kind: "withdrawn", ended_by: "osei" }, { kind: "lapsed", ended_by: null }]) await expect(end({ ...over, ended_on: addDays(DEMO_DATE, -1) })).rejects.toThrow(/cannot end before the day it was signed/);
    await end({ ended_on: NEXT });
  });
  it("does not take a confirmation from somebody who worked on the file", async () => {
    await propose();
    await db.query("insert into credentialing.line_review (workspace_id, id, case_id, line_id, fingerprint, reviewed_by, reviewed_on) values ($1, 'x', 'fenwick', 'dea', 'f', 'lund', $2::date)", [ws, DEMO_DATE]);
    await end();
    await expect(decision()).rejects.toThrow(/worked on a file/);
  });
  it("changes and removes nothing, and adds nothing to a file that is decided", async () => {
    await propose();
    await end();
    for (const table of ["proposed_decline", "proposed_decline_end"]) {
      await expect(db.query(`update credentialing.${table} set workspace_id = workspace_id where workspace_id = $1`, [ws]), table).rejects.toThrow(/cannot be changed/);
      await expect(db.query(`delete from credentialing.${table} where workspace_id = $1`, [ws]), table).rejects.toThrow(/cannot be changed/);
      await expect(db.query(`truncate credentialing.${table} cascade`), table).rejects.toThrow(/cannot be changed or removed/);
    }
    await decision();
    await expect(propose({ id: "00000000-0000-4000-8000-000000000002" })).rejects.toThrow(/decided and closed/);
  });
});

describe("a database that has files already", () => {
  it("keeps the declines from before, and says of them only what happened", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "countersign-"));
    try {
      const all = readdirSync("db/migrations").filter((name) => name.endsWith(".sql"));
      // Without this one step only, because the sample files of today need the columns that came after it.
      for (const name of all.filter((one) => !one.startsWith("018"))) cpSync(path.join("db/migrations", name), path.join(folder, name));
      const old = await openEmbedded();
      await migrate(old, folder);
      const desk = await createWorkspace(old, null);
      await old.query(
        `insert into credentialing.decision (workspace_id, case_id, outcome, route, decided_by, decided_on, reason, grounds, votes_for, votes_against, no_conflicts, fairness_reviewer, evidence, evidence_hash)
         values ($1, 'fenwick', 'declined', 'committee', 'osei', $2::date, $3, 'conduct', 1, 4, true, 'lund', '{"route": "committee", "rules": "2026-12-01", "lines": [{"id": "license", "state": "done"}]}', 'x')`,
        [desk, DEMO_DATE, WHY],
      );
      const before = await old.query("select * from credentialing.decision where workspace_id = $1 order by case_id", [desk]);
      expect((await migrate(old)).at(0)).toBe("018_second_review.sql");
      expect(await old.query("select * from credentialing.decision where workspace_id = $1 order by case_id", [desk])).toEqual(before);
      const [file] = await loadFiles(old, desk, "fenwick");
      expect(file).toMatchObject({ decision: { outcome: "declined", fairnessReviewer: "lund" }, proposedDeclines: [] });
      expect(openDecline(file)).toBeNull();
      const html = renderToStaticMarkup(createElement(SignedDecision, { decision: file.decision!, confirmed: null, people: PEOPLE, record: file.record, intact: true, told: [] }));
      expect(html).toContain("Second reviewer named by the chair");
      expect(html).toContain("Dr. Ingrid Lund. Their own signature was not required when this decision was made.");
      expect(html).not.toMatch(/confirmed by|Reviewed for discrimination/);
      // The files that are still open go on as usual, with the new step.
      const here = { db: old, workspaceId: desk, now: new Date(`${DEMO_DATE}T15:00:00Z`) };
      const open = (await loadFiles(old, desk, "calloway"))[0];
      expect(open.decision).toBeNull();
      expect(await cmd.runMonthly({ ...here, person: person("ruth") })).toMatchObject({ ok: true });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("the pages", () => {
  beforeEach(async () => {
    browser.cookies.clear();
    await expect(actions.openDemo()).rejects.toThrow("went to /overview");
    const [mine] = await db.query<{ id: string }>("select id from credentialing.workspace order by created_at desc limit 1");
    ws = mine.id;
  });
  const be = (who: string) => void browser.cookies.set("desk_person", who);
  const send = async (who: string, action: (state: FormState, form: FormData) => Promise<FormState>, fields: Record<string, string>) => {
    be(who);
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return action(null, data);
  };
  const PAGES = {
    "case": () => import("@/app/(desk)/cases/[id]/page"),
    queue: () => import("@/app/(desk)/queue/page"),
    invitations: () => import("@/app/(desk)/invitations/page"),
  };
  const page = async (who: string, name: keyof typeof PAGES, params: Record<string, string> = {}) => {
    be(who);
    const Page = (await PAGES[name]()).default as (props: object) => Promise<ReactNode>;
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) }));
    return html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  };
  const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const file = (who: string) => page(who, "case", { id: "kessler" });
  /** The hidden fields of the form for the decision. */
  const hidden = (html: string) => {
    const [, fingerprint, declines] = /name="fingerprint" value="([0-9a-f]+)"[^>]*><input type="hidden" name="declines" value="(\d+)"/.exec(html)!;
    return { fingerprint, declines };
  };
  const sign = async () => {
    await prepare();
    ok((await send("osei", actions.decide, { caseId: "kessler", ...hidden(await file("osei")), outcome: "declined", reason: WHY, grounds: "conduct", votesFor: "1", votesAgainst: "4", noConflicts: "yes", fairnessReviewer: "lund" }))!);
    return /name="proposalId" value="([^"]+)"/.exec(await file("lund"))![1];
  };

  it("goes from one signature to the other in the forms, and the record shows both", async () => {
    const proposalId = await sign();
    expect(words(await page("lund", "queue"))).toMatch(/Declines for your review .*Renata Kessler-Boyd, MD .* Second review of the decline .*Ready for/);
    const hers = words(await file("lund"));
    for (const said of ["Go to the second review", WHY, "1 for, 4 against", "Confirm as Dr. Ingrid Lund", "Send back to Dr. Marcus Osei"]) expect(hers).toContain(said);
    expect(await send("lund", actions.confirmDecline, { caseId: "kessler", proposalId })).toEqual({ ok: false, error: "Confirm that you reviewed this decline for discrimination." });
    ok((await send("lund", actions.confirmDecline, { caseId: "kessler", proposalId, reviewed: "yes" }))!);
    const done = words(await file("nora"));
    expect(done).toContain("Signed by Dr. Marcus Osei, Dec 28, 2026");
    expect(done).toContain("Reviewed for discrimination and confirmed by Dr. Ingrid Lund, Dec 28, 2026");
    expect(done).not.toContain("named by the chair");
    expect(words(await file("kessler"))).toContain("Your application was declined");
  });
  it("shows the forms only to the person who can use them", async () => {
    await sign();
    for (const who of ["osei", "brandt", "nora", "ruth"]) {
      const html = await file(who);
      expect(words(html), who).toContain("Dr. Ingrid Lund has to confirm this decline or send it back.");
      expect(html, who).not.toMatch(/Confirm as|Send back to|Sign as Dr\. (Marcus|Helen)/);
      expect(html.includes("Withdraw this decline"), who).toBe(who === "osei");
      const queue = words(await page(who, "queue"));
      expect(queue, who).toMatch(/Waiting for the second review of a decline .*Renata Kessler-Boyd/);
      expect(queue.match(/Renata Kessler-Boyd, MD/g), who).toHaveLength(1);
    }
    expect(await file("lund")).not.toContain("Withdraw this decline");
  });
  it("shows the applicant and whoever recruits the same as before", async () => {
    await prepare();
    const [applicant, recruiter] = [await file("kessler"), await page("tessa", "invitations")];
    ok(await decide("osei", "kessler", DECLINE));
    expect(await file("kessler")).toBe(applicant);
    expect(await page("tessa", "invitations")).toBe(recruiter);
    ok(await sendBackDecline(as("lund"), "kessler", (await last("kessler")).id, "The reason does not match the evidence."));
    expect(await file("kessler")).toBe(applicant);
    expect((await news("kessler")).filter((n) => n.to === "kessler" && /declin|review/i.test(n.says))).toEqual([]);
  });
  it("shows the chair why it came back, above the form", async () => {
    const proposalId = await sign();
    const old = { fingerprint: (await last("kessler")).evidenceHash, declines: "0" };
    ok((await send("lund", actions.sendBackDecline, { caseId: "kessler", proposalId, reason: "The reason does not match the evidence." }))!);
    const back = words(await file("osei"));
    expect(back).toMatch(/Dr\. Ingrid Lund sent a decline back to Dr\. Marcus Osei on Dec 28, 2026\. Reason: The reason does not match the evidence\. .*Sign as Dr\. Marcus Osei/);
    const again = { caseId: "kessler", outcome: "declined", reason: WHY, grounds: "conduct", votesFor: "1", votesAgainst: "4", noConflicts: "yes", fairnessReviewer: "brandt" };
    no((await send("osei", actions.decide, { ...again, ...old }))!, /after you opened this page/);
    ok((await send("osei", actions.decide, { ...again, ...hidden(await file("osei")) }))!);
    ok((await send("osei", actions.withdrawDecline, { caseId: "kessler", proposalId: (await last("kessler")).id }))!);
    expect(words(await file("osei"))).toContain("Dr. Marcus Osei withdrew a decline on Dec 28, 2026, before the second review.");
  });
  it("counts it on the overview for the one who has to review it", async () => {
    await sign();
    const items = (await loadFiles(db, ws)).map((one) => ({ file: one, state: evaluate(one, DEMO_DATE) }));
    const monthly = { dueOn: DEMO_DATE, daysLeft: 0 };
    expect(waitsForPerson(person("lund"), items, monthly)).toMatch(/^1 decline for your second review/);
    for (const who of ["osei", "brandt"]) expect(waitsForPerson(person(who), items, monthly) ?? "").not.toMatch(/Kessler|second review/);
  });
});

it("starts without any decline that waits", async () => {
  const files = await loadFiles(db, ws);
  expect(files.flatMap((file) => file.proposedDeclines)).toEqual([]);
});
