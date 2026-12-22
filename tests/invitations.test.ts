// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeEach, describe, expect, it } from "vitest";
import { loadAudit, loadFiles } from "@/db/load";
import { SAMPLE_DOCTORS } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { DEMO_DATE, INVITED, PEOPLE } from "@/seed/world";
import { fillInSample, startInvited } from "@/server/applications";
import * as commands from "@/server/commands";
import * as invitations from "@/server/invitations";
import { MOST_INVITATIONS } from "@/server/invitations";
import { LIMITS, createWorkspace } from "@/server/workspace";
import { NOW, REAL, here, openForApplicants, person, someone, sql } from "./support/applicants";

/** Finding, inviting and following a provider, against a real database. The NPI registry is stood in for. */

openForApplicants();

let ws: string;
beforeEach(async () => {
  ws = await createWorkspace(here.site.db, null);
});
const as = (id: string, space = ws) => ({ db: here.site.db, workspaceId: space, person: PEOPLE.find((p) => p.id === id)!, now: NOW });
const find = (last: string, more: Partial<{ first: string; city: string }> = {}, who = "tessa") => invitations.find(as(who), { last, first: "", city: "", ...more });
const no = (result: unknown, error: string) => expect(result).toMatchObject({ ok: false, error: expect.stringContaining(error) });
async function invite(npi: string | null = null, space = ws) {
  const made = await invitations.invite(as("tessa", space), npi);
  if (!made.ok) throw new Error(made.error);
  return made;
}
const list = async (space = ws) => invitations.loadInvitations(as("tessa", space));
const named = async (name: string) => (await list()).find((i) => i.name === name)!;
const log = async () => (await loadAudit(here.site.db, ws)).filter((e) => e.action === "invited" && e.at.startsWith("2026-12-28"));

const entry = (number: string, first: string, last: string, change: Record<string, unknown> = {}) => ({
  number,
  enumeration_type: "NPI-1",
  basic: { first_name: first, last_name: last, credential: "MD", status: "A" },
  taxonomies: [{ desc: "Pediatrics", primary: true }],
  addresses: [{ address_purpose: "LOCATION", city: "ENID", state: "OK" }],
  ...change,
});
const answers = (...results: unknown[]) => () => Response.json({ result_count: results.length, results });

describe("who may", () => {
  it.each(PEOPLE.filter((p) => p.role !== "recruiter" && p.role !== "compliance"))("does not let a $role find, invite or follow anyone", async ({ id }) => {
    const [one] = await list();
    no(await find("Reed", {}, id), "Your role cannot do this");
    no(await invitations.invite(as(id), null), "Your role cannot do this");
    no(await invitations.renew(as(id), one.id), "Your role cannot do this");
    expect(await invitations.loadInvitations(as(id))).toEqual([]);
    expect(here.asked).toEqual([]);
  });

  it("lets compliance invite too", async () => expect(await invitations.invite(as("ruth"), null)).toMatchObject({ ok: true }));

  it("keeps whoever recruits away from every file and every decision", async () => {
    const tessa = as("tessa");
    const nothing = {} as never;
    const tries: Record<string, () => Promise<unknown>> = {
      runChecks: () => commands.runChecks(tessa, "marsh", null),
      checkByHand: () => commands.checkByHand(tessa, "marsh", "license", nothing),
      readByHand: () => commands.readByHand(tessa, "marsh", nothing),
      reviewLine: () => commands.reviewLine(tessa, "marsh", "license", ""),
      settleFinding: () => commands.settleFinding(tessa, "marsh", nothing),
      askApplicant: () => commands.askApplicant(tessa, "marsh", ["insurance"], "Please send it."),
      sendDocument: () => commands.sendDocument(tessa, "marsh", "insurance", null),
      decide: () => commands.decide(tessa, "fenwick", nothing),
      openRestricted: async () => (await commands.openRestricted(tessa, "fenwick", "data_bank")).result,
      runMonthly: () => commands.runMonthly(tessa),
    };
    // A new command has to be added here, so nobody forgets to think about this role.
    const rules = ["canRequest", "isWaiting"];
    expect(Object.entries(commands).filter(([name, what]) => typeof what === "function" && !rules.includes(name)).map(([name]) => name).sort()).toEqual(Object.keys(tries).sort());
    const before = await loadAudit(here.site.db, ws);
    for (const [name, attempt] of Object.entries(tries)) expect(await attempt(), name).toEqual({ ok: false, error: "Your role cannot do this." });
    expect(await loadAudit(here.site.db, ws)).toEqual(before);
  });
});

describe("finding someone", () => {
  it("asks for people with a practice in Oklahoma, and nothing that means anything else to the registry", async () => {
    here.registry = answers();
    expect(await find(" O’Brien* ", { first: "Zoë&state=TX", city: "Broken  Arrow" })).toMatchObject({ ok: true, people: [], more: false });
    expect(Object.fromEntries(new URL(here.asked[0]).searchParams)).toEqual({
      version: "2.1",
      enumeration_type: "NPI-1",
      state: "OK",
      address_purpose: "PRIMARY",
      last_name: "O'Brien",
      first_name: "Zoe state TX",
      city: "Broken Arrow",
      limit: "200",
    });
  });

  it("puts people who have the name today before those who had it once", async () => {
    here.registry = answers(
      entry("1", "ANN", "ALLEN", { other_names: [{ last_name: "Reed" }] }),
      entry("2", "ZED", "REED"),
      entry("3", "BEA", "REED"),
    );
    const found = await find("reed");
    expect(found.ok && found.people.map((p) => [p.name, p.alsoKnownAs])).toEqual([["Bea Reed", null], ["Zed Reed", null], ["Ann Allen", "Reed"]]);
  });

  it("puts the doctors and nurse practitioners first, by their code when they left the letters out", async () => {
    const as = (code: string, credential = "") => ({ taxonomies: [{ code, desc: "Something", primary: true }], basic: { first_name: "A", last_name: "REED", credential, status: "A" } });
    here.registry = answers(entry("1", "", "", as("101YM0800X", "LPC")), entry("2", "", "", as("208D00000X")), entry("3", "", "", as("363LF0000X")), entry("4", "", "", as("367500000X", "APRN, CRNA")));
    const found = await find("reed");
    expect(found.ok && found.people.map((p) => [p.npi, p.fits, p.profession])).toEqual([["2", true, ""], ["3", true, "NP"], ["1", false, ""], ["4", false, ""]]);
  });

  it("leaves out organizations, closed numbers and answers it cannot read", async () => {
    here.registry = answers(
      entry("1", "A", "REED", { enumeration_type: "NPI-2" }),
      entry("2", "B", "REED", { basic: { first_name: "B", last_name: "REED", credential: "MD", status: "D" } }),
      { number: "3" },
      entry("4", "GOOD", "REED"),
    );
    const found = await find("reed");
    expect(found.ok && found.people.map((p) => p.npi)).toEqual(["4"]);
  });

  it("shows twenty and says when there are more", async () => {
    here.registry = answers(...Array.from({ length: 21 }, (_, i) => entry(String(i), `P${i}`, "REED")));
    const found = await find("reed");
    expect(found.ok && [found.people.length, found.more]).toEqual([20, true]);
  });

  it("needs two letters, and never asks without them", async () => {
    no(await find("R"), "at least two letters");
    expect(await find("**")).toMatchObject({ ok: true, people: [] });
    expect(here.asked).toEqual([]);
  });

  it("takes a number in the same box", async () => {
    const found = await find("123-456 7893");
    expect(found).toMatchObject({ ok: true, people: [{ npi: REAL, name: "Dana O'Brien-Reed", specialty: "Family Medicine", city: "Broken Arrow", here: null }] });
    expect(here.asked).toEqual([`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${REAL}`]);
  });

  it.each([
    ["a wrong digit", "1234567890", () => person(), "is not an NPI number"],
    ["an organization", REAL, () => person({ enumeration_type: "NPI-2" }), "belongs to an organization"],
    ["nobody", REAL, () => Response.json({ results: [] }), "has nobody with this number"],
    ["a counselor", REAL, () => person({ basic: { first_name: "A", last_name: "B", credential: "LPC", status: "A" }, taxonomies: [{ code: "101YM0800X", desc: "Counselor", primary: true }] }), "The form for other professions is not built yet"],
    ["a closed number", REAL, () => person({ basic: { first_name: "A", last_name: "B", credential: "", status: "D" } }), "no longer active"],
    ["a registry that is down", REAL, () => new Response("down", { status: 503 }), "did not answer"],
  ])("says what is wrong with %s, and invites nobody", async (_, npi, reply, words) => {
    here.registry = reply;
    no(await find(npi), words);
    no(await invitations.invite(as("tessa"), npi), words);
    expect(await list()).toHaveLength(INVITED.length);
  });

  it("says who is known here already", async () => {
    here.registry = answers(entry(INVITED[0].npi, "NADIA", "PETROV"), entry("1990000094", "GRACE", "LINDQVIST"), entry("7", "NEW", "PERSON"));
    const found = await find("whoever");
    expect(found.ok && Object.fromEntries(found.people.map((p) => [p.name, p.here]))).toEqual({ "Nadia Petrov": "invited", "Grace Lindqvist": "file", "New Person": null });
  });

  it("stops asking for a desk that has asked too often, for names and numbers alike", async () => {
    await sql("update credentialing.workspace set lookups = $2 where id = $1", [ws, LIMITS.lookups - 1]);
    expect(await find("reed")).toMatchObject({ ok: true });
    no(await find("reed"), "the most it can");
    no(await find(REAL), "the most it can");
    no(await invitations.invite(as("tessa"), REAL), "the most it can");
    expect(here.asked).toHaveLength(1);
  });
});

describe("inviting", () => {
  it("asks the registry who it is, writes it down, and keeps no working link", async () => {
    const made = await invite(REAL);
    expect(made).toMatchObject({ name: "Dana O'Brien-Reed", code: expect.stringMatching(/^[\w-]{22}$/) });
    expect(await named(made.name)).toMatchObject({ npi: REAL, specialty: "Family Medicine", city: "Broken Arrow", invitedBy: "tessa", part: null, sentAt: null });
    expect((await log()).map((e) => [e.actor, e.summary])).toEqual([["tessa", `Invited Dana O'Brien-Reed, NPI ${REAL}, to apply.`]]);
    const everything = JSON.stringify([await sql("select * from credentialing.invitation"), await sql("select * from credentialing.audit_event")]);
    expect(everything).toContain(REAL);
    expect(everything).not.toContain(made.code);
    expect(await invitations.findByCode(here.site.db, made.code)).toMatchObject({ npi: REAL, from: "Tessa Boone", workspaceId: ws });
  });

  it("keeps nothing from the registry that nobody can see", async () => {
    here.registry = () => person({ basic: { first_name: "DANA\u200b", last_name: "\u202eREED", credential: "MD", status: "A" } });
    expect((await invite(REAL)).name).toMatch(/^dana reed$/i);
  });

  it("invites nobody twice, not even at the same moment", async () => {
    const both = await Promise.all([invitations.invite(as("tessa"), REAL), invitations.invite(as("ruth"), REAL)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    no(both.find((r) => !r.ok), "was invited before");
    expect(await log()).toHaveLength(1);
  });

  it("invites nobody who has a file here", async () => {
    await sql("update credentialing.provider set npi = $2 where workspace_id = $1 and id = 'lindqvist'", [ws, REAL]);
    no(await invitations.invite(as("tessa"), REAL), "already has a file here");
  });

  it("has a made-up doctor for each try, until they run out", async () => {
    const names = [];
    for (const doctor of SAMPLE_DOCTORS) names.push([(await invite()).name, doctor.name]);
    for (const [got, expected] of names) expect(got).toBe(expected);
    no(await invitations.invite(as("tessa"), null), "all of our made-up doctors");
    expect(here.asked).toEqual([]);
  });

  it("stops at the most a desk can have", async () => {
    await sql(
      `insert into credentialing.invitation (workspace_id, id, npi, name, profession, specialty, city, invited_by, code_hash)
       select $1::uuid, gen_random_uuid(), (1990001000 + n)::text, 'Someone', '', '', '', 'tessa', md5(($1::uuid)::text || n) || md5(n::text) from generate_series(1, $2::int) n`,
      [ws, MOST_INVITATIONS - INVITED.length],
    );
    no(await invitations.invite(as("tessa"), REAL), "the most it can have");
  });

  it("stops one desk from filling the log with new links", async () => {
    const [{ lines }] = await sql("select count(*)::int as lines from credentialing.audit_event where workspace_id = $1", [ws]) as { lines: number }[];
    await sql("insert into credentialing.audit_event (workspace_id, at, actor, action, summary) select $1::uuid, now(), 'tessa', 'invited', 'Again.' from generate_series(1, $2::int)", [ws, LIMITS.changes - lines - 1]);
    const { code } = await invite();
    const { id } = await named(SAMPLE_DOCTORS[0].name);
    no(await invitations.renew(as("tessa"), id), "had 2000 changes");
    no(await invitations.invite(as("tessa"), null), "had 2000 changes");
    expect(await invitations.findByCode(here.site.db, code)).not.toBeNull();
  });

  it("makes a new link, and the old one stops working", async () => {
    const first = await invite();
    const { id } = await named(first.name);
    const second = await invitations.renew(as("tessa"), id);
    expect(second).toMatchObject({ ok: true, name: first.name });
    expect(await invitations.findByCode(here.site.db, first.code)).toBeNull();
    expect(await invitations.findByCode(here.site.db, (second as { code: string }).code)).toMatchObject({ id });
    expect((await log()).map((e) => e.summary)).toContain(`Made a new link for ${first.name}. The old one stopped working.`);
  });

  it("has no new link for someone who has sent theirs, or for another desk", async () => {
    const other = await createWorkspace(here.site.db, null);
    const [going] = (await list()).filter((i) => !i.sentAt);
    no(await invitations.renew(as("tessa", other), going.id), "does not need a link");
    no(await invitations.renew(as("tessa"), (await named("Joel Marsh")).id), "does not need a link");
    no(await invitations.renew(as("tessa"), "' or true --"), "does not need a link");
  });

  it.each([undefined, "", "short", "'".repeat(22), "x".repeat(22), "x".repeat(5000)])("finds nothing behind the code %j", async (code) => expect(await invitations.findByCode(here.site.db, code)).toBeNull());
});

describe("taking it up", () => {
  const start = (id: string, code: string) => startInvited(here.site.db, id, code, NOW);
  const ROBIN = SAMPLE_DOCTORS[0];

  it("fills in what the plan knew, and goes on to what it did not", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    expect(await start(robin.id, code)).toEqual({ ok: true, next: "you" });
    expect(await robin.draft()).toMatchObject({ npi: ROBIN.npi, name: ROBIN.name, profession: "MD", specialty: "Family medicine", city: "Muskogee", birthDate: "", discipline: "" });
    expect(await named(ROBIN.name)).toMatchObject({ part: "you", startedAt: expect.any(String), sentAt: null });
  });

  it("asks the registry for a real number, so the file has its answer", async () => {
    const [dana, { code }] = [await someone(), await invite(REAL)];
    here.asked = [];
    expect(await start(dana.id, code)).toMatchObject({ ok: true });
    expect(here.asked).toHaveLength(1);
    expect(await dana.draft()).toMatchObject({ npi: REAL, name: "Dana O'Brien-Reed", profession: "MD" });
  });

  it("replaces nothing that somebody has typed", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await robin.save("npi", { npi: ROBIN.npi });
    await robin.save("you", { name: "Robin Q. Ashby", birthDate: "1984-05-07", profession: "MD", specialty: "Surgery" });
    expect(await start(robin.id, code)).toMatchObject({ ok: true });
    expect(await robin.draft()).toMatchObject({ name: "Robin Q. Ashby", specialty: "Surgery" });
  });

  it("does not mix two applications", async () => {
    const [dana, { code }] = [await someone(), await invite()];
    await dana.save("npi", { npi: REAL });
    no(await start(dana.id, code), "another NPI number, 1234567893");
    expect(await named(ROBIN.name)).toMatchObject({ part: null, startedAt: null });
    expect(await dana.draft()).toMatchObject({ npi: REAL });
  });

  it("belongs to the first one who starts", async () => {
    const [robin, stranger, { code }] = [await someone(), await someone(), await invite()];
    const both = await Promise.all([start(robin.id, code), start(stranger.id, code)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    no(both.find((r) => !r.ok), "Someone else has used this invitation");
    const first = both[0].ok ? robin : stranger;
    expect(await start(first.id, code)).toMatchObject({ ok: true });
  });

  it("does nothing with a link that was replaced", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await invitations.renew(as("tessa"), (await named(ROBIN.name)).id);
    no(await start(robin.id, code), "does not work any more");
    expect(await robin.draft()).toMatchObject({ npi: "" });
  });

  it("follows every step, and has no room for an answer", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    await robin.save("you", { name: ROBIN.name, birthDate: "1984-05-07", profession: "MD", specialty: "Surgery" });
    expect((await named(ROBIN.name)).part).toBe("place");
    await fillInSample(here.site.db, robin.id, NOW);
    await robin.save("felony", { felony: "yes", felonyNote: "A secret that stays between us" });
    expect((await named(ROBIN.name)).part).toBe("sign");
    await robin.save("discipline", { discipline: "yes", disciplineNote: "" });
    expect((await named(ROBIN.name)).part).toBe("questions");
    const kept = JSON.stringify(await sql("select * from credentialing.invitation where npi = $1", [ROBIN.npi]));
    for (const secret of ["1984-05-07", "secret", "felony", "discipline"]) expect(kept).not.toContain(secret);
    await expect(sql("update credentialing.invitation set part = 'felony' where npi = $1", [ROBIN.npi])).rejects.toThrow(/check/);
  });

  it("moves nobody else's invitation", async () => {
    const [stranger, robin, { code }] = [await someone(), await someone(), await invite()];
    await start(robin.id, code);
    const before = await list();
    await fillInSample(here.site.db, stranger.id, NOW); // the same made-up doctor
    expect(await stranger.sign()).toMatchObject({ ok: true });
    expect(await list()).toEqual(before);
  });

  it("knows when it was sent, and what became of it, on whichever desk that was decided", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    await fillInSample(here.site.db, robin.id, NOW);
    expect(await robin.sign()).toMatchObject({ ok: true });
    expect(await named(ROBIN.name)).toMatchObject({ part: "sign", sentAt: expect.any(String), outcome: null });
    no(await start(robin.id, code), "already sent");
    const [{ workspaceId }] = await robin.signed();
    await invitations.noteDecision(here.site.db, await createWorkspace(here.site.db, null), ROBIN.npi, true);
    expect((await named(ROBIN.name)).outcome).toBeNull();
    await invitations.noteDecision(here.site.db, workspaceId, ROBIN.npi, false);
    expect((await named(ROBIN.name)).outcome).toBe("decided");
  });

  it("hears about a decision from the signature itself", async () => {
    const [file] = await loadFiles(here.site.db, ws, "fenwick");
    const signed = await commands.decide(as("brandt"), "fenwick", {
      outcome: "approved",
      reason: "Everything was checked at the source and nothing is open.",
      grounds: null,
      reviewInMonths: 36,
      votesFor: null,
      votesAgainst: null,
      noConflicts: false,
      fairnessReviewer: null,
      fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, DEMO_DATE))),
    });
    expect(signed).toMatchObject({ ok: true });
    expect((await list()).filter((i) => i.outcome !== null).map((i) => [i.npi, i.outcome])).toEqual([[file.record.subject.npi, "approved"]]);
  });

  it("forgets what an account did when the account goes", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    expect(await robin.remove()).toMatchObject({ ok: true });
    expect(await named(ROBIN.name)).toMatchObject({ part: null, startedAt: null, movedAt: null, sentAt: null });
    const next = await someone();
    expect(await start(next.id, code)).toMatchObject({ ok: true });
  });
});
