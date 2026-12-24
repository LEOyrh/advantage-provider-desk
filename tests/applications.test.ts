// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { loadAudit, loadFiles } from "@/db/load";
import { EMPTY, jobText } from "@/domain/application";
import { MOST, addTo, fillInSample, loadDraft, removeFrom, saveStep } from "@/server/applications";
import { NOW, REAL, TODAY, here, openForApplicants, person, someone, sql } from "./support/applicants";

/** The guided application against a real database, until it is signed: saving, and the NPI registry. */

openForApplicants();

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
    await addTo(here.site.db, dana.id, "work", old, NOW);
    await addTo(here.site.db, dana.id, "work", now, NOW);
    expect((await dana.draft()).jobs).toEqual([now, old]);
    expect(await addTo(here.site.db, dana.id, "work", { ...now, from: "" }, NOW)).toEqual({ ok: false, problems: [{ field: "jobs", part: "from", text: "Choose the month and enter the year it started." }] });
    expect(await addTo(here.site.db, dana.id, "work", { ...now, place: "Clinic 123-45-6789" }, NOW)).toMatchObject({ ok: false });
    await removeFrom(here.site.db, dana.id, "work", jobText(old), NOW);
    expect((await dana.draft()).jobs).toEqual([now]);
  });

  it("takes no list of jobs from a field on a form, where nobody has looked at one", async () => {
    const dana = await someone();
    const job = { from: "2022-02", to: "present", place: "A clinic" };
    await addTo(here.site.db, dana.id, "work", job, NOW);
    for (const jobs of ["none", [{ ...job, place: "Clinic 123-45-6789" }]]) expect(await dana.save("work", { jobs, gapNote: "" } as never)).toMatchObject({ ok: true });
    expect((await dana.draft()).jobs).toEqual([job]);
  });

  it("does not lose a change made at the same moment in another tab", async () => {
    const dana = await someone();
    await Promise.all([dana.save("discipline", { discipline: "no" }), dana.save("limits", { limits: "no" }), dana.save("felony", { felony: "no" })]);
    expect(await dana.draft()).toMatchObject({ discipline: "no", limits: "no", felony: "no" });
  });
});

describe("the NPI registry", () => {
  it("fills in nothing that nobody can see", async () => {
    here.registry = () => person({ basic: { first_name: "DANA\u200b", last_name: "\u202eREED", credential: "MD", status: "A" } });
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toMatchObject({ ok: true });
    const { name } = await dana.draft();
    expect(name).toMatch(/^dana reed$/i);
  });

  it("fills in what it knows, in ordinary letters", async () => {
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toEqual({ ok: true, next: "you" });
    expect(await dana.draft()).toMatchObject({ npi: REAL, name: "Dana O'Brien-Reed", profession: "MD", specialty: "Family Medicine", city: "Broken Arrow" });
    expect(here.asked).toEqual([`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${REAL}`]);
  });

  it.each([
    ["D.O.", "207Q00000X", "DO"],
    ["APRN-CNP", "", "NP"],
    ["FNP-C", "", "NP"],
    ["APRN, CRNA", "367500000X", ""],
    ["", "363LF0000X", "NP"],
    ["PA-C", "363A00000X", ""],
    ["DOCTOR", "", ""],
    ["", "207Q00000X", ""],
  ])("reads the title %j with the code %j as %j", async (credential, code, profession) => {
    here.registry = () => person({ basic: { first_name: "DANA", last_name: "REED", credential, status: "A" }, taxonomies: [{ code, desc: "Something", primary: true }] });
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
    here.registry = () => person({ number: other, basic: { first_name: "SAM", last_name: "HILL", credential: "MD", status: "A" } });
    await dana.save("npi", { npi: other });
    expect((await dana.draft()).name).toBe("Sam Hill");
  });

  it("does not undo what they wrote while it was down", async () => {
    const answer = here.registry;
    here.registry = () => new Response("down", { status: 503 });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    await dana.save("you", { name: "Dana Reed" });
    here.registry = answer;
    await dana.save("npi", { npi: REAL });
    expect(await dana.draft()).toMatchObject({ name: "Dana Reed", specialty: expect.stringMatching(/./) });
  });

  it("is asked once about a number, and again only if it did not answer", async () => {
    const dana = await someone();
    for (let i = 0; i < 3; i += 1) await dana.save("npi", { npi: REAL });
    expect(here.asked).toHaveLength(1);
    expect((await loadDraft(here.site.db, dana.id)).registry).toMatchObject({ npi: REAL, outcome: "answered" });
    here.registry = () => new Response("down", { status: 503 });
    await dana.save("npi", { npi: "9000000007" });
    await dana.save("npi", { npi: "9000000007" });
    expect(here.asked).toHaveLength(3);
  });

  it("cannot be kept busy by one account, which can still go on", async () => {
    here.registry = () => new Response("down", { status: 503 });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    await sql("update credentialing.application_draft set lookups = $2 where account_id = $1", [dana.id, MOST.lookups - 1]);
    for (let i = 0; i < 3; i += 1) expect(await dana.save("npi", { npi: REAL })).toMatchObject({ ok: true });
    expect(here.asked).toHaveLength(2);
    // Nobody was asked the last time, so the file must not say that somebody was and did not respond.
    expect((await loadDraft(here.site.db, dana.id)).registry).toBeNull();
  });

  it("goes on record with the day it was asked, not the day of the signature", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await saveStep(here.site.db, dana.id, "npi", { npi: REAL }, new Date("2026-11-03T18:00:00Z"));
    const result = await dana.sign();
    if (!result.ok) throw new Error(result.error);
    const [{ workspaceId }] = await dana.signed();
    const [file] = await loadFiles(here.site.db, workspaceId, result.caseId);
    expect(file.checks).toMatchObject([{ source: "nppes", checkedOn: "2026-11-03" }]);
    expect((await loadAudit(here.site.db, workspaceId, result.caseId)).map((e) => e.summary).join()).toContain("Looked up this number in the NPI registry on Nov 3, 2026. It returned a result.");
  });

  it("never hears about a made-up number", async () => {
    const dana = await someone();
    await dana.save("npi", { npi: "1990000300" });
    await fillInSample(here.site.db, dana.id, NOW);
    expect(here.asked).toEqual([]);
  });

  it("refuses the number of an organization", async () => {
    here.registry = () => person({ enumeration_type: "NPI-2", basic: { organization_name: "A CLINIC" } });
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
    here.registry = reply;
    const dana = await someone();
    expect(await dana.save("npi", { npi: REAL })).toEqual({ ok: true, next: "you" });
    expect((await loadDraft(here.site.db, dana.id)).registry).toEqual({ npi: REAL, askedOn: TODAY, outcome: "down", answer: null });
  });

  it("keeps that there is nobody with this number", async () => {
    here.registry = () => Response.json({ result_count: 0, results: [] });
    const dana = await someone();
    await dana.save("npi", { npi: REAL });
    expect((await loadDraft(here.site.db, dana.id)).registry).toEqual({ npi: REAL, askedOn: TODAY, outcome: "answered", answer: { found: false } });
  });
});
