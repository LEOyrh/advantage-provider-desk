// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { loadAudit, loadFiles, loadPeople } from "@/db/load";
import { SAMPLE_DOCTORS, jobText, sampleAnswers, type Answers } from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { readByHand, runChecks } from "@/server/commands";
import { QUESTIONS } from "@/domain/form";
import { passwordChanged, recentActivity } from "@/server/accounts";
import { MOST, addTo, fillInSample, loadSigned, removeFrom, shownMark, sign } from "@/server/applications";
import { LIMITS, createWorkspace, findWorkspace, hasRoom } from "@/server/workspace";
import { NOW, REAL, TODAY, applicant, here, openForApplicants, person, someone, sql } from "./support/applicants";
import { PASSWORD } from "./support/accounts";

/** The signature against a real database: who can sign, what is kept, and what arrives on the desk. */

openForApplicants();

describe("signing", () => {
  it.each<[string, (answers: Answers) => Partial<Parameters<typeof sign>[1]>, string]>([
    ["without the box", () => ({ agreed: false }), "Check the box"],
    ["with another name", () => ({ typedName: "Somebody Else" }), "Type your name as it appears on the application: Robin Ashby"],
    ["without a name", () => ({ typedName: "" }), "Type your name"],
    ["with a sentence after the name", () => ({ typedName: "Robin Ashby, who agrees to nothing" }), "Type your name"],
    ["with a number after the name", () => ({ typedName: "Robin Ashby, 123-45-6789" }), "Type your name"],
    ["with a wrong password", () => ({ password: "not my password at all" }), "not your password"],
    ["what another tab changed", (answers) => ({ shown: shownMark({ ...answers, felony: "yes" }) }), "changed after this page was opened"],
  ])("is refused %s, and nothing arrives", async (_, change, words) => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    expect(await dana.sign(change(await dana.draft()))).toMatchObject({ ok: false, error: expect.stringContaining(words) });
    expect(await dana.signed()).toEqual([]);
    expect(await dana.draft()).toEqual(sampleAnswers(TODAY));
  });

  it("is refused while a question is open", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await sql("update credentialing.application_draft set answers = answers - 'felony' where account_id = $1", [dana.id]);
    expect(await dana.sign()).toMatchObject({ ok: false, error: "One question is still open: Felony convictions." });
  });

  it("is refused when signed out", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    dana.jar.clear();
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("signed out") });
  });

  it("is refused when they are signed out, or the password changes, while it is under way", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    const answers = await dana.draft();
    const desk = dana.desk();
    const slow = Object.create(desk.db, {
      transaction: {
        value: async (work: Parameters<typeof desk.db.transaction>[0]) => {
          // Right after the password was found to be good, and before anything is signed.
          const passed = await sql("select 1 from credentialing.account_event where account_id = $1 and what = 'password_confirmed'", [dana.id]);
          if (passed.length > 0) await passwordChanged(desk.db, desk.secret, { id: dana.id, email: "x@example.com" });
          return desk.db.transaction(work);
        },
      },
    });
    expect(await sign({ ...desk, db: slow }, { typedName: answers.name, password: PASSWORD, agreed: true, shown: shownMark(answers) }, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("signed out") });
    expect(await sql("select 1 from credentialing.account_session where account_id = $1", [dana.id])).toEqual([]);
    expect(await dana.signed()).toEqual([]);
    expect(await dana.draft()).toEqual(answers);
  });

  it("is refused when the words of a question changed after the page was opened", async () => {
    const answers = sampleAnswers(TODAY);
    const before = shownMark(answers);
    const question = QUESTIONS[4] as { text: string };
    const { text } = question;
    question.text = "Have you ever been convicted of anything?";
    expect(shownMark(answers)).not.toBe(before);
    question.text = text;
    expect(shownMark(answers)).toBe(before);
  });

  it("keeps the name as it was typed, without what nobody can see", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    expect(await dana.sign({ typedName: " Robin\u200b\u00a0 Ashby, MD\u0007" })).toMatchObject({ ok: true });
    expect((await dana.signed())[0]).toMatchObject({ typedName: "Robin Ashby, MD", intact: true });
  });

  it("happens once, however often the button is pressed", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    const results = await Promise.all([dana.sign(), dana.sign(), dana.sign()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await dana.signed()).toHaveLength(1);
    expect(await dana.sign()).toMatchObject({ ok: false, error: expect.stringContaining("nothing to sign here") });
  });

  it("refuses a second application with the same number, and takes one with another", async () => {
    const dana = await applicant();
    expect(await dana.save("npi", { npi: "1990000300" })).toMatchObject({ ok: false, problems: [{ field: "npi", text: expect.stringContaining("already sent") }] });
    await fillInSample(here.site.db, dana.id, NOW);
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
      await fillInSample(here.site.db, dana.id, NOW);
      expect(await dana.sign()).toMatchObject({ ok: true });
    }
    // Each time the button brought someone else, so nobody has to think of a new number.
    expect((await dana.signed()).map((s) => s.typedName).sort()).toEqual(SAMPLE_DOCTORS.map((d) => d.name).sort());
    await fillInSample(here.site.db, dana.id, NOW);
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

describe("a value on a form someone typed", () => {
  it("is what they signed, so nobody at the plan can read it differently", async () => {
    const { as, caseId, file } = await applicant();
    const [form] = file.documents;
    const reading = file.readings.find((r) => r.field === "felony")!;
    for (const value of ["yes", "no"]) {
      expect(await readByHand(as("nora"), caseId, { documentId: form.id, field: "felony", value, quote: reading.quote.replace(/ No$/, value === "yes" ? " Yes" : " No") })).toMatchObject({ ok: false, error: expect.stringContaining("typed and signed this") });
    }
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
      await here.site.db.transaction(async (tx) => {
        await tx.query("alter table credentialing.signed_application disable trigger add_only");
        await tx.query(`update credentialing.signed_application set ${change} where case_id = $1`, [dana.caseId]);
        await tx.query("alter table credentialing.signed_application enable trigger add_only");
      });
      const [signed] = await loadSigned(here.site.db, change.startsWith("account_id") ? `${dana.id}x` : dana.id);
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

  it.each([["discipline", "action against a license"], ["privileges", "lost or limited privileges"], ["felony", "a felony conviction"], ["limits", "a limit on their ability to work"], ["drugs", "current illegal drug use"]] as const)("sends a yes about %s to the committee", async (field, words) => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await dana.save(field, { [field]: "yes", [`${field}Note`]: "It was a long time ago, in Texas." });
    await dana.sign();
    const [{ workspaceId, caseId }] = await dana.signed();
    const state = evaluate((await loadFiles(here.site.db, workspaceId, caseId))[0], TODAY);
    const finding = state.findings.find((f) => f.kind === "declared")!;
    expect(finding).toMatchObject({ title: `The applicant reports ${words}`, settledBy: ["for_committee"] });
    expect(state.route).toBe("committee");
    expect(state.lines.find((l) => l.id === "application")!.state).toBe("settle");
  });

  it("raises each yes on its own", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    for (const field of ["felony", "drugs"] as const) await dana.save(field, { [field]: "yes", [`${field}Note`]: "It was a long time ago." });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const { findings } = evaluate((await loadFiles(here.site.db, workspaceId))[0], TODAY);
    expect(findings.filter((f) => f.kind === "declared").map((f) => f.id)).toEqual(["application/declared", "application/2/declared"]);
  });

  it("has every gap, not only the first", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await removeFrom(here.site.db, dana.id, "work", jobText((await dana.draft()).jobs[0]), NOW);
    expect((await dana.draft()).gapNote).toBe(""); // it was about another gap
    await dana.save("work", { gapNote: "I looked after a parent, and then I moved." });
    await addTo(here.site.db, dana.id, "work", { from: "2025-03", to: "2025-06", place: "A clinic" }, NOW);
    await dana.save("work", { gapNote: "I looked after a parent, and then I moved." });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const { findings } = evaluate((await loadFiles(here.site.db, workspaceId))[0], TODAY);
    expect(findings.filter((f) => f.kind === "gap").map((f) => f.id)).toEqual(["work_history/gap", "work_history/2/gap"]);
  });

  it("is in the log, by the person who signed", async () => {
    const { workspaceId, caseId } = await applicant();
    expect(await loadAudit(here.site.db, workspaceId, caseId)).toMatchObject([{ actor: caseId, action: "received", summary: "Signed the application and sent it." }]);
  });

  it("has a name someone used before, for the boards that still have it", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await dana.save("you", { otherName: "Robin Vance" });
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    expect((await loadFiles(here.site.db, workspaceId))[0].record.subject).toMatchObject({ formerNames: ["Robin Vance"] });
  });
});

describe("a desk that belongs to an account", () => {
  it("has the plan's people and only this file", async () => {
    const { workspaceId, people, caseId } = await applicant();
    expect((await loadFiles(here.site.db, workspaceId)).map((f) => f.record.id)).toEqual([caseId]);
    expect(people.filter((p) => p.role === "applicant").map((p) => p.id)).toEqual([caseId]);
    expect(people.map((p) => p.role)).toEqual(expect.arrayContaining(["coordinator", "medical_director", "committee_chair", "compliance"]));
  });

  it("is one for each account, and says whose it is", async () => {
    const [dana, sam] = [await applicant(), await applicant()];
    expect(dana.workspaceId).not.toBe(sam.workspaceId);
    expect(await findWorkspace(here.site.db, dana.workspaceId)).toMatchObject({ accountId: dana.id });
    expect(await findWorkspace(here.site.db, await createWorkspace(here.site.db, null))).toMatchObject({ accountId: null });
    expect((await sam.signed()).map((s) => s.caseId)).toEqual([sam.caseId]);
  });

  it("keeps real time, so nothing is signed in the future", async () => {
    const { workspaceId } = await applicant();
    expect(Math.abs((await findWorkspace(here.site.db, workspaceId))!.now.getTime() - Date.now())).toBeLessThan(5000);
  });

  it("is never swept away, and takes no room from visitors", async () => {
    const { workspaceId } = await applicant();
    await sql("update credentialing.workspace set last_used_at = now() - make_interval(days => $2::int), created_at = now() where id = $1", [workspaceId, LIMITS.keepDays * 10]);
    await sql("update credentialing.workspace set created_at = now() - interval '1 hour' where account_id is null");
    await sql("insert into credentialing.account (id, name, email) select 'crowd-' || n, 'Crowd', 'crowd-' || n || '@example.com' from generate_series(1, $1::int) n", [LIMITS.fromEveryoneAMinute]);
    await sql("insert into credentialing.workspace (id, account_id) select gen_random_uuid(), id from credentialing.account where id like 'crowd-%'");
    expect(await hasRoom(here.site.db, null)).toBe(true);
    expect(await findWorkspace(here.site.db, workspaceId)).not.toBeNull();
  });
});

describe("asking sources about someone who applied", () => {
  it("gets simulated answers for a made-up person, on every line that needs no paper", async () => {
    const { as, caseId, workspaceId } = await applicant();
    expect(await runChecks(as("nora"), caseId, null)).toMatchObject({ ok: true });
    const [file] = await loadFiles(here.site.db, workspaceId, caseId);
    expect(file.checks.map((c) => c.requirementId).sort()).toEqual(["claims_history", "discipline", "exclusion", "identity", "opt_out", "preclusion"]);
    expect(here.asked).toEqual([]);
  });

  async function real() {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await dana.save("npi", { npi: REAL });
    const { name } = await dana.draft();
    await dana.sign({ typedName: name });
    const [{ workspaceId, caseId }] = await dana.signed();
    const nora = (await loadPeople(here.site.db, workspaceId)).find((p) => p.id === "nora")!;
    return { ctx: { db: here.site.db, workspaceId, person: nora, now: NOW }, caseId, file: async () => (await loadFiles(here.site.db, workspaceId, caseId))[0] };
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
    here.registry = () => new Response("down", { status: 503 });
    const { ctx, caseId, file } = await real();
    expect((await file()).checks).toMatchObject([{ outcome: "down", answer: null }]);
    here.registry = () => person();
    expect(await runChecks(ctx, caseId, "identity")).toMatchObject({ ok: true });
    expect((await file()).checks.at(-1)).toMatchObject({ outcome: "answered", checkedBy: "nora", answer: { found: true } });
  });

  it("asks the registry only about its own line, and only so often", async () => {
    here.registry = () => new Response("down", { status: 503 });
    const { ctx, caseId, file } = await real();
    here.asked = [];
    await runChecks(ctx, caseId, "discipline");
    expect(here.asked).toEqual([]);
    await sql("update credentialing.workspace set lookups = $2 where id = $1", [ctx.workspaceId, LIMITS.lookups - 2]);
    const answers = await Promise.all(Array.from({ length: 5 }, () => runChecks(ctx, caseId, "identity")));
    expect(here.asked).toHaveLength(2);
    expect(answers.filter((a) => !a.ok)).toHaveLength(3);
    expect(answers.find((a) => !a.ok)).toMatchObject({ error: "This workspace has reached its limit of 60 registry lookups." });
    expect((await file()).checks).toHaveLength(3);
  });

  it("does not ask for someone without the role", async () => {
    const { ctx, caseId } = await real();
    here.asked = [];
    expect(await runChecks({ ...ctx, person: { ...ctx.person, role: "compliance" } }, caseId, "identity")).toMatchObject({ ok: false });
    expect(here.asked).toEqual([]);
  });
});
