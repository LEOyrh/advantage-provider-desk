// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAudit, loadFiles, loadPeople } from "@/db/load";
import { EMPTY, SAMPLE_DOCTORS, jobText, sampleAnswers, type Answers } from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { runChecks } from "@/server/commands";
import { recentActivity } from "@/server/accounts";
import { MOST, addJob, fillInSample, loadDraft, loadSigned, removeJob, saveStep, shownMark, sign } from "@/server/applications";
import { LIMITS, createWorkspace, findWorkspace, hasRoom } from "@/server/workspace";
import { PASSWORD, openSite } from "./support/accounts";

/** The guided application against a real database: saving, signing, and what arrives on the desk. */

const NOW = new Date("2026-12-28T18:00:00Z");
const TODAY = "2026-12-28";
/** The example number CMS prints in its own rules. It passes the check digit, so it counts as a real one. */
const REAL = "1234567893";

let site: Awaited<ReturnType<typeof openSite>>;
/** What the registry says next. */
let registry: () => Response | Promise<Response>;
let asked: string[] = [];

const person = (change: Record<string, unknown> = {}) =>
  Response.json({
    result_count: 1,
    results: [
      {
        number: REAL,
        enumeration_type: "NPI-1",
        basic: { first_name: "DANA", middle_name: "", last_name: "O'BRIEN-REED", credential: "M.D.", status: "A" },
        taxonomies: [{ desc: "Internal Medicine", primary: false }, { desc: "Family Medicine", primary: true }],
        addresses: [{ address_purpose: "MAILING", city: "DALLAS", state: "TX" }, { address_purpose: "LOCATION", city: "BROKEN ARROW", state: "OK" }],
        ...change,
      },
    ],
  });

async function open() {
  site = await openSite();
  const leaks = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string | URL, options?: RequestInit) => {
    if (!String(url).includes("npiregistry")) return leaks(url, options);
    asked.push(String(url));
    return registry();
  });
}
beforeAll(open);
beforeEach(async () => {
  // The site stops sending mail after so many in a day. This file signs up more people than that.
  if (site.inbox.length > 40) await open();
  asked = [];
  registry = () => person();
});

let count = 0;
/** Someone with a confirmed account, signed in. */
async function someone() {
  const visitor = site.visitor();
  const email = `person-${(count += 1)}@example.com`;
  await visitor.signUp(email);
  await visitor.confirm();
  const { id, email: whose } = (await visitor.who())!;
  expect(whose).toBe(email); // without a new email, the last link would sign in the person before
  const draft = async () => (await loadDraft(site.db, id)).answers;
  return {
    ...visitor,
    id,
    draft,
    save: (step: Parameters<typeof saveStep>[2], typed: Parameters<typeof saveStep>[3]) => saveStep(site.db, id, step, typed, NOW),
    sign: async (change: Partial<Parameters<typeof sign>[1]> = {}) => {
      const answers = await draft();
      return sign(visitor.desk(), { typedName: answers.name, password: PASSWORD, agreed: true, shown: shownMark(answers), ...change }, NOW);
    },
    signed: () => loadSigned(site.db, id),
  };
}
/** Someone who used the made-up doctor and signed. */
async function applicant() {
  const dana = await someone();
  await fillInSample(site.db, dana.id, NOW);
  const result = await dana.sign();
  if (!result.ok) throw new Error(result.error);
  const [{ workspaceId }] = await dana.signed();
  const [file] = await loadFiles(site.db, workspaceId, result.caseId);
  const people = await loadPeople(site.db, workspaceId);
  const as = (id: string) => ({ db: site.db, workspaceId, person: people.find((p) => p.id === id)!, now: NOW });
  return { ...dana, caseId: result.caseId, workspaceId, file, people, as };
}
const sql = (text: string, params: unknown[] = []) => site.db.query(text, params);

describe("saving", () => {
  it("keeps each answer as it comes, and says where to go on", async () => {
    const dana = await someone();
    expect(await dana.save("npi", { npi: "1990000300" })).toEqual({ ok: true, next: "you" });
    expect(await dana.save("discipline", { discipline: "no" })).toEqual({ ok: true, next: "you" });
    expect(await dana.draft()).toMatchObject({ npi: "1990000300", discipline: "no", name: "" });
  });

  it("does not store an answer with a problem, and keeps the good ones beside it", async () => {
    const dana = await someone();
    const result = await dana.save("you", { name: "Dana 123-45-6789", birthDate: "1984-05-17", profession: "MD", specialty: "Surgery" });
    expect(result).toMatchObject({ ok: false, problems: [{ field: "name" }] });
    expect(await dana.draft()).toMatchObject({ name: "", birthDate: "1984-05-17", specialty: "Surgery" });
    const [row] = await sql("select answers::text as answers from credentialing.application_draft where account_id = $1", [dana.id]);
    expect(row.answers).not.toContain("6789");
  });

  it("takes only the answers of the step it is about", async () => {
    const dana = await someone();
    await dana.save("discipline", { discipline: "no", npi: "1990000300", limits: "no" });
    expect(await dana.draft()).toEqual({ ...EMPTY, discipline: "no" });
  });

  it("adds and removes jobs one at a time", async () => {
    const dana = await someone();
    const old = { from: "2018-01", to: "2022-01", place: "An older clinic" };
    const now = { from: "2022-02", to: "present", place: "A clinic" };
    await addJob(site.db, dana.id, old, NOW);
    await addJob(site.db, dana.id, now, NOW);
    expect((await dana.draft()).jobs).toEqual([now, old]);
    expect(await addJob(site.db, dana.id, { ...now, from: "" }, NOW)).toEqual({ ok: false, problems: [{ field: "jobs", text: "Choose the month it started." }] });
    expect(await addJob(site.db, dana.id, { ...now, place: "Clinic 123-45-6789" }, NOW)).toMatchObject({ ok: false });
    await removeJob(site.db, dana.id, jobText(old), NOW);
    expect((await dana.draft()).jobs).toEqual([now]);
  });

  it("does not lose a change made at the same moment in another tab", async () => {
    const dana = await someone();
    await Promise.all([dana.save("discipline", { discipline: "no" }), dana.save("limits", { limits: "no" }), dana.save("felony", { felony: "no" })]);
    expect(await dana.draft()).toMatchObject({ discipline: "no", limits: "no", felony: "no" });
  });
});

describe("the NPI registry", () => {
  it("fills in what it knows, in ordinary letters", async () => {
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toEqual({ ok: true, next: "you" });
    expect(await dana.draft()).toMatchObject({ npi: REAL, name: "Dana O'Brien-Reed", profession: "MD", specialty: "Family Medicine", city: "Broken Arrow" });
    expect(asked).toEqual([`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${REAL}`]);
  });

  it.each([["D.O.", "DO"], ["APRN-CNP", "NP"], ["FNP-C", "NP"], ["PA-C", ""], ["DOCTOR", ""], ["", ""]])("reads the title %s as %s", async (credential, profession) => {
    registry = () => person({ basic: { first_name: "DANA", last_name: "REED", credential, status: "A" } });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    expect((await dana.draft()).profession).toBe(profession);
  });

  it("does not undo a correction, unless it was about another number", async () => {
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    await dana.save("you", { name: "Dana Reed" });
    await dana.save("npi", { npi: REAL });
    expect((await dana.draft()).name).toBe("Dana Reed");
    const other = "9000000007"; // no real one starts with a 9
    registry = () => person({ number: other, basic: { first_name: "SAM", last_name: "HILL", credential: "MD", status: "A" } });
    await dana.save("npi", { npi: other });
    expect((await dana.draft()).name).toBe("Sam Hill");
  });

  it("does not undo what they wrote while it was down", async () => {
    const answer = registry;
    registry = () => new Response("down", { status: 503 });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    await dana.save("you", { name: "Dana Reed" });
    registry = answer;
    await dana.save("npi", { npi: REAL });
    expect(await dana.draft()).toMatchObject({ name: "Dana Reed", specialty: expect.stringMatching(/./) });
  });

  it("is asked once about a number, and again only if it did not answer", async () => {
    const dana = await someone();
    for (let i = 0; i < 3; i += 1) await dana.save("npi", { npi: REAL });
    expect(asked).toHaveLength(1);
    expect((await loadDraft(site.db, dana.id)).registry).toMatchObject({ npi: REAL, outcome: "answered" });
    registry = () => new Response("down", { status: 503 });
    await dana.save("npi", { npi: "9000000007" });
    await dana.save("npi", { npi: "9000000007" });
    expect(asked).toHaveLength(3);
  });

  it("cannot be kept busy by one account, which can still go on", async () => {
    registry = () => new Response("down", { status: 503 });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    await sql("update credentialing.application_draft set lookups = $2 where account_id = $1", [dana.id, MOST.lookups - 1]);
    for (let i = 0; i < 3; i += 1) expect(await dana.save("npi", { npi: REAL })).toMatchObject({ ok: true });
    expect(asked).toHaveLength(2);
    // Nobody was asked the last time, so the file must not say that somebody was and did not answer.
    expect((await loadDraft(site.db, dana.id)).registry).toBeNull();
  });

  it("goes on record with the day it was asked, not the day of the signature", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await saveStep(site.db, dana.id, "npi", { npi: REAL }, new Date("2026-11-03T18:00:00Z"));
    const result = await dana.sign();
    if (!result.ok) throw new Error(result.error);
    const [{ workspaceId }] = await dana.signed();
    const [file] = await loadFiles(site.db, workspaceId, result.caseId);
    expect(file.checks).toMatchObject([{ source: "nppes", checkedOn: "2026-11-03" }]);
    expect((await loadAudit(site.db, workspaceId, result.caseId)).map((e) => e.summary).join()).toContain("Asked the NPI registry about this number on Nov 3, 2026. It answered.");
  });

  it("never hears about a made-up number", async () => {
    const dana = await someone();
    await dana.save("npi", { npi: "1990000300" });
    await fillInSample(site.db, dana.id, NOW);
    expect(asked).toEqual([]);
  });

  it("refuses the number of an organization", async () => {
    registry = () => person({ enumeration_type: "NPI-2", basic: { organization_name: "A CLINIC" } });
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toMatchObject({ ok: false, problems: [{ field: "npi", text: expect.stringContaining("organization") }] });
    expect((await dana.draft()).npi).toBe("");
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ["is down", () => new Response("down", { status: 503 })],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
    ["says something else", () => Response.json({ Errors: [{ description: "NPI must be 10 digits" }] })],
    ["is not JSON", () => new Response("<html>")],
  ])("lets people go on when it %s, and writes down that nobody answered", async (_, reply) => {
    registry = reply;
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toEqual({ ok: true, next: "you" });
    expect((await loadDraft(site.db, dana.id)).registry).toEqual({ npi: REAL, askedOn: TODAY, outcome: "down", answer: null });
  });

  it("keeps that there is nobody with this number", async () => {
    registry = () => Response.json({ result_count: 0, results: [] });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    expect((await loadDraft(site.db, dana.id)).registry).toEqual({ npi: REAL, askedOn: TODAY, outcome: "answered", answer: { found: false } });
  });
});

describe("signing", () => {
  it.each<[string, (answers: Answers) => Partial<Parameters<typeof sign>[1]>, string]>([
    ["without the box", () => ({ agreed: false }), "Tick the box"],
    ["with another name", () => ({ typedName: "Somebody Else" }), "Type your name as it is on the application: Robin Ashby"],
    ["without a name", () => ({ typedName: "" }), "Type your name"],
    ["with a wrong password", () => ({ password: "not my password at all" }), "not your password"],
    ["what another tab changed", (answers) => ({ shown: shownMark({ ...answers, felony: "yes" }) }), "changed after this page was opened"],
  ])("is refused %s, and nothing arrives", async (_, change, words) => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    expect(await dana.sign(change(await dana.draft()))).toMatchObject({ ok: false, error: expect.stringContaining(words) });
    expect(await dana.signed()).toEqual([]);
    expect(await dana.draft()).toEqual(sampleAnswers(TODAY));
  });

  it("is refused while a question is open", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await sql("update credentialing.application_draft set answers = answers - 'felony' where account_id = $1", [dana.id]);
    expect(await dana.sign()).toMatchObject({ ok: false, error: "One question is still open: Felony convictions." });
  });

  it("is refused when signed out", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    dana.jar.clear();
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("signed out") });
  });

  it("happens once, however often the button is pressed", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    const results = await Promise.all([dana.sign(), dana.sign(), dana.sign()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await dana.signed()).toHaveLength(1);
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("nothing here to sign") });
  });

  it("refuses a second application with the same number, and takes one with another", async () => {
    const dana = await applicant();
    expect(await dana.save("npi", { npi: "1990000300" })).toMatchObject({ ok: false, problems: [{ field: "npi", text: expect.stringContaining("already sent") }] });
    await fillInSample(site.db, dana.id, NOW);
    await sql("update credentialing.application_draft set answers = answers || '{\"npi\":\"1990000300\"}' where account_id = $1", [dana.id]);
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("already sent") });
    await dana.save("npi", { npi: "1990000301" });
    expect(await dana.sign()).toMatchObject({ ok: true });
    expect(await dana.signed()).toHaveLength(2);
    // Someone else may have the same number: only this account's own applications count.
    expect(await (await someone()).save("npi", { npi: "1990000300" })).toMatchObject({ ok: true });
  });

  it("stops at a number of applications no real person needs", async () => {
    const dana = await applicant();
    for (let i = 1; i < MOST.applications; i += 1) {
      await fillInSample(site.db, dana.id, NOW);
      expect(await dana.sign()).toMatchObject({ ok: true });
    }
    // Each time the button brought someone else, so nobody has to think of a new number.
    expect((await dana.signed()).map((s) => s.typedName).sort()).toEqual(SAMPLE_DOCTORS.map((d) => d.name).sort());
    await fillInSample(site.db, dana.id, NOW);
    await dana.save("npi", { npi: "1990000401" });
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("One account can send") });
    expect(await dana.signed()).toHaveLength(MOST.applications);
  });

  it("does not look like a wrong password in the account's activity", async () => {
    const dana = await applicant();
    const events = await recentActivity(dana.desk(), (await dana.who())!);
    expect(events[0].what).toBe("password_confirmed");
    expect(events.map((e) => e.what)).not.toContain("wrong_password");
  });

  it("uses the day it is in Oklahoma", () => {
    expect(dayIn(new Date("2026-12-29T03:30:00Z"))).toBe("2026-12-28");
    expect(dayIn(new Date("2026-07-01T04:59:00Z"))).toBe("2026-06-30");
    expect(dayIn(new Date("2027-01-01T12:00:00Z"))).toBe("2027-01-01");
  });
});

describe("what was signed", () => {
  it("is all there, and still matches its hash", async () => {
    const dana = await applicant();
    const [signed] = await dana.signed();
    expect(signed).toMatchObject({ typedName: "Robin Ashby", signedAt: NOW.toISOString(), intact: true, document: dana.file.documents[0].body });
    expect(signed.document).toContain("Date signed: December 28, 2026");
    expect(signed.document).toContain(signed.statement);
  });

  it("cannot be changed or removed in the database", async () => {
    const dana = await applicant();
    await expect(sql("update credentialing.signed_application set typed_name = 'x' where account_id = $1", [dana.id])).rejects.toThrow(/cannot be changed/);
    await expect(sql("delete from credentialing.signed_application where account_id = $1", [dana.id])).rejects.toThrow(/cannot be changed/);
  });

  it.each(["typed_name = 'Robin Ashby '", "statement = 'I agree to anything.'", "answers = answers || '{\"felony\":\"yes\"}'", "document = document || ' '", "signed_at = signed_at + interval '1 millisecond'", "account_id = account_id || 'x'", "address_mark = 'x'", "statement_version = '1'"])(
    "is flagged if someone gets around that: %s",
    async (change) => {
      const dana = await applicant();
      await site.db.transaction(async (tx) => {
        await tx.query("alter table credentialing.signed_application disable trigger add_only");
        await tx.query(`update credentialing.signed_application set ${change} where case_id = $1`, [dana.caseId]);
        await tx.query("alter table credentialing.signed_application enable trigger add_only");
      });
      const [signed] = await loadSigned(site.db, change.startsWith("account_id") ? `${dana.id}x` : dana.id);
      expect(signed.intact).toBe(false);
    },
  );

  it("goes when the account is deleted, with its desk", async () => {
    const dana = await applicant();
    expect(await dana.remove()).toMatchObject({ ok: true });
    expect(await sql("select 1 from credentialing.signed_application where account_id = $1", [dana.id])).toEqual([]);
    expect(await sql("select 1 from credentialing.workspace where id = $1", [dana.workspaceId])).toEqual([]);
  });
});

describe("the file that arrives", () => {
  it("is about the right person, and says what they said", async () => {
    const { file, caseId } = await applicant();
    expect(file.record).toMatchObject({ reason: "initial", receivedOn: TODAY, assignedTo: "nora", subject: { name: "Robin Ashby", npi: "1990000300", profession: "MD", birthDate: "1986-03-09", locations: [{ name: "Cottonwood Family Clinic", city: "Muskogee", state: "OK", employed: true, tribalProgram: false }] } });
    expect(file.readings.length).toBe(12);
    for (const reading of file.readings) expect(reading, reading.field).toMatchObject({ grounded: true, readBy: "person", reader: caseId });
  });

  it("has nothing left to read, and asks for the papers", async () => {
    const { file } = await applicant();
    const lines = new Map(evaluate(file, TODAY).lines.map((line) => [line.id, line.state]));
    expect(lines.get("application")).toBe("review");
    expect(lines.get("work_history")).toBe("settle");
    expect([...lines.values()]).not.toContain("read");
    expect([...lines].filter(([, state]) => state === "ask_applicant").map(([id]) => id.split(":")[0])).toEqual(["license", "training", "board_certification", "dea", "state_drug_registration", "malpractice_cover"]);
  });

  it.each([["discipline", "action against a license"], ["privileges", "lost or limited privileges"], ["felony", "a felony conviction"], ["limits", "a limit on doing the work"], ["drugs", "current illegal drug use"]] as const)("sends a yes about %s to the committee", async (field, words) => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await dana.save(field, { [field]: "yes", [`${field}Note`]: "It was a long time ago, in Texas." });
    await dana.sign();
    const [{ workspaceId, caseId }] = await dana.signed();
    const state = evaluate((await loadFiles(site.db, workspaceId, caseId))[0], TODAY);
    const finding = state.findings.find((f) => f.kind === "declared")!;
    expect(finding).toMatchObject({ title: `The applicant reports ${words}`, settledBy: ["for_committee"] });
    expect(state.route).toBe("committee");
    expect(state.lines.find((l) => l.id === "application")!.state).toBe("settle");
  });

  it("raises each yes on its own", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    for (const field of ["felony", "drugs"] as const) await dana.save(field, { [field]: "yes", [`${field}Note`]: "It was a long time ago." });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const { findings } = evaluate((await loadFiles(site.db, workspaceId))[0], TODAY);
    expect(findings.filter((f) => f.kind === "declared").map((f) => f.id)).toEqual(["application/declared", "application/2/declared"]);
  });

  it("has every gap, not only the first", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await removeJob(site.db, dana.id, jobText((await dana.draft()).jobs[0]), NOW);
    expect((await dana.draft()).gapNote).toBe(""); // it was about another gap
    await dana.save("work", { gapNote: "I looked after a parent, and then I moved." });
    await addJob(site.db, dana.id, { from: "2025-03", to: "2025-06", place: "A clinic" }, NOW);
    await dana.save("work", { gapNote: "I looked after a parent, and then I moved." });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const { findings } = evaluate((await loadFiles(site.db, workspaceId))[0], TODAY);
    expect(findings.filter((f) => f.kind === "gap").map((f) => f.id)).toEqual(["work_history/gap", "work_history/2/gap"]);
  });

  it("is in the log, by the person who signed", async () => {
    const { workspaceId, caseId } = await applicant();
    expect(await loadAudit(site.db, workspaceId, caseId)).toMatchObject([{ actor: caseId, action: "received", summary: "Signed the application and sent it." }]);
  });

  it("has a name someone used before, for the boards that still have it", async () => {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await dana.save("you", { otherName: "Robin Vance" });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    expect((await loadFiles(site.db, workspaceId))[0].record.subject).toMatchObject({ formerNames: ["Robin Vance"] });
  });
});

describe("a desk that belongs to an account", () => {
  it("has the plan's people and only this file", async () => {
    const { workspaceId, people, caseId } = await applicant();
    expect((await loadFiles(site.db, workspaceId)).map((f) => f.record.id)).toEqual([caseId]);
    expect(people.filter((p) => p.role === "applicant").map((p) => p.id)).toEqual([caseId]);
    expect(people.map((p) => p.role)).toEqual(expect.arrayContaining(["coordinator", "medical_director", "committee_chair", "compliance"]));
  });

  it("is one for each account, and says whose it is", async () => {
    const [dana, sam] = [await applicant(), await applicant()];
    expect(dana.workspaceId).not.toBe(sam.workspaceId);
    expect(await findWorkspace(site.db, dana.workspaceId)).toMatchObject({ accountId: dana.id });
    expect(await findWorkspace(site.db, await createWorkspace(site.db, null))).toMatchObject({ accountId: null });
    expect((await sam.signed()).map((s) => s.caseId)).toEqual([sam.caseId]);
  });

  it("keeps real time, so nothing is signed in the future", async () => {
    const { workspaceId } = await applicant();
    expect(Math.abs((await findWorkspace(site.db, workspaceId))!.now.getTime() - Date.now())).toBeLessThan(5000);
  });

  it("is never swept away, and takes no room from visitors", async () => {
    const { workspaceId } = await applicant();
    await sql("update credentialing.workspace set last_used_at = now() - make_interval(days => $2::int), created_at = now() where id = $1", [workspaceId, LIMITS.keepDays * 10]);
    await sql("update credentialing.workspace set created_at = now() - interval '1 hour' where account_id is null");
    await sql("insert into credentialing.account (id, name, email) select 'crowd-' || n, 'Crowd', 'crowd-' || n || '@example.com' from generate_series(1, $1::int) n", [LIMITS.fromEveryoneAMinute]);
    await sql("insert into credentialing.workspace (id, account_id) select gen_random_uuid(), id from credentialing.account where id like 'crowd-%'");
    expect(await hasRoom(site.db, null)).toBe(true);
    expect(await findWorkspace(site.db, workspaceId)).not.toBeNull();
  });
});

describe("asking sources about someone who applied", () => {
  it("gets simulated answers for a made-up person, on every line that needs no paper", async () => {
    const { as, caseId, workspaceId } = await applicant();
    expect(await runChecks(as("nora"), caseId, null)).toMatchObject({ ok: true });
    const [file] = await loadFiles(site.db, workspaceId, caseId);
    expect(file.checks.map((c) => c.requirementId).sort()).toEqual(["claims_history", "discipline", "exclusion", "identity", "opt_out", "preclusion"]);
    expect(asked).toEqual([]);
  });

  async function real() {
    const dana = await someone();
    await fillInSample(site.db, dana.id, NOW);
    await dana.save("npi", { npi: REAL });
    const { name } = await dana.draft();
    await dana.sign({ typedName: name });
    const [{ workspaceId, caseId }] = await dana.signed();
    const nora = (await loadPeople(site.db, workspaceId)).find((p) => p.id === "nora")!;
    return { ctx: { db: site.db, workspaceId, person: nora, now: NOW }, caseId, file: async () => (await loadFiles(site.db, workspaceId, caseId))[0] };
  }

  it("has the registry's real answer from the start", async () => {
    const { file } = await real();
    const { checks } = await file();
    expect(checks).toMatchObject([{ requirementId: "identity", source: "nppes", outcome: "answered", method: "automatic", answer: { found: true, number: REAL, name: "Dana O'Brien-Reed", status: "Active" } }]);
    expect(evaluate(await file(), TODAY).lines.find((l) => l.id === "identity")!.state).toBe("review");
  });

  it("never makes anything up about a real person", async () => {
    const { ctx, caseId, file } = await real();
    for (const line of [null, "discipline", "exclusion"]) {
      expect(await runChecks(ctx, caseId, line)).toMatchObject({ ok: false, error: expect.stringContaining("can belong to a real person") });
    }
    expect((await file()).checks).toHaveLength(1);
  });

  it("asks the registry again when it did not answer the first time", async () => {
    registry = () => new Response("down", { status: 503 });
    const { ctx, caseId, file } = await real();
    expect((await file()).checks).toMatchObject([{ outcome: "down", answer: null }]);
    registry = () => person();
    expect(await runChecks(ctx, caseId, "identity")).toMatchObject({ ok: true });
    expect((await file()).checks.at(-1)).toMatchObject({ outcome: "answered", checkedBy: "nora", answer: { found: true } });
  });

  it("does not ask for someone without the role", async () => {
    const { ctx, caseId } = await real();
    asked = [];
    expect(await runChecks({ ...ctx, person: { ...ctx.person, role: "compliance" } }, caseId, "identity")).toMatchObject({ ok: false });
    expect(asked).toEqual([]);
  });
});
