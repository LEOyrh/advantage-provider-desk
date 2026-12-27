// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicantView } from "@/components/applicant";
import { loadAudit, loadFiles, loadMemberships, loadPeople, loadSubjects } from "@/db/load";
import type { Applicant } from "@/domain/application";
import type { DecisionInput } from "@/domain/decide";
import { reasonOf } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { DECLARED, DECLARED_BY_ORGANIZATION } from "@/domain/policy";
import { lineHistory } from "@/domain/remedy";
import { BEFORE, profileOf } from "@/domain/review";
import type { CaseFile, Organization, Practitioner, SourceCheck } from "@/domain/types";
import { LIMITS, writeEvent } from "@/server/accounts";
import { applyAgain, confirmPassword, otherFiles, whyNotAgain } from "@/server/again";
import { addTo, fillInSample } from "@/server/applications";
import { startOf, stillWrong } from "@/server/carry";
import * as cmd from "@/server/commands";
import type { Context } from "@/server/context";
import { readPapers, sendAll, sendPaper } from "@/server/papers";
import type { SigningReview } from "@/server/sign-review";
import { createWorkspace } from "@/server/workspace";
import { PASSWORD } from "./support/accounts";
import { NOW, TODAY, applicant, here, openForApplicants, someone, sql } from "./support/applicants";
import { reader } from "./support/reader";
import { signingAgain } from "./support/signing";
import { decideFully, signedTwice } from "./support/decline";

const browser = vi.hoisted(() => ({ db: null as unknown, who: null as unknown, cookies: new Map<string, string>() }));
const signedIn = () => browser.who as { who(): Promise<unknown>; desk(): unknown } | null;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));
vi.mock("@/server/desk", () => ({ currentAccount: async () => signedIn()?.who() ?? null, getDesk: async () => signedIn()!.desk(), deliverSoon: () => {} }));

/** After a no: a new file with the papers from last time, new answers, a new signature, and every check done again. */

openForApplicants();

const ok = (result: { ok: boolean }) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: { ok: boolean }, why: RegExp) => expect(result).toEqual({ ok: false, error: expect.stringMatching(why) });
const VOTE = { votesFor: 0, votesAgainst: 5, noConflicts: true };
const DECLINE: DecisionInput = { outcome: "declined", reason: "The time without a job was not explained.", grounds: "standards", reviewInMonths: null, ...VOTE, fairnessReviewer: "lund" };
const APPROVE: DecisionInput = { outcome: "approved", reason: "Everything on the file is in order.", grounds: null, reviewInMonths: 36, votesFor: 5, votesAgainst: 0, noConflicts: true, fairnessReviewer: null };

type Change = Parameters<typeof signingAgain>[3];
const CHANGED = (changed: string) => ({ typed: { stillRight: "no", changed } });

/** A desk, with the same few steps for each kind of person on it. */
function desk(workspaceId: string) {
  const { db } = here.site;
  const load = async (id: string) => (await loadFiles(db, workspaceId, id))[0];
  const as = async (id: string, now = NOW): Promise<Context> => ({ db, workspaceId, person: (await loadPeople(db, workspaceId)).find((p) => p.id === id)!, now });
  const lines = async (id: string) => evaluate(await load(id), TODAY).lines;
  return {
    load,
    as,
    lines,
    decide: async (id: string, input: DecisionInput, who = "osei") => {
      const file = await load(id);
      return decideFully(await as(who), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, TODAY))) });
    },
    /** Each problem the way that fits it. What somebody has explained does not have to go to the committee. */
    settleAll: async (id: string, who = "nora") => {
      for (const f of (await lines(id)).flatMap((line) => line.findings).filter((one) => !one.resolution)) {
        const outcome = (["explained", "accepted_alternative", "not_the_same_person", "for_committee"] as const).find((one) => f.settledBy.includes(one));
        if (!outcome) throw new Error(`Nobody can settle this: ${f.title}. ${f.detail}`);
        ok(await cmd.settleFinding(await as(who), id, { findingId: f.id, fingerprint: f.fingerprint, outcome, reason: "The application says what happened then.", identityCheck: "Compared the Social Security number online." }));
      }
    },
    reviewAll: async (id: string, who = "nora") => {
      for (const line of (await lines(id)).filter((one) => one.state === "review")) ok(await cmd.reviewLine(await as(who), id, line.id, line.fingerprint));
    },
    input: async (id: string, change: Change = {}): Promise<SigningReview> => signingAgain(db, workspaceId, await load(id), change),
    start: async (id: string) => startOf(db, workspaceId, await load(id)),
    others: async (id: string) => otherFiles(db, workspaceId, (await load(id)).record),
    log: (id: string) => loadAudit(db, workspaceId, id),
  };
}

const idOf = (result: { ok: true; caseId: string } | { ok: false }) => {
  ok(result);
  return result.ok ? result.caseId : "";
};

/** Somebody who applied here, sent every paper, and was declined by the committee. */
async function declined(which: Applicant = "person") {
  const dana = await applicant(which);
  const { caseId, workspaceId } = dana;
  const at = desk(workspaceId);
  ok(await sendAll(await at.as(caseId), caseId));
  ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
  const plan = which === "organization" ? "ike" : "nora";
  ok(await cmd.runChecks(await at.as(plan), caseId, null));
  await at.settleAll(caseId, plan);
  await at.reviewAll(caseId, plan);
  ok(await at.decide(caseId, DECLINE));
  const signer = async () => {
    const entered = await confirmPassword(dana.desk(), PASSWORD);
    if (!entered.ok) throw new Error(entered.error);
    return entered;
  };
  return { ...dana, at, plan, signer, again: async (change: Change = {}) => applyAgain(await at.as(caseId), caseId, await at.input(caseId, change), await signer()) };
}

describe.each(["person", "organization"] as const)("a %s who was declined", (which) => {
  it("gets a new file with the papers from last time, and is approved on it", async () => {
    const { at, caseId, plan, again, workspaceId, signed } = await declined(which);
    const before = await at.load(caseId);
    // The hospital said yes to one question the first time, and says it again.
    const finding: Record<string, string> = which === "organization" ? { agencyAction: "yes", agencyActionNote: "The state fined us in 2024 for late reports, and we paid." } : {};
    const result = await again({ typed: { ...CHANGED("I have a letter from my last employer now.").typed, ...finding } });
    ok(result);
    const id = (result as { caseId: string }).caseId;

    const file = await at.load(id);
    expect(file.record).toMatchObject({ reason: "initial", follows: caseId, receivedOn: TODAY, assignedTo: plan, subject: before.record.subject });
    expect(reasonOf(file.record)).toBe("New application after a decision");
    // Every paper and value, and nothing that anybody decided or any source said.
    expect(file.documents.map((d) => [d.kind, d.target]).sort()).toEqual(before.documents.map((d) => [d.kind, d.target]).sort());
    const isAsked = (field: string) => ["attestation_date", "changes", "full_name", "legal_name", "npi", "owner", ...Object.keys({ ...DECLARED, ...DECLARED_BY_ORGANIZATION }), "board_certified", "prescribes_controlled"].includes(field);
    const isForm = (one: CaseFile, r: { documentId: string }) => ["application", "ownership"].includes(one.documents.find((d) => d.id === r.documentId)!.kind);
    const values = (one: CaseFile) => one.readings.filter((r) => !isForm(one, r) || !isAsked(r.field)).map((r) => [r.field, r.value, r.quote, r.readBy, r.grounded]).sort();
    expect(values(file)).toEqual(values(before));
    expect(file).toMatchObject({ checks: [], reviews: [], resolutions: [], requests: [], decision: null });
    const form = file.documents.find((d) => d.body.includes(BEFORE))!;
    expect(form.body).toContain("What has changed: I have a letter from my last employer now.");
    // The one before is under it, word for word.
    const old = before.documents.find((d) => d.kind === form.kind)!;
    expect(form.body.endsWith(old.body.trim())).toBe(true);
    // Every question has one answer, and it is the one from today.
    const said = file.readings.filter((r) => r.documentId === form.id);
    expect(said.every((r) => r.grounded)).toBe(true);
    expect(said.every((r) => r.reader === id), "typed by them, also what was only asked the first time").toBe(true);
    expect(said.filter((r) => isAsked(r.field) && r.field !== "owner").map((r) => [r.field, r.readBy, r.reader])).toEqual([...new Set(said.filter((r) => isAsked(r.field) && r.field !== "owner").map((r) => r.field))].map((field) => [field, "person", id]));
    // Somebody has to look at what is new, and say what was done about it.
    expect((await at.lines(id)).flatMap((line) => line.findings).filter((f) => f.kind === "changed")).toMatchObject([{ detail: expect.stringContaining("I have a letter from my last employer now."), settledBy: ["explained", "for_committee"] }]);
    expect((await at.lines(id)).filter((line) => ["read", "ask_applicant"].includes(line.state))).toEqual([]);

    // The old file is as it was, and still what was signed.
    expect(await at.load(caseId)).toEqual(before);
    expect(stillMatches(await at.load(caseId))).toBe(true);
    expect((await at.log(id)).at(-1)).toMatchObject({ actor: id, action: "received", summary: expect.stringMatching(/^Applied again\. The application and \d+ other documents were copied from the earlier file\.$/) });
    expect((await at.log(caseId))[0]).toMatchObject({ actor: caseId, action: "applied_again" });

    // Signed like the first one, with the new words in it.
    const [latest] = (await signed()).filter((one) => one.caseId === id);
    expect(latest).toMatchObject({ intact: true, workspaceId, document: form.body, statement: expect.stringContaining("what I signed before, and I answered every question again today.") });

    ok(await cmd.runChecks(await at.as(plan), id, null));
    await at.settleAll(id, plan);
    await at.reviewAll(id, plan);
    ok(await at.decide(id, APPROVE));
    const [member] = await loadMemberships(here.site.db, workspaceId);
    expect(member).toMatchObject({ providerId: before.record.subject.id, status: "active", since: TODAY, endedOn: null });
  });
});

it("brings up what had changed until a file ends with a yes", async () => {
  const { at, caseId, workspaceId, again, signer } = await declined();
  const second = idOf(await again({ typed: { stillRight: "no", changed: "I see patients in Tulsa on Fridays now." } }));
  await close(workspaceId, second, "declined");
  const third = idOf(await applyAgain(await at.as(second), second, await at.input(second), await signer()));
  const changed = async (id: string) => (await at.lines(id)).flatMap((line) => line.findings).filter((f) => f.kind === "changed").length;
  expect([await changed(caseId), await changed(second), await changed(third)]).toEqual([0, 1, 1]);
});

describe("the signature", () => {
  it("is asked for again, in full", async () => {
    const { at, caseId, again, desk: from } = await declined();
    no(await again({ agreed: false }), /Check the box/);
    no(await again({ typedName: "Somebody Else" }), /Type your name as it appears/);
    no(await again({ typedName: "" }), /Type your name as it appears/);
    no(await again({ shown: "0".repeat(64) }), /changed after this page was opened/);
    no(await again(CHANGED("My number is 123-45-6789.")), /Social Security/);
    no(await again(CHANGED("")), /what has changed/);
    no(await again({ typed: { stillRight: "" } }), /yes or no/);
    no(await again({ typed: { felony: "" } }), /yes or no/);
    no(await again({ typed: { felony: "yes" } }), /./);
    no(await confirmPassword(from(), "not the password"), /not your password/);
    expect(await at.others(caseId)).toEqual([]);
    ok(await again());
  });

  it("belongs to the account that sent the first one", async () => {
    const dana = await declined();
    const other = await declined();
    no(await applyAgain(await dana.at.as(dana.caseId), dana.caseId, await dana.at.input(dana.caseId), await other.signer()), /not your application/);
    expect(await dana.at.others(dana.caseId)).toEqual([]);
  });

  it("takes a password so many times a day, and then writes nothing down", async () => {
    const dana = await declined();
    const other = await declined();
    const lines = async () => (await here.site.db.query("select id from credentialing.account_event")).length;
    const [{ n }] = await here.site.db.query<{ n: number }>("select count(*)::int as n from credentialing.account_event where account_id = $1 and what = 'password_confirmed'", [dana.id]);
    for (let i = n; i < LIMITS.signaturesADay - 1; i++) await writeEvent(here.site.db, "password_confirmed", { account: dana.id });
    // The last one counts, whether or not something was signed with it.
    ok(await confirmPassword(dana.desk(), PASSWORD));
    const before = await lines();
    no(await confirmPassword(dana.desk(), PASSWORD), /20 signing attempts/);
    no(await confirmPassword(dana.desk(), "not the password"), /20 signing attempts/);
    expect(await lines()).toBe(before);
    ok(await other.again());
  });

  it("is not taken from somebody who has signed out in the meantime", async () => {
    const { at, caseId, signer, signOut } = await declined();
    const entered = await signer();
    await signOut();
    no(await applyAgain(await at.as(caseId), caseId, await at.input(caseId), entered), /signed out/);
    expect(await at.others(caseId)).toEqual([]);
  });

  it("covers what they typed the first time, so nobody at the plan can read it again in another way", async () => {
    const { at, again } = await declined();
    const id = ((await again()) as { caseId: string }).caseId;
    const typed = (await at.load(id)).readings.find((one) => one.field === "felony")!;
    no(await cmd.readByHand(await at.as("nora"), id, { documentId: typed.documentId, field: "felony", value: typed.value, quote: typed.quote }), /typed and signed this/);
  });

  it("ends somewhere on a desk without an account too, since each form has the ones before it under it", async () => {
    const { at, caseId } = await declined();
    const file = await at.load(caseId);
    const older = (n: number) => Array.from({ length: n }, (_, i): CaseFile => ({ ...file, record: { ...file.record, id: `older-${i}`, receivedOn: "2026-01-02" } }));
    expect(whyNotAgain(file, [file, ...older(3)], null)).toBeNull();
    expect(whyNotAgain(file, [file, ...older(4)], null)).toMatch(/applied 5 times/);
    const review = older(1).map((one): CaseFile => ({ ...one, record: { ...one.record, reason: "recredentialing" } }));
    expect(whyNotAgain(file, [file, ...older(3), ...review], null)).toBeNull();
  });

  it("is no way around the limit on applications", async () => {
    const dana = await declined();
    let { caseId } = dana;
    for (let sent = 1; sent < 5; sent += 1) {
      const next = await applyAgain(await dana.at.as(caseId), caseId, await dana.at.input(caseId), await dana.signer());
      ok(next);
      caseId = (next as { caseId: string }).caseId;
      ok(await cmd.runChecks(await dana.at.as("nora"), caseId, null));
      await dana.at.settleAll(caseId);
      await dana.at.reviewAll(caseId);
      ok(await dana.at.decide(caseId, DECLINE));
    }
    no(await applyAgain(await dana.at.as(caseId), caseId, await dana.at.input(caseId), await dana.signer()), /limit of 5 applications/);
  });

  it("ends the count when it is old: a year later the application has to be signed for that day", async () => {
    const { at, caseId, signer } = await declined();
    const later = new Date("2027-12-28T18:00:00Z");
    const result = await applyAgain(await at.as(caseId, later), caseId, await at.input(caseId), await signer());
    ok(result);
    const file = await at.load((result as { caseId: string }).caseId);
    expect(file.readings.filter((r) => r.field === "attestation_date").map((r) => r.value)).toEqual(["2027-12-28"]);
    expect(evaluate(file, "2027-12-28").lines.find((line) => line.requirement.id === "application")!.findings.map((f) => f.kind)).not.toContain("expired");
  });
});

describe("what they say anew", () => {
  const DIRECTOR: DecisionInput = { ...APPROVE, votesFor: null, votesAgainst: null };
  const finish = async ({ at, plan }: Awaited<ReturnType<typeof declined>>, id: string) => {
    ok(await cmd.runChecks(await at.as(plan), id, null));
    await at.settleAll(id, plan);
    await at.reviewAll(id, plan);
    return evaluate(await at.load(id), TODAY);
  };

  it("counts like it did the first time: a conviction since then goes to the committee", async () => {
    const dana = await declined();
    const { at, again } = dana;
    const id = idOf(await again({ typed: { stillRight: "no", changed: "I was convicted in November.", felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in November 2026." } }));
    const now = await finish(dana, id);
    expect(now.findings.map((f) => f.title)).toContain("The applicant reports a felony conviction");
    expect(now.route).toBe("committee");
    no(await at.decide(id, DIRECTOR, "brandt"), /committee/);
  });

  it("does not make a yes from last time go away", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    ok(await dana.save("discipline", { discipline: "yes", disciplineNote: "A fine from the Texas board in 2021." }));
    const caseId = idOf(await dana.sign());
    const [{ workspaceId }] = await dana.signed();
    const at = desk(workspaceId);
    ok(await sendAll(await at.as(caseId), caseId));
    ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
    ok(await cmd.runChecks(await at.as("nora"), caseId, null));
    await at.settleAll(caseId);
    await at.reviewAll(caseId);
    ok(await at.decide(caseId, DECLINE));
    const entered = await confirmPassword(dana.desk(), PASSWORD);
    if (!entered.ok) throw new Error(entered.error);
    const id = idOf(await applyAgain(await at.as(caseId), caseId, await at.input(caseId), entered));
    const found = evaluate(await at.load(id), TODAY).findings.filter((f) => f.kind === "taken_back");
    expect(found).toMatchObject([{ title: "An answer changed from yes to no", detail: expect.stringContaining("Has any licensing board"), settledBy: ["for_committee"] }]);
    // With the same yes there is nothing to ask about, and the committee reads it like the first time.
    const same = evaluate({ ...(await at.load(id)), readings: (await at.load(id)).readings.filter((r) => r.field !== "taken_back") }, TODAY);
    expect(same.findings.filter((f) => f.kind === "taken_back")).toEqual([]);
  });

  it("is kept with the signature, next to the answers nobody asked for again", async () => {
    const dana = await declined();
    const id = idOf(await dana.again({ typed: { stillRight: "no", changed: "I see patients on Fridays too.", limits: "yes", limitsNote: "No night shifts." } }));
    const [{ answers }] = await sql("select answers from credentialing.signed_application where case_id = $1", [id]);
    expect(answers).toMatchObject({ birthDate: "1986-03-09", limits: "yes", limitsNote: "No night shifts.", stillRight: "no", changed: "I see patients on Fridays too." });
    expect((answers as { jobs: unknown[] }).jobs).toHaveLength(2);
  });
});

/** A row that goes straight into the database, past the app. */
const put = (table: string, row: Record<string, unknown>) => {
  const names = Object.keys(row).join(", ");
  return sql(`insert into credentialing.${table} (${names}) select ${names} from jsonb_populate_record(null::credentialing.${table}, $1::text::jsonb)`, [JSON.stringify(row)]);
};
/** A row that is there already, once more with something else in it. */
const twin = async (table: string, workspaceId: string, id: string, change: Record<string, unknown>) => {
  const [found] = (await sql(`select to_jsonb(t) - 'seq' as row from credentialing.${table} t where workspace_id = $1 and id = $2`, [workspaceId, id])) as { row: Record<string, unknown> }[];
  await put(table, { ...found.row, ...change });
};
/** A decision, a file after a decided one, and the copy of an answer, in the same way. */
const close = async (workspaceId: string, caseId: string, outcome: "approved" | "declined", lines: object[] = [{ id: "facility_application", state: "done" }], on = TODAY) => {
  const row = {
    ...{ workspace_id: workspaceId, case_id: caseId, outcome, route: "committee", decided_by: "osei", decided_on: on, reason: "The committee has read all of it.", no_conflicts: true },
    ...(outcome === "approved" ? { votes_for: 5, votes_against: 0, review_in_months: 36 } : { votes_for: 0, votes_against: 5, grounds: "standards", fairness_reviewer: "lund" }),
    ...{ evidence: { route: "committee", lines }, evidence_hash: "x" },
  };
  if (outcome === "declined") await signedTwice(here.site.db, row);
  await put("decision", row);
};
const follow = (workspaceId: string, caseId: string, id: string) => twin("credential_case", workspaceId, caseId, { id, follows: caseId });
const copyTo = (workspaceId: string, check: string, caseId: string) => twin("source_check", workspaceId, check, { id: `copy-for-${caseId}`, case_id: caseId, copy_of: check });

describe("what was wrong on the file before", () => {
  const place = (caseId: string) => `${caseId}-place`;
  const suspended = { found: true, name: "Robin Ashby", number: "OK-DEMO-00300", status: "Suspended", detail: "Emergency suspension while the board looks into prescribing." };
  const said = (ws: string, caseId: string, requirement: string, target: string | null, source: string, answer: object, day: string) =>
    sql(
      `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
       values ($1, gen_random_uuid()::text, $2, $3, $4, $5, 'answered', $6::text::jsonb, $7::date, 'automatic', 'nora')`,
      [ws, caseId, requirement, target, source, JSON.stringify(answer), day],
    );
  const one = (at: ReturnType<typeof desk>, id: string, lineId: string) => at.load(id).then((file) => evaluate(file, TODAY).lines.find((line) => line.id === lineId)!);
  /** Suspended by the board, and somebody on the exclusion list has the same name. Nobody has compared the numbers, or a coordinator has and it is somebody else. */
  const refused = async (compared = false) => {
    const dana = await applicant();
    const { caseId, workspaceId } = dana;
    const at = desk(workspaceId);
    ok(await sendAll(await at.as(caseId), caseId));
    ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
    await said(workspaceId, caseId, "license", place(caseId), "ok_medical_board", suspended, TODAY);
    await said(workspaceId, caseId, "exclusion", null, "oig_exclusions", { found: true, matches: [{ name: "Robin Ashby", text: "Tulsa, a physician.", since: "2021-04-20" }] }, TODAY);
    const f = (await one(at, caseId, `license:${place(caseId)}`)).findings.find((x) => x.kind === "not_in_effect")!;
    ok(await cmd.settleFinding(await at.as("nora"), caseId, { findingId: f.id, fingerprint: f.fingerprint, outcome: "for_committee", reason: "For them to weigh.", identityCheck: "" }));
    if (compared) {
      const [name] = (await one(at, caseId, "exclusion")).findings;
      ok(await cmd.settleFinding(await at.as("nora"), caseId, { findingId: name.id, fingerprint: name.fingerprint, outcome: "not_the_same_person", reason: "Another year of birth.", identityCheck: "Compared the Social Security number online." }));
    }
    ok(await at.decide(caseId, { ...DECLINE, grounds: "license", reason: "The board has suspended the license." }));
    const signer = async () => {
      const entered = await confirmPassword(dana.desk(), PASSWORD);
      if (!entered.ok) throw new Error(entered.error);
      return entered;
    };
    const again = async (from: string) => idOf(await applyAgain(await at.as(from), from, await at.input(from), await signer()));
    return { ...dana, at, again };
  };

  it("comes along, so nobody approves it as if nothing had happened", async () => {
    const { at, again, caseId } = await refused();
    const id = await again(caseId);
    const { checks } = await at.load(id);
    expect(checks.map((c) => [c.requirementId, c.checkedBy, c.checkedOn]).sort()).toEqual([["exclusion", "nora", TODAY], ["license", "nora", TODAY]]);
    expect(checks.every((c) => c.copyOf)).toBe(true);
    // It is no answer for today. Every source is asked again.
    for (const lineId of ["exclusion", `license:${place(caseId)}`]) expect(await one(at, id, lineId)).toMatchObject({ state: "check", check: null, tries: [], earlier: [{ copyOf: expect.any(String) }] });
    ok(await cmd.runChecks(await at.as("nora"), id, null));
    const [license, exclusion] = [await one(at, id, `license:${place(caseId)}`), await one(at, id, "exclusion")];
    expect(license.check!.answer).toMatchObject({ status: "Active" });
    expect(license.findings).toMatchObject([{ kind: "board_action", detail: expect.stringMatching(/suspended/i), resolution: null }]);
    expect(exclusion.check!.answer).toMatchObject({ found: false });
    expect(exclusion.findings).toMatchObject([{ kind: "possible_match", resolution: null }]);
    await at.settleAll(id);
    await at.reviewAll(id);
    const now = evaluate(await at.load(id), TODAY);
    expect(now.route).toBe("committee");
    no(await at.decide(id, { ...APPROVE, votesFor: null, votesAgainst: null }, "brandt"), /committee/);
    ok(await at.decide(id, APPROVE));
    // What the committee saw is in what it signed, and nobody can change that later without a trace.
    const signed = await at.load(id);
    expect(stillMatches(signed)).toBe(true);
    expect(signed.decision!.evidence.lines.flatMap((line) => line.earlier ?? [])).toHaveLength(2);
    expect(stillMatches({ ...signed, checks: signed.checks.map((c) => (c.copyOf ? { ...c, checkedOn: "2026-01-01" } : c)) })).toBe(false);
    expect(stillMatches({ ...signed, checks: signed.checks.filter((c) => !c.copyOf) })).toBe(false);
  });

  it("comes along a second time, and only once, and not after a yes", async () => {
    const { at, again, caseId } = await refused();
    const second = await again(caseId);
    ok(await cmd.runChecks(await at.as("nora"), second, null));
    await at.settleAll(second);
    await at.reviewAll(second);
    ok(await at.decide(second, DECLINE));
    const third = await again(second);
    const source = (await at.load(caseId)).checks.map((c) => c.id);
    const copies = (await at.load(third)).checks.map((c) => c.copyOf!);
    expect(copies.filter((id) => source.includes(id)).sort()).toEqual([...source].sort());
    expect(new Set(copies).size).toBe(copies.length);
    const files = [await at.load(caseId), await at.load(second)];
    const yes = { ...files[0], decision: { ...files[0].decision!, outcome: "approved" as const, seq: 1_000_000 } };
    expect(stillWrong([...files, yes], "x")).toEqual([]);
    expect(stillWrong([...files, { ...yes, decision: { ...yes.decision, seq: 0 } }], "x").length).toBe(copies.length);
    // One from before they had numbers can have any. Then the day says which one came last.
    expect(stillWrong([...files, { ...yes, decision: { ...yes.decision, seq: 0, decidedOn: "2027-06-01" } }], "x")).toEqual([]);
  });

  it("does not count a day on which nobody answered", async () => {
    const { at, caseId } = await refused();
    const file = await at.load(caseId);
    const silent = file.checks.map((c) => ({ ...c, id: `${c.id}-before`, outcome: "down" as const, answer: null, checkedOn: "2026-12-20" }));
    const taken = stillWrong([{ ...file, checks: [...silent, ...file.checks] }], "x");
    expect(taken.map((c) => c.copyOf).sort()).toEqual(file.checks.map((c) => c.id).sort());
  });

  it("stays behind when a person has found out that it means somebody else", async () => {
    const { at, again, caseId } = await refused(true);
    expect((await at.load(await again(caseId))).checks.map((c) => c.requirementId)).toEqual(["license"]);
  });

  it("is over for somebody who does not work at the place any more", async () => {
    const [file] = await loadFiles(here.site.db, await createWorkspace(here.site.db, null), "persimmon");
    const about = (change: Partial<SourceCheck>) => {
      const subject = file.record.subject as Organization;
      const staff = subject.staff.map((s) => (s.name === "Leon Mabry" ? { ...s, leftOn: "2026-12-20" } : s));
      const checks = file.checks.map((c) => (c.requirementId === "staff_exclusion" ? { ...c, ...change } : c));
      return evaluate({ ...file, checks, record: { ...file.record, subject: { ...subject, staff } } }, TODAY).lines.filter((line) => line.targetName?.startsWith("Leon Mabry"));
    };
    expect(about({}), "asked on this file, so it stays on it").toHaveLength(1);
    expect(about({ copyOf: "an earlier one" })).toEqual([]);
  });

  it("is told on the line and in the log", async () => {
    const { at, again, caseId } = await refused();
    const id = await again(caseId);
    expect(lineHistory(await one(at, id, "exclusion"), await at.log(id))).toMatchObject([{ at: TODAY, says: "There was an issue here on an earlier file that was declined.", went: "wrong" }]);
    expect((await at.log(id)).at(-1)).toMatchObject({ action: "received", summary: expect.stringMatching(/2 source results that raised an issue on that file were copied too\.$/) });
  });

  it("is nothing that anybody can make up, or pass off as an answer for today", async () => {
    const { at, again, caseId, workspaceId } = await refused();
    const id = await again(caseId);
    const [original] = (await at.load(caseId)).checks.filter((c) => c.requirementId === "exclusion");
    const copy = (change: Record<string, unknown>) => twin("source_check", workspaceId, original.id, { id: "made-up", case_id: id, copy_of: original.id, ...change });
    await twin("provider", workspaceId, caseId, { id: "somebody-else", npi: "1990000326" });
    await twin("credential_case", workspaceId, caseId, { id: "their-file", provider_id: "somebody-else" });
    for (const change of [{ answer: { found: false } }, { checked_on: "2026-12-01" }, { checked_by: "ike" }, { target: "somewhere" }, { copy_of: "nothing" }, { case_id: "their-file" }]) await expect(copy(change), JSON.stringify(change)).rejects.toThrow(/a copy has to say/);
    await copy({});
  });

  it("is copied from a file that ended with a no, and from the answer itself", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const [{ id }] = (await sql("select id from credentialing.source_check where workspace_id = $1 and case_id = 'kessler' limit 1", [ws])) as { id: string }[];
    await sql("begin");
    await close(ws, "kessler", "approved");
    await follow(ws, "kessler", "second");
    await expect(copyTo(ws, id, "second")).rejects.toThrow(/a copy has to say/);
    await sql("rollback");
    await close(ws, "kessler", "declined");
    await follow(ws, "kessler", "second");
    await copyTo(ws, id, "second");
    await close(ws, "second", "declined");
    await follow(ws, "second", "third");
    await expect(copyTo(ws, "copy-for-second", "third")).rejects.toThrow(/a copy has to say/);
    await copyTo(ws, id, "third");
  });

  it("does not show that somebody is not on the exclusion list any more, in the database either", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const asked = (id: string, caseId: string, on: string, found: boolean) =>
      put("source_check", { workspace_id: ws, id, case_id: caseId, requirement_id: "exclusion", source: "oig_exclusions", outcome: "answered", answer: { found }, checked_on: on, method: "automatic", checked_by: "nora" });
    const compared = (id: string, caseId: string, on: string, outcome: string) =>
      put("resolution", { workspace_id: ws, id, case_id: caseId, finding_id: "exclusion/possible_match", fingerprint: "f", outcome, reason: "Compared the two records.", identity_check: "Compared the numbers online.", resolved_by: "nora", resolved_on: on });
    await asked("first", "marsh", "2026-12-20", true);
    await compared("it-is", "marsh", "2026-12-20", "same_person");
    await asked("later", "marsh", "2026-12-22", true);
    await close(ws, "marsh", "declined");
    await follow(ws, "marsh", "second");
    await copyTo(ws, "later", "second");
    await compared("it-is-not", "second", TODAY, "not_the_same_person");
    await expect(close(ws, "second", "approved")).rejects.toThrow(/on another file/);
    await asked("today", "second", TODAY, false);
    await close(ws, "second", "approved");
  });

  it("is nobody who has looked again, in the database either", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const byHand = (id: string, caseId: string, who: string) =>
      put("source_check", { workspace_id: ws, id, case_id: caseId, requirement_id: "license", target: "heartland", source: "ok_osteopathic_board", outcome: "answered", answer: { found: true }, checked_on: TODAY, method: "by_hand", reference: "Phoned the board at 9:15 AM", checked_by: who });
    await byHand("before", "tillery", "ike");
    await close(ws, "tillery", "declined");
    await follow(ws, "tillery", "next");
    await copyTo(ws, "before", "next");
    await byHand("hers", "next", "nora");
    const approve = () => close(ws, "next", "approved", [{ id: "license:heartland", state: "done", check: { id: "hers" } }]);
    await expect(approve()).rejects.toThrow(/repeated by a second person/);
    await byHand("his", "next", "ike");
    await approve();
  });

  it("is no new answer about somebody on a roster", async () => {
    const ws = await createWorkspace(here.site.db, null);
    await twin("provider", ws, "marsh", { id: "leon", name: "Leon Mabry", npi: "1990000177" });
    const named = async () => ((await loadSubjects(here.site.db, ws)).get("leon") as Practitioner).namedAtWork;
    const answers = () => sql("select asked_on::text as on from credentialing.staff_answer where workspace_id = $1 and npi = '1990000177'", [ws]);
    const [{ id }] = (await sql("select id from credentialing.source_check where workspace_id = $1 and case_id = 'persimmon' and target = '1990000177'", [ws])) as { id: string }[];
    expect([await answers(), await named()]).toMatchObject([{ length: 1 }, { length: 1 }]);
    await close(ws, "persimmon", "declined");
    await follow(ws, "persimmon", "next");
    await copyTo(ws, id, "next");
    expect([await answers(), await named()]).toMatchObject([{ length: 1 }, { length: 1 }]);
  });
});

describe("an owner who has sold", () => {
  /** A home health agency with an owner who is on the exclusion list. Somebody has compared the numbers: it is them. */
  const excluded = async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW, "organization");
    for (const owner of [{ name: "Victor Stroud", share: "40" }, { name: "Delia Farrow", share: "35" }]) await addTo(here.site.db, dana.id, "owners", owner, NOW);
    const caseId = idOf(await dana.sign());
    const [{ workspaceId }] = await dana.signed();
    const at = desk(workspaceId);
    ok(await sendAll(await at.as(caseId), caseId));
    ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
    ok(await cmd.runChecks(await at.as("ike"), caseId, null));
    const settle = async (id: string, kind: string, outcome: "same_person" | "explained" | "for_committee") => {
      const f = (await at.lines(id)).flatMap((line) => line.findings).find((one) => one.kind === kind && !one.resolution)!;
      return cmd.settleFinding(await at.as("ike"), id, { findingId: f.id, fingerprint: f.fingerprint, outcome, reason: "The signed sale is from January 5.", identityCheck: "Compared the Social Security number online." });
    };
    ok(await settle(caseId, "possible_match", "same_person"));
    await at.settleAll(caseId, "ike");
    ok(await at.decide(caseId, { ...DECLINE, grounds: "excluded", reason: "An owner is on the federal exclusion list." }));
    const again = async (from: string, typed: Record<string, string>) => {
      const entered = await confirmPassword(dana.desk(), PASSWORD);
      if (!entered.ok) throw new Error(entered.error);
      return applyAgain(await at.as(from), from, await at.input(from, { typed }), entered);
    };
    const boxOf = async (id: string, name: string) => `owns${(await at.start(id)).known.owners.findIndex((o) => o.name === name) + 1}`;
    const owners = () => sql("select name, share::float8 as share from credentialing.owner where workspace_id = $1 and provider_id = $2 order by name", [workspaceId, caseId]);
    return { ...dana, caseId, workspaceId, at, settle, again, boxOf, owners };
  };
  const SOLD = { stillRight: "no", changed: "Victor Stroud sold his share on January 5." };
  const about = (lines: Awaited<ReturnType<ReturnType<typeof desk>["lines"]>>) => lines.filter((line) => line.requirement.id === "owner_exclusion").map((line) => line.targetName);

  it("does not leave the file because the form leaves them out", async () => {
    const { at, again, caseId } = await excluded();
    const id = idOf(await again(caseId, {}));
    expect((await at.start(id)).known.owners.map((o) => o.name)).toContain("Victor Stroud");
    expect(about(await at.lines(id))).toContain("Victor Stroud");
    expect(evaluate(await at.load(id), TODAY).barred.join(" ")).toContain("Victor Stroud");
  });

  it("is checked like every other owner until somebody has seen proof, and then the organization can come back", async () => {
    const { at, again, caseId, boxOf, settle, owners } = await excluded();
    const id = idOf(await again(caseId, { ...SOLD, [await boxOf(caseId, "Victor Stroud")]: "0" }));
    ok(await cmd.runChecks(await at.as("ike"), id, null));
    expect((await at.lines(id)).flatMap((line) => line.findings).filter((f) => f.kind === "owner_gone")).toMatchObject([{ title: "Victor Stroud is no longer an owner", settledBy: ["explained", "for_committee"] }]);
    // Somebody says the honest thing about the name first: it is them. That alone rules it out.
    ok(await settle(id, "possible_match", "same_person"));
    expect(evaluate(await at.load(id), TODAY).barred.join(" ")).toContain("Victor Stroud");
    no(await at.decide(id, APPROVE), /./);
    ok(await settle(id, "owner_gone", "explained"));
    expect(about(await at.lines(id))).not.toContain("Victor Stroud");
    await at.settleAll(id, "ike");
    await at.reviewAll(id, "ike");
    expect(evaluate(await at.load(id), TODAY)).toMatchObject({ barred: [], route: "committee" });
    ok(await at.decide(id, APPROVE));
    expect(JSON.stringify(await owners())).not.toContain("Victor Stroud");
    expect(stillMatches(await at.load(id))).toBe(true);
  });

  it("does not go on the word of the applicant when the committee only gets to read it", async () => {
    const { at, again, caseId, boxOf, settle } = await excluded();
    const id = idOf(await again(caseId, { ...SOLD, [await boxOf(caseId, "Victor Stroud")]: "0" }));
    ok(await cmd.runChecks(await at.as("ike"), id, null));
    ok(await settle(id, "owner_gone", "for_committee"));
    expect(about(await at.lines(id))).toContain("Victor Stroud");
    expect(evaluate(await at.load(id), TODAY).barred.join(" ")).toContain("Victor Stroud");
    // And a form after that one still has them, with nothing.
    ok(await at.decide(id, { ...DECLINE, grounds: "excluded", reason: "An owner is on the federal exclusion list." }));
    const next = (await at.start(id)).known;
    expect(next.owners.find((o) => o.name === "Victor Stroud")).toEqual({ name: "Victor Stroud", share: "0" });
    expect(profileOf(next)).toContainEqual(["No longer an owner", "Victor Stroud"]);
    const third = idOf(await again(id, {}));
    expect((await at.lines(third)).flatMap((line) => line.findings).filter((f) => f.kind === "owner_gone")).toHaveLength(1);
  });

  it("makes room for whoever bought it, and an approval takes over the new shares", async () => {
    const { at, again, caseId, boxOf, settle, owners } = await excluded();
    const id = idOf(await again(caseId, { ...SOLD, [await boxOf(caseId, "Victor Stroud")]: "0", [await boxOf(caseId, "Delia Farrow")]: "10", newOwner1: "Anders Quist", newShare1: "30%" }));
    ok(await settle(id, "owner_gone", "explained"));
    ok(await cmd.runChecks(await at.as("ike"), id, null));
    expect(about(await at.lines(id)).sort()).toEqual(["Anders Quist", "Delia Farrow"]);
    // Nobody is asked about a sale twice because something else on that line has changed.
    const file = await at.load(id);
    const later = file.readings.map((r) => (r.field === "attestation_date" ? { ...r, id: "read-again" } : r));
    const gone = evaluate({ ...file, readings: later }, TODAY).lines.flatMap((line) => line.findings).filter((one) => one.kind === "owner_gone");
    expect(gone).toMatchObject([{ resolution: { outcome: "explained" } }]);
    await at.settleAll(id, "ike");
    await at.reviewAll(id, "ike");
    ok(await at.decide(id, APPROVE));
    expect(await owners()).toEqual([{ name: "Anders Quist", share: 30 }, { name: "Delia Farrow", share: 10 }]);
  });

  const clean = [{ id: "facility_application", state: "done" }];
  const approval = (workspaceId: string, id: string) => (lines: object[]) => close(workspaceId, id, "approved", lines, "2026-12-29");

  it("is not taken off by the database either, as long as the decision rests on a line about them or nobody saw proof", async () => {
    const { at, again, caseId, boxOf, settle, workspaceId } = await excluded();
    const id = idOf(await again(caseId, { ...SOLD, [await boxOf(caseId, "Victor Stroud")]: "0" }));
    const write = approval(workspaceId, id);
    const his = (await at.lines(id)).find((line) => line.targetName === "Victor Stroud")!;
    // Nobody has asked the list about him on this file. Then somebody has, and it is him.
    await expect(write(clean)).rejects.toThrow(/exclusion list/);
    ok(await cmd.runChecks(await at.as("ike"), id, null));
    await expect(write(clean)).rejects.toThrow(/exclusion list/);
    ok(await settle(id, "possible_match", "same_person"));
    await expect(write(clean)).rejects.toThrow(/exclusion list/);
    ok(await settle(id, "owner_gone", "explained"));
    // He is in the profile until the approval that takes him off it.
    await expect(write(clean)).rejects.toThrow(/exclusion list/);
    await sql("delete from credentialing.owner where workspace_id = $1 and name = 'Victor Stroud'", [workspaceId]);
    await expect(write([...clean, { id: his.id, state: "done" }])).rejects.toThrow(/exclusion list/);
    // The sale says nothing about the agency itself.
    await sql("begin");
    await put("resolution", { workspace_id: workspaceId, id: "itself", case_id: id, finding_id: "exclusion/possible_match", fingerprint: "f", outcome: "same_person", reason: "It is the same agency.", identity_check: "Compared the numbers online.", resolved_by: "ike", resolved_on: TODAY });
    await expect(write(clean)).rejects.toThrow(/exclusion list/);
    await sql("rollback");
    await write(clean);
  });

  it("is not taken off by the database for less than proof of the sale", async () => {
    const { again, caseId, boxOf, settle, workspaceId } = await excluded();
    const id = idOf(await again(caseId, { ...SOLD, [await boxOf(caseId, "Victor Stroud")]: "0" }));
    ok(await settle(id, "changed", "explained"));
    ok(await settle(id, "owner_gone", "for_committee"));
    await sql("delete from credentialing.owner where workspace_id = $1 and name = 'Victor Stroud'", [workspaceId]);
    await expect(approval(workspaceId, id)(clean)).rejects.toThrow(/exclusion list/);
  });
});

it("takes a letter along that the plan has asked for", async () => {
  const dana = await applicant();
  const { caseId, workspaceId } = dana;
  const at = desk(workspaceId);
  ok(await sendAll(await at.as(caseId), caseId));
  ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
  ok(await cmd.askApplicant(await at.as("nora"), caseId, ["work_history"], "Please tell us about the time without a job."));
  ok(await cmd.writeLetter(await at.as(caseId), caseId, "work_history", null, "I took care of my father, who was ill, from the summer to the spring."));
  ok(await cmd.runChecks(await at.as("nora"), caseId, null));
  await at.settleAll(caseId);
  await at.reviewAll(caseId);
  ok(await at.decide(caseId, DECLINE));
  const entered = await confirmPassword(dana.desk(), PASSWORD);
  if (!entered.ok) throw new Error(entered.error);
  const id = idOf(await applyAgain(await at.as(caseId), caseId, await at.input(caseId), entered));
  const letters = async (one: string) => (await at.lines(one)).find((line) => line.id === "work_history")!.letters.map((d) => d.body);
  expect(await letters(id)).toEqual(await letters(caseId));
  expect(await letters(id)).toHaveLength(1);
});

it("leaves a paper behind that was replaced by a better one", async () => {
  const dana = await applicant();
  const at = desk(dana.workspaceId);
  const { caseId } = dana;
  const ai = async () => ok(await readPapers(await at.as(caseId), caseId, { reader: reader() }));
  ok(await sendPaper(await at.as(caseId), caseId, "training", null, "wrong"));
  ok(await sendAll(await at.as(caseId), caseId));
  await ai();
  ok(await cmd.askApplicant(await at.as("nora"), caseId, ["training"], "Please send us a copy without a smudge."));
  ok(await sendPaper(await at.as(caseId), caseId, "training", null, "right"));
  await ai();
  ok(await cmd.runChecks(await at.as("nora"), caseId, null));
  await at.settleAll(caseId);
  await at.reviewAll(caseId);
  ok(await at.decide(caseId, DECLINE));
  const letters = async (id: string) => (await at.load(id)).documents.filter((d) => d.kind === "training_letter").map((d) => d.body.includes("[not readable]"));
  expect((await letters(caseId)).sort()).toEqual([false, true]);
  const result = await applyAgain(await at.as(caseId), caseId, await at.input(caseId));
  ok(result);
  expect(await letters((result as { caseId: string }).caseId)).toEqual([false]);
});

describe("the button on the page", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
  afterEach(() => void vi.useRealTimers());
  const press = async (fields: Record<string, string>) => {
    const { applyAgain: button } = await import("@/app/actions");
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return button(null, data);
  };

  it("asks for the password on somebody's own desk, and goes on there with the new file", async () => {
    const { at, caseId, workspaceId, desk: from, who } = await declined();
    Object.assign(browser, { db: here.site.db, who: { who, desk: from } });
    browser.cookies.clear();
    browser.cookies.set("desk_workspace", workspaceId);
    browser.cookies.set("desk_person", caseId);
    const { typedName, shown, typed: boxes } = await at.input(caseId);
    const typed = { ...boxes, caseId, typedName, shown, agreed: "yes" };
    expect(await press({ ...typed, password: "a wrong one" })).toMatchObject({ ok: false, error: expect.stringMatching(/not your password/) });
    expect(await press({ ...typed, agreed: "", password: PASSWORD })).toMatchObject({ ok: false, error: expect.stringMatching(/Check the box/) });
    expect(await at.others(caseId)).toEqual([]);
    await expect(press({ ...typed, password: PASSWORD })).rejects.toThrow(/^went to .cases.file-/);
    const [next] = await at.others(caseId);
    expect(next).toMatchObject({ follows: caseId, receivedOn: TODAY });
    expect(browser.cookies.get("desk_person")).toBe(next.id);
  });

  it("asks for it for a full review as well", async () => {
    const { caseId, workspaceId, desk: from, who } = await declined();
    Object.assign(browser, { db: here.site.db, who: { who, desk: from } });
    browser.cookies.clear();
    browser.cookies.set("desk_workspace", workspaceId);
    browser.cookies.set("desk_person", caseId);
    const { signReview } = await import("@/app/actions");
    const signed = (password: string) => {
      const data = new FormData();
      for (const [name, value] of Object.entries({ caseId, typedName: "Robin Ashby", agreed: "yes", shown: "x", password })) data.set(name, value);
      return signReview(null, data);
    };
    expect(await signed("a wrong one")).toMatchObject({ ok: false, error: expect.stringMatching(/not your password/) });
    expect(await signed(PASSWORD)).toMatchObject({ ok: false, error: expect.not.stringMatching(/password/) });
  });
});

describe("a sample file", () => {
  let at: ReturnType<typeof desk>;
  let ws: string;
  beforeEach(async () => {
    ws = await createWorkspace(here.site.db, null);
    at = desk(ws);
    // Of the samples only three doctors have a page of their own. Here the officer of a facility has one too.
    await sql("insert into credentialing.person (workspace_id, id, name, role, case_id) values ($1, 'redbud', 'Carol Winslow', 'applicant', 'redbud')", [ws]);
  });
  const redbud = async () => {
    ok(await cmd.settleFinding(await at.as("ike"), "redbud", await lapsed()));
    // One of its owners shares a name with somebody on the exclusion list.
    await at.settleAll("redbud", "ike");
    await at.reviewAll("redbud", "ike");
    ok(await at.decide("redbud", { ...DECLINE, reason: "The accreditation has lapsed and nothing replaces it." }));
  };
  const lapsed = async () => {
    const f = (await at.lines("redbud")).flatMap((line) => line.findings).find((one) => one.kind === "accreditation_lapsed")!;
    return { findingId: f.id, fingerprint: f.fingerprint, outcome: "for_committee" as const, reason: "Nobody has sent a newer one yet.", identityCheck: "" };
  };

  it("can go on as well, without an account and without a password", async () => {
    await redbud();
    const result = await applyAgain(await at.as("redbud"), "redbud", await at.input("redbud"));
    ok(result);
    const id = (result as { caseId: string }).caseId;
    const file = await at.load(id);
    expect(file.record).toMatchObject({ follows: "redbud", assignedTo: "ike" });
    // A certificate and a survey are two papers of one line. Both come along.
    expect(file.documents.map((d) => d.kind).sort()).toEqual([...new Set(evaluate(await at.load("redbud"), TODAY).lines.flatMap((l) => l.documents))].map((d) => d.kind).sort());
    expect((await at.as(id)).person).toMatchObject({ role: "applicant", caseId: id });
    expect(await at.others(id)).toEqual([{ id: "redbud", reason: "initial", receivedOn: expect.any(String), follows: null, outcome: "declined", decidedOn: TODAY }]);
  });

  it("is followed once", async () => {
    await redbud();
    ok(await applyAgain(await at.as("redbud"), "redbud", await at.input("redbud")));
    no(await applyAgain(await at.as("redbud"), "redbud", await at.input("redbud")), /already a newer application/);
    // The rules of the database say the same.
    const copy = "insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to, follows) select workspace_id, $2, provider_id, $3, received_on, assigned_to, $4 from credentialing.credential_case where workspace_id = $1 and id = $5";
    await expect(sql(copy, [ws, "third", "initial", "redbud", "redbud"])).rejects.toThrow(/unique|duplicate/);
    await expect(sql(copy, [ws, "third", "initial", "marsh", "marsh"])).rejects.toThrow(/follows a decided file/);
    await expect(sql(copy, [ws, "third", "initial", "redbud", "marsh"])).rejects.toThrow(/follows a decided file/);
    await expect(sql(copy, [ws, "third", "monitoring", "redbud", "redbud"])).rejects.toThrow(/check/);
  });

  it("is for the applicant alone, and not before there is a decision", async () => {
    no(await applyAgain(await at.as("redbud"), "redbud", await at.input("redbud")), /still open/);
    await redbud();
    const input = await at.input("redbud");
    for (const who of ["nora", "ike", "osei", "ruth"]) no(await applyAgain(await at.as(who), "redbud", input), /Your role/);
    no(await applyAgain(await at.as("marsh"), "redbud", input), /your own file/);
  });
});

describe("who can apply again", () => {
  /** A file with a form on it, and one thing that was read from the form. */
  const file = (id: string, outcome: "approved" | "declined" | null, { form = "application", field = "job", kind = "practitioner", ...record }: { form?: string | null; field?: string; kind?: string; follows?: string; receivedOn?: string } = {}) => {
    const subject = { kind, id: "them", name: "Robin Ashby", npi: "1990000300", formerNames: [], locations: [], owners: [], staff: [] };
    const all = { id, reason: "initial", receivedOn: TODAY, subject, ...record };
    return {
      record: all,
      documents: form ? [{ id: `${id}-form`, kind: form, target: null, receivedOn: TODAY, requestId: null }] : [],
      readings: [{ id: `${id}-read`, documentId: `${id}-form`, field, value: "A clinic", grounded: true }],
      ...{ checks: [], reviews: [], resolutions: [], requests: [], escalations: [] },
      decision: outcome && { outcome, decidedOn: TODAY, evidence: { record: all } },
    } as unknown as CaseFile;
  };
  const EARLIER = "2026-11-02";
  it.each([
    ["after a no", file("a", "declined"), [], null, null],
    ["after their place has ended", file("a", "approved"), [file("b", "declined", { form: null })], { status: "ended" as const }, null],
    ["not while the file is open", file("a", null), [], null, /^This file is still open/],
    ["not without an application on it", file("a", "declined", { form: null }), [], null, /no application/],
    ["not from the older of two", file("a", "declined"), [file("b", "declined", { follows: "a" })], null, /newer application/],
    ["not with the form of a full review", file("a", "declined", { field: "discipline" }), [], { status: "ended" as const }, /does not ask about work history/],
    ["with the application, when the full review after it was declined", file("a", "approved", { receivedOn: EARLIER }), [file("b", "declined", { field: "discipline" })], { status: "ended" as const }, null],
    ["not with the application of an organization, when its full review was declined", file("a", "approved", { receivedOn: EARLIER, form: "ownership", kind: "organization" }), [file("b", "declined", { field: "owner", form: "ownership", kind: "organization" })], { status: "ended" as const }, /newer application/],
    ["not as a member", file("a", "approved"), [], { status: "active" as const }, /in the network/],
    ["not while somebody looks at another file", file("a", "declined"), [file("b", null, { form: null })], null, /^Another file for this provider is still open/],
  ])("%s", (_, one, others, member, why) => {
    const said = whyNotAgain(one, [one, ...others], member);
    if (why) expect(said).toMatch(why);
    else expect(said).toBeNull();
  });
});

describe("the applicant's page", () => {
  const page = async (at: ReturnType<typeof desk>, id: string, props: object) => {
    const file = await at.load(id);
    return renderToStaticMarkup(createElement(ApplicantView, { file, state: evaluate(file, TODAY), owned: true, ...props }));
  };
  it("offers it with the old application to read, and says where the new one is", async () => {
    const { at, caseId } = await declined();
    const { known, before } = await at.start(caseId);
    const offered = await page(at, caseId, { again: { known, before, today: TODAY, signer: "Robin Ashby", shown: "x", password: null } });
    expect(offered).toContain("Apply again");
    expect(offered).toContain("does not affect your right to appeal");
    expect(offered).toContain("Your password, to confirm that you are signing");
    expect(offered).toContain("Read what you signed on Dec 28, 2026");
    const after = await page(at, caseId, { since: { endedOn: null, appliedAgainOn: "2026-12-28" } });
    expect(after).toContain("You applied again on Dec 28, 2026.");
    expect(after).not.toContain("Sign and send");
  });
  it("does not say that somebody is in the network who is not any more", async () => {
    const { at, again } = await declined();
    const id = ((await again()) as { caseId: string }).caseId;
    ok(await cmd.runChecks(await at.as("nora"), id, null));
    await at.settleAll(id);
    await at.reviewAll(id);
    ok(await at.decide(id, APPROVE));
    expect(await page(at, id, { since: { endedOn: null, appliedAgainOn: null } })).toContain("You are in the network");
    const ended = await page(at, id, { since: { endedOn: "2027-02-01", appliedAgainOn: null } });
    expect(ended).toContain("Your place in the network has ended");
    expect(ended).not.toContain("You are in the network");
  });
});
