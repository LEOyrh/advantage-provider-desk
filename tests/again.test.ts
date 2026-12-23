// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicantView } from "@/components/applicant";
import { loadAudit, loadFiles, loadMemberships, loadPeople } from "@/db/load";
import type { Applicant } from "@/domain/application";
import type { DecisionInput } from "@/domain/decide";
import { reasonOf } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import type { CaseFile } from "@/domain/types";
import { againMark, applyAgain, confirmPassword, formOn, otherFiles, whyNotAgain, type OtherFile, type SigningAgain } from "@/server/again";
import * as cmd from "@/server/commands";
import { readPapers, sendAll, sendPaper } from "@/server/papers";
import { createWorkspace } from "@/server/workspace";
import { PASSWORD } from "./support/accounts";
import { NOW, TODAY, applicant, here, openForApplicants, sql } from "./support/applicants";
import { reader } from "./support/reader";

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

/** After a no: a new file with the papers from last time, a new signature, and every check done again. */

openForApplicants();

const ok = (result: { ok: boolean }) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: { ok: boolean }, why: RegExp) => expect(result).toEqual({ ok: false, error: expect.stringMatching(why) });
const VOTE = { votesFor: 0, votesAgainst: 5, noConflicts: true };
const DECLINE: DecisionInput = { outcome: "declined", reason: "The time without a job was not explained.", grounds: "standards", reviewInMonths: null, ...VOTE, fairnessReviewer: "lund" };
const APPROVE: DecisionInput = { outcome: "approved", reason: "Everything on the file is in order.", grounds: null, reviewInMonths: 36, votesFor: 5, votesAgainst: 0, noConflicts: true, fairnessReviewer: null };

/** A desk, with the same few steps for each kind of person on it. */
function desk(workspaceId: string) {
  const { db } = here.site;
  const load = async (id: string) => (await loadFiles(db, workspaceId, id))[0];
  const as = async (id: string, now = NOW): Promise<cmd.Context> => ({ db, workspaceId, person: (await loadPeople(db, workspaceId)).find((p) => p.id === id)!, now });
  const lines = async (id: string) => evaluate(await load(id), TODAY).lines;
  return {
    load,
    as,
    lines,
    decide: async (id: string, input: DecisionInput, who = "osei") => {
      const file = await load(id);
      return cmd.decide(await as(who), id, { ...input, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, TODAY))) });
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
    input: async (id: string, change: Partial<SigningAgain> = {}): Promise<SigningAgain> => {
      const file = await load(id);
      const form = formOn(evaluate(file, file.decision?.decidedOn ?? TODAY))!;
      return { typedName: (await as(id)).person.name, agreed: true, changed: "", shown: againMark(form), ...change };
    },
    others: async (id: string) => otherFiles(db, workspaceId, (await load(id)).record),
    log: (id: string) => loadAudit(db, workspaceId, id),
  };
}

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
  return { ...dana, at, plan, signer, again: async (change: Partial<SigningAgain> = {}) => applyAgain(await at.as(caseId), caseId, await at.input(caseId, change), await signer()) };
}

describe.each(["person", "organization"] as const)("a %s who was declined", (which) => {
  it("gets a new file with the papers from last time, and is approved on it", async () => {
    const { at, caseId, plan, again, workspaceId, signed } = await declined(which);
    const before = await at.load(caseId);
    const result = await again({ changed: "I have a letter from my last employer now." });
    ok(result);
    const id = (result as { caseId: string }).caseId;

    const file = await at.load(id);
    expect(file.record).toMatchObject({ reason: "initial", follows: caseId, receivedOn: TODAY, assignedTo: plan, subject: before.record.subject });
    expect(reasonOf(file.record)).toBe("New application after a decision");
    // Every paper and value, and nothing that anybody decided or any source said.
    expect(file.documents.map((d) => [d.kind, d.target]).sort()).toEqual(before.documents.map((d) => [d.kind, d.target]).sort());
    const values = (one: CaseFile) => one.readings.filter((r) => !["attestation_date", "changes"].includes(r.field)).map((r) => [r.field, r.value, r.quote, r.readBy, r.grounded]).sort();
    expect(values(file)).toEqual(values(before));
    expect(file).toMatchObject({ checks: [], reviews: [], resolutions: [], requests: [], decision: null });
    const form = file.documents.find((d) => d.receivedOn === TODAY && d.body.includes("SIGNED AGAIN"))!;
    expect(form.body).toContain("What has changed since then: I have a letter from my last employer now.");
    // Somebody has to look at what is new, and say what was done about it.
    expect((await at.lines(id)).flatMap((line) => line.findings).filter((f) => f.kind === "changed")).toMatchObject([{ detail: expect.stringContaining("I have a letter from my last employer now."), settledBy: ["explained", "for_committee"] }]);
    expect((await at.lines(id)).filter((line) => ["read", "ask_applicant"].includes(line.state))).toEqual([]);

    // The old file is as it was, and still what was signed.
    expect(await at.load(caseId)).toEqual(before);
    expect(stillMatches(await at.load(caseId))).toBe(true);
    expect((await at.log(id)).at(-1)).toMatchObject({ actor: id, action: "received", summary: expect.stringMatching(/^Applied again\. The application and \d+ other papers come from the file before\.$/) });
    expect((await at.log(caseId))[0]).toMatchObject({ actor: caseId, action: "applied_again" });

    // Signed like the first one, with the new words in it.
    const [latest] = (await signed()).filter((one) => one.caseId === id);
    expect(latest).toMatchObject({ intact: true, workspaceId, document: form.body, statement: expect.stringContaining("I read this application again.") });

    ok(await cmd.runChecks(await at.as(plan), id, null));
    await at.settleAll(id, plan);
    await at.reviewAll(id, plan);
    ok(await at.decide(id, APPROVE));
    const [member] = await loadMemberships(here.site.db, workspaceId);
    expect(member).toMatchObject({ providerId: before.record.subject.id, status: "active", since: TODAY, endedOn: null });
  });
});

describe("the signature", () => {
  it("is asked for again, in full", async () => {
    const { at, caseId, again, desk: from } = await declined();
    no(await again({ agreed: false }), /Tick the box/);
    no(await again({ typedName: "Somebody Else" }), /Type your name as it is/);
    no(await again({ typedName: "" }), /Type your name as it is/);
    no(await again({ shown: "0".repeat(64) }), /changed after this page was opened/);
    no(await again({ changed: "My number is 123-45-6789." }), /./);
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
    no(await applyAgain(await dana.at.as(caseId), caseId, await dana.at.input(caseId), await dana.signer()), /can send 5 applications/);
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
    const { typedName, shown } = await at.input(caseId);
    const typed = { caseId, typedName, shown, agreed: "yes", changed: "" };
    expect(await press({ ...typed, password: "a wrong one" })).toMatchObject({ ok: false, error: expect.stringMatching(/not your password/) });
    expect(await press({ ...typed, agreed: "", password: PASSWORD })).toMatchObject({ ok: false, error: expect.stringMatching(/Tick the box/) });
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
    no(await applyAgain(await at.as("redbud"), "redbud", await at.input("redbud")), /newer application already/);
    // The rules of the database say the same.
    const copy = "insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to, follows) select workspace_id, $2, provider_id, $3, received_on, assigned_to, $4 from credentialing.credential_case where workspace_id = $1 and id = $5";
    await expect(sql(copy, [ws, "third", "initial", "redbud", "redbud"])).rejects.toThrow(/unique|duplicate/);
    await expect(sql(copy, [ws, "third", "initial", "marsh", "marsh"])).rejects.toThrow(/follows a decided file/);
    await expect(sql(copy, [ws, "third", "initial", "redbud", "marsh"])).rejects.toThrow(/follows a decided file/);
    await expect(sql(copy, [ws, "third", "monitoring", "redbud", "redbud"])).rejects.toThrow(/check/);
  });

  it("is for the applicant alone, and not before there is a decision", async () => {
    no(await applyAgain(await at.as("redbud"), "redbud", { typedName: "Carol Winslow", agreed: true, changed: "", shown: "" }), /still open/);
    await redbud();
    const input = await at.input("redbud");
    for (const who of ["nora", "ike", "osei", "ruth"]) no(await applyAgain(await at.as(who), "redbud", input), /Your role/);
    no(await applyAgain(await at.as("marsh"), "redbud", input), /your own file/);
  });
});

describe("who can apply again", () => {
  const file = (decision: object | null, field = "job") => ({ record: { id: "a", subject: { kind: "practitioner" } }, readings: [{ documentId: "form", field }], decision }) as unknown as CaseFile;
  const form = { id: "form" } as never;
  const other = (change: Partial<OtherFile>): OtherFile => ({ id: "b", reason: "monitoring", receivedOn: TODAY, follows: null, outcome: "declined", decidedOn: TODAY, ...change });
  const no1 = { outcome: "declined" };
  it.each([
    ["after a no", file(no1), form, [], null, null],
    ["after their place has ended", file({ outcome: "approved" }), form, [other({})], { status: "ended" as const }, null],
    ["not while the file is open", file(null), form, [], null, /still open/],
    ["not without an application on it", file(no1), null, [], null, /no application/],
    ["not from the older of two", file(no1), form, [other({ follows: "a", reason: "initial" })], null, /newer application/],
    ["not with the form of a full review", file(no1, "discipline"), form, [], { status: "ended" as const }, /does not ask about earlier jobs/],
    ["not as a member", file({ outcome: "approved" }), form, [], { status: "active" as const }, /in the network/],
    ["not while somebody looks at another file", file(no1), form, [other({ outcome: null, decidedOn: null })], null, /still open/],
  ])("%s", (_, one, paper, others, member, why) => {
    const said = whyNotAgain(one, paper, others, member);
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
    const form = formOn(evaluate(await at.load(caseId), TODAY))!;
    const offered = await page(at, caseId, { again: { form, signer: "Robin Ashby", shown: "x", password: null } });
    expect(offered).toContain("Apply again");
    expect(offered).toContain("your right to appeal stays as it is");
    expect(offered).toContain("Your password, so nobody else can sign for you");
    expect(offered).toContain("Read the application you sent");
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
