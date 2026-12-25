// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeEach, describe, expect, it } from "vitest";
import { loadAudit, loadFiles } from "@/db/load";
import { SAMPLE_DOCTORS, STEPS, openStep } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { PARTS } from "@/domain/invitation";
import { DEMO_DATE, INVITED, PEOPLE } from "@/seed/world";
import { chooseApplicant, fillInSample, saveStep, startInvited } from "@/server/applications";
import * as commands from "@/server/commands";
import * as declines from "@/server/declines";
import * as feed from "@/server/feed-commands";
import * as invitations from "@/server/invitations";
import { MOST_INVITATIONS } from "@/server/invitations";
import * as lessons from "@/server/lessons";
import * as again from "@/server/again";
import { signReview } from "@/server/sign-review";
import * as papers from "@/server/papers";
import * as rosters from "@/server/rosters";
import * as scans from "@/server/scans";
import { LIMITS, createWorkspace } from "@/server/workspace";
import { COMMANDS } from "./support/commands";
import { NOW, REAL, here, openForApplicants, person, someone, sql } from "./support/applicants";
import { decideFully } from "./support/decline";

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
    no(await find("Reed", {}, id), "Your role does not have permission to do this");
    no(await invitations.invite(as(id), null), "Your role does not have permission to do this");
    no(await invitations.renew(as(id), one.id), "Your role does not have permission to do this");
    expect(await invitations.loadInvitations(as(id))).toEqual([]);
    expect(here.asked).toEqual([]);
  });

  it("lets compliance invite too", async () => expect(await invitations.invite(as("ruth"), null)).toMatchObject({ ok: true }));

  it("keeps whoever recruits away from every file and every decision", async () => {
    const tessa = as("tessa");
    const nothing = {} as never;
    await scans.readPage(as("nora"), "fax");
    const { readId } = (await scans.loadPages(here.site.db, ws)).fax;
    const tries: Record<string, () => Promise<unknown>> = {
      runChecks: () => commands.runChecks(tessa, "marsh", null),
      checkByHand: () => commands.checkByHand(tessa, "marsh", "license", nothing),
      readByHand: () => commands.readByHand(tessa, "marsh", nothing),
      reviewLine: () => commands.reviewLine(tessa, "marsh", "license", ""),
      settleFinding: () => commands.settleFinding(tessa, "marsh", nothing),
      askApplicant: () => commands.askApplicant(tessa, "marsh", ["insurance"], "Please send it."),
      sendDocument: () => commands.sendDocument(tessa, "marsh", "insurance", null),
      writeLetter: () => commands.writeLetter(tessa, "marsh", "insurance", null, ""),
      askColleague: () => commands.askColleague(tessa, "marsh", "license", nothing),
      answerColleague: () => commands.answerColleague(tessa, "marsh", readId, ""),
      takeBackQuestion: () => commands.takeBackQuestion(tessa, "marsh", readId),
      decide: () => commands.decide(tessa, "fenwick", nothing),
      confirmDecline: () => declines.confirmDecline(tessa, "fenwick", readId),
      sendBackDecline: () => declines.sendBackDecline(tessa, "fenwick", readId, ""),
      withdrawDecline: () => declines.withdrawDecline(tessa, "fenwick", readId),
      openRestricted: async () => (await commands.openRestricted(tessa, "fenwick", "data_bank")).result,
      runMonthly: () => commands.runMonthly(tessa),
      readPage: () => scans.readPage(tessa, "fax"),
      readAgain: () => scans.readAgain(tessa, readId),
      sayWhatItSays: () => scans.sayWhatItSays(tessa, readId, "holder", { absent: true }),
      fileThePage: () => scans.fileThePage(tessa, "fax", readId, 1),
      teachAI: () => lessons.teachAI(tessa, readId, "holder", "Look at the top line."),
      approveNote: () => lessons.approveNote(tessa, readId),
      stopNote: () => lessons.stopNote(tessa, readId),
      updateRoster: () => rosters.updateRoster(tessa, "cottonwood", nothing),
      sendAgain: () => feed.sendAgain(tessa),
      correctClaims: () => feed.correctClaims(tessa, "1990000607 heartland"),
      savePlace: () => feed.savePlace(tessa, "heartland", nothing),
      saveListing: () => feed.saveListing(tessa, "rusk", nothing),
      switchClaims: () => feed.switchClaims(tessa, false),
      sendPaper: () => papers.sendPaper(tessa, "marsh", "insurance", null, "right"),
      sendAll: () => papers.sendAll(tessa, "marsh"),
      readPapers: () => papers.readPapers(tessa, "marsh"),
      applyAgain: () => again.applyAgain(tessa, "marsh", nothing),
      signReview: () => signReview(tessa, "marsh", nothing),
    };
    // A new command has to be added here, so nobody forgets to think about this role.
    expect(Object.keys(tries).sort()).toEqual(COMMANDS);
    const before = await loadAudit(here.site.db, ws);
    for (const [name, attempt] of Object.entries(tries)) expect(await attempt(), name).toEqual({ ok: false, error: "Your role does not have permission to do this." });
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
    ["a wrong digit", "1234567890", () => person(), "not a valid NPI number"],
    ["an organization", REAL, () => person({ enumeration_type: "NPI-2" }), "belongs to an organization"],
    ["nobody", REAL, () => Response.json({ results: [] }), "has no provider with this number"],
    ["a counselor", REAL, () => person({ basic: { first_name: "A", last_name: "B", credential: "LPC", status: "A" }, taxonomies: [{ code: "101YM0800X", desc: "Counselor", primary: true }] }), "The form does not support other professions yet"],
    ["a closed number", REAL, () => person({ basic: { first_name: "A", last_name: "B", credential: "", status: "D" } }), "no longer active"],
    ["a registry that is down", REAL, () => new Response("down", { status: 503 }), "did not respond"],
  ])("says what is wrong with %s, and invites nobody", async (_, npi, reply, words) => {
    here.registry = reply;
    no(await find(npi), words);
    no(await invitations.invite(as("tessa"), npi), words);
    expect(await list()).toHaveLength(INVITED.length);
  });

  it("shows text from the registry on one line, without what nobody can see, and not a page of it", async () => {
    here.registry = answers(
      entry("1", "ANN\nHAS A NEW NUMBER", "RE\u202eED\ufe0f", { taxonomies: [{ desc: "Pediatrics\u200b\r\n" + "x".repeat(5000), primary: true }], other_names: [{ last_name: "Q\u2066" }] }),
      entry("2", "BEA", "ALLEN", { other_names: [{ last_name: "re\u00aded" }] }),
    );
    const found = await find("reed");
    const [ann, bea] = found.ok ? found.people : [];
    expect([ann.name, bea.alsoKnownAs]).toEqual(["Ann Has A New Number Reed", "Reed"]);
    expect(ann.specialty).toMatch(/^Pediatrics x{100,200}$/);
    expect(JSON.stringify(found)).not.toMatch(/[\p{Cf}\p{DI}]|\\n|\\r/u);
  });

  it("says who is known here already", async () => {
    here.registry = answers(entry(INVITED[0].npi, "NADIA", "PETROV"), entry("1990000094", "GRACE", "LINDQVIST"), entry("7", "NEW", "PERSON"));
    const found = await find("whoever");
    expect(found.ok && Object.fromEntries(found.people.map((p) => [p.name, p.here]))).toEqual({ "Nadia Petrov": "invited", "Grace Lindqvist": "file", "New Person": null });
  });

  it("stops asking for a desk that has asked too often, for names and numbers alike", async () => {
    await sql("update credentialing.workspace set lookups = $2 where id = $1", [ws, LIMITS.lookups - 1]);
    expect(await find("reed")).toMatchObject({ ok: true });
    no(await find("reed"), "limit of 60 registry lookups");
    no(await find(REAL), "limit of 60 registry lookups");
    no(await invitations.invite(as("tessa"), REAL), "limit of 60 registry lookups");
    expect(here.asked).toHaveLength(1);
  });
});

describe("inviting", () => {
  it("asks the registry who it is, writes it down, and keeps no working link", async () => {
    const made = await invite(REAL);
    expect(made).toMatchObject({ name: "Dana O'Brien-Reed", code: expect.stringMatching(/^[\w-]{22}$/) });
    expect(await named(made.name)).toMatchObject({ npi: REAL, specialty: "Family Medicine", city: "Broken Arrow", invitedBy: "tessa", part: null, sentOn: null });
    expect((await log()).map((e) => [e.actor, e.summary])).toEqual([["tessa", `Invited Dana O'Brien-Reed, NPI ${REAL}, to apply.`]]);
    const everything = JSON.stringify([await sql("select * from credentialing.invitation"), await sql("select * from credentialing.audit_event")]);
    expect(everything).toContain(REAL);
    expect(everything).not.toContain(made.code);
    expect(await invitations.findByCode(here.site.db, made.code)).toMatchObject({ npi: REAL, from: "Tessa Boone", used: false, accountId: null });
  });

  it("keeps nothing from the registry that nobody can see", async () => {
    here.registry = () => person({ basic: { first_name: "DANA\u200b", last_name: "\u202eREED", credential: "MD", status: "A" } });
    expect((await invite(REAL)).name).toMatch(/^dana reed$/i);
  });

  it("invites nobody twice, not even at the same moment", async () => {
    const both = await Promise.all([invitations.invite(as("tessa"), REAL), invitations.invite(as("ruth"), REAL)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    no(both.find((r) => !r.ok), "was already invited");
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
    no(await invitations.invite(as("tessa"), null), "all of the sample doctors");
    expect(here.asked).toEqual([]);
  });

  it("stops at the most a desk can have", async () => {
    await sql(
      `insert into credentialing.invitation (workspace_id, id, npi, name, profession, specialty, city, invited_by, invited_on, code_hash)
       select $1::uuid, gen_random_uuid(), (1990001000 + n)::text, 'Someone', '', '', '', 'tessa', '2026-12-28', md5(($1::uuid)::text || n) || md5(n::text) from generate_series(1, $2::int) n`,
      [ws, MOST_INVITATIONS - INVITED.length],
    );
    no(await invitations.invite(as("tessa"), REAL), "limit of 40 invitations");
  });

  it("stops one desk from filling the log with new links", async () => {
    const [{ lines }] = await sql("select count(*)::int as lines from credentialing.audit_event where workspace_id = $1", [ws]) as { lines: number }[];
    await sql("insert into credentialing.audit_event (workspace_id, at, actor, action, summary) select $1::uuid, now(), 'tessa', 'invited', 'Again.' from generate_series(1, $2::int)", [ws, LIMITS.changes - lines - 1]);
    const { code } = await invite();
    const { id } = await named(SAMPLE_DOCTORS[0].name);
    no(await invitations.renew(as("tessa"), id), "limit of 2000 changes");
    no(await invitations.invite(as("tessa"), null), "limit of 2000 changes");
    expect(await invitations.findByCode(here.site.db, code)).not.toBeNull();
  });

  it("makes a new link, and the old one stops working", async () => {
    const first = await invite();
    const { id } = await named(first.name);
    const second = await invitations.renew(as("tessa"), id);
    expect(second).toMatchObject({ ok: true, name: first.name });
    expect(await invitations.findByCode(here.site.db, first.code)).toBeNull();
    expect(await invitations.findByCode(here.site.db, (second as { code: string }).code)).toMatchObject({ id });
    expect((await log()).map((e) => e.summary)).toContain(`Created a new link for ${first.name}. The old link no longer works.`);
  });

  it("has no new link for someone who has sent theirs, or for another desk", async () => {
    const other = await createWorkspace(here.site.db, null);
    const [going] = (await list()).filter((i) => !i.sentOn);
    no(await invitations.renew(as("tessa", other), going.id), "no longer needs a link");
    no(await invitations.renew(as("tessa"), (await named("Joel Marsh")).id), "no longer needs a link");
    no(await invitations.renew(as("tessa"), "' or true --"), "no longer needs a link");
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
    expect(await named(ROBIN.name)).toMatchObject({ part: "you", movedOn: "2026-12-28", sentOn: null });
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

  it("keeps what somebody typed before they gave a number, with an invitation or without", async () => {
    const mine = { name: "Dana Q. Reed", birthDate: "1984-05-07", profession: "DO", specialty: "Surgery" };
    const [invited, alone, { code }] = [await someone(), await someone(), await invite(REAL)];
    for (const dana of [invited, alone]) await dana.save("you", mine);
    expect(await start(invited.id, code)).toMatchObject({ ok: true });
    await alone.save("npi", { npi: REAL });
    // The city was empty, so that one comes from the registry.
    for (const dana of [invited, alone]) expect(await dana.draft()).toMatchObject({ npi: REAL, ...mine, city: "Broken Arrow" });
  });

  it("does not mix two applications", async () => {
    const [dana, { code }] = [await someone(), await invite()];
    await dana.save("npi", { npi: REAL });
    no(await start(dana.id, code), "a different NPI number, 1234567893");
    expect(await named(ROBIN.name)).toMatchObject({ part: null, movedOn: null });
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

  it("goes back to the right person with a new link, whoever got hold of the first one", async () => {
    const [stranger, robin, first] = [await someone(), await someone(), await invite()];
    await start(stranger.id, first.code);
    await fillInSample(here.site.db, stranger.id, NOW);
    no(await start(robin.id, first.code), "Someone else has used this invitation");
    const second = (await invitations.renew(as("tessa"), (await named(ROBIN.name)).id)) as { code: string };
    // Until somebody uses the new link, the list still follows whoever started.
    expect(await named(ROBIN.name)).toMatchObject({ part: "sign" });
    expect(await start(robin.id, second.code)).toEqual({ ok: true, next: "you" });
    expect(await named(ROBIN.name)).toMatchObject({ part: "you" });
    expect(await stranger.sign()).toMatchObject({ ok: true });
    expect(await named(ROBIN.name)).toMatchObject({ part: "you", sentOn: null });
    no(await start((await someone()).id, second.code), "Someone else has used this invitation");
  });

  it("goes on where they were for someone who lost their own link", async () => {
    const [robin, first] = [await someone(), await invite()];
    await start(robin.id, first.code);
    await fillInSample(here.site.db, robin.id, NOW);
    // A yes without its explanation. Coming back with a new link must not show it any more than staying would.
    await robin.save("felony", { felony: "yes", felonyNote: "" });
    const second = (await invitations.renew(as("tessa"), (await named(ROBIN.name)).id)) as { code: string };
    expect(await start(robin.id, second.code)).toEqual({ ok: true, next: "felony" });
    expect(await named(ROBIN.name)).toMatchObject({ part: "sign" });
    no(await start((await someone()).id, second.code), "Someone else has used this invitation");
  });

  it("does not start with a link that was replaced a moment ago", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    const { id } = await named(ROBIN.name);
    // Both were open already when the new link was made.
    const [, late] = await Promise.all([invitations.renew(as("tessa"), id), invitations.takeUp(here.site.db, code, robin.id, "2026-12-28")]);
    expect([late, (await named(ROBIN.name)).part]).toEqual([false, null]);
  });

  it("is followed from one desk, the one they are told about", async () => {
    const other = await createWorkspace(here.site.db, null);
    const [robin, here1, there] = [await someone(), await invite(), await invite(null, other)];
    await start(robin.id, here1.code);
    await start(robin.id, there.code);
    await fillInSample(here.site.db, robin.id, NOW);
    expect(await named(ROBIN.name)).toMatchObject({ part: null, movedOn: null });
    expect((await list(other)).find((i) => i.name === ROBIN.name)).toMatchObject({ part: "sign" });
    // Someone who is told no keeps the desk they had.
    const [stranger, third] = [await someone(), await invite(null, await createWorkspace(here.site.db, null))];
    await start(stranger.id, third.code);
    no(await start(robin.id, third.code), "Someone else has used this invitation");
    expect((await list(other)).find((i) => i.name === ROBIN.name)).toMatchObject({ part: "sign" });
  });

  it("does nothing with a link that was replaced", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await invitations.renew(as("tessa"), (await named(ROBIN.name)).id);
    no(await start(robin.id, code), "is no longer valid");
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
    const kept = JSON.stringify([await sql("select * from credentialing.invitation where workspace_id = $1", [ws]), await sql("select * from credentialing.invitation_progress where workspace_id = $1", [ws])]);
    expect(kept).toContain(ROBIN.npi);
    for (const secret of ["1984-05-07", "secret", "felony", "discipline"]) expect(kept).not.toContain(secret);
    const put = (part: string) => sql("update credentialing.invitation_progress set part = $3 where workspace_id = $1 and npi = $2", [ws, ROBIN.npi, part]);
    await put("questions");
    for (const { id } of STEPS.filter((step) => !(step.id in PARTS))) await expect(put(id), id).rejects.toThrow("invitation_progress_part_check");
  });

  it("stands still while the same person fills in the form of an organization", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    const before = await list();
    const later = new Date("2026-12-30T18:00:00Z");
    await chooseApplicant(here.site.db, robin.id, "organization", later);
    await saveStep(here.site.db, robin.id, "number", { orgNpi: "1990000359" }, later);
    expect(await list()).toEqual(before);
    await chooseApplicant(here.site.db, robin.id, "person", later);
    expect(await list()).not.toEqual(before);
  });

  it("looks the same after a yes as after a no, whichever question it was", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    await fillInSample(here.site.db, robin.id, NOW);
    const before = await list();
    let waiting = 0;
    for (const { id, fields } of STEPS.filter((step) => !(step.id in PARTS))) {
      for (const answer of ["yes", "no", ""]) {
        await robin.save(id, Object.fromEntries(fields.map((field) => [field, field.endsWith("Note") ? "Hm" : answer])));
        expect(await list(), `${id} ${answer}`).toEqual(before);
        if (openStep(await robin.draft(), "2026-12-28") !== null) waiting++;
      }
    }
    // A yes with too short a note is saved, and leaves the question open. That is what the list must not show.
    expect(waiting).toBeGreaterThanOrEqual(5);
  });

  it("tells the day of an answer and not the time, so nobody can count them", async () => {
    const [robin, ada, one, two] = [await someone(), await someone(), await invite(), await invite()];
    await start(robin.id, one.code);
    await start(ada.id, two.code);
    await sql("update credentialing.application_draft set answers = jsonb_set(answers, '{profession}', '\"\"') where account_id = $1", [robin.id]);
    const before = await list();
    await robin.save("you", { name: ROBIN.name, birthDate: "1984-05-07", profession: "", specialty: "Surgery" });
    expect(await robin.draft()).toMatchObject({ birthDate: "1984-05-07", specialty: "Surgery" });
    expect(await list()).toEqual(before);
    for (const { invitedOn, movedOn, sentOn } of before) for (const day of [invitedOn, movedOn, sentOn]) if (day !== null) expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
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
    expect(await named(ROBIN.name)).toMatchObject({ part: "sign", sentOn: "2026-12-28", decided: false });
    no(await start(robin.id, code), "already sent");
    const [{ workspaceId }] = await robin.signed();
    await invitations.noteDecision(here.site.db, await createWorkspace(here.site.db, null), ROBIN.npi);
    expect((await named(ROBIN.name)).decided).toBe(false);
    await invitations.noteDecision(here.site.db, workspaceId, ROBIN.npi);
    expect((await named(ROBIN.name)).decided).toBe(true);
  });

  it("hears about a decision from the signature itself, in the same words for a yes and a no", async () => {
    const lists = [];
    for (const outcome of ["approved", "declined"] as const) {
      const desk = await createWorkspace(here.site.db, null);
      const [file] = await loadFiles(here.site.db, desk, "fenwick");
      const yes = outcome === "approved";
      const signed = await decideFully(as("osei", desk), "fenwick", {
        outcome,
        reason: "The committee went through the whole file and talked it over.",
        grounds: yes ? null : "standards",
        reviewInMonths: yes ? 36 : null,
        votesFor: yes ? 5 : 0,
        votesAgainst: yes ? 0 : 5,
        noConflicts: true,
        fairnessReviewer: yes ? null : "lund",
        fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, DEMO_DATE))),
      });
      expect(signed, outcome).toMatchObject({ ok: true });
      const seen = (await list(desk)).map((i) => ({ ...i, id: null }));
      expect(seen.filter((i) => i.decided).map((i) => i.npi)).toEqual([file.record.subject.npi]);
      lists.push(seen);
    }
    expect(lists[0]).toEqual(lists[1]);
  });

  it("forgets what an account did when the account goes", async () => {
    const [robin, { code }] = [await someone(), await invite()];
    await start(robin.id, code);
    expect(await robin.remove()).toMatchObject({ ok: true });
    expect(await named(ROBIN.name)).toMatchObject({ part: null, movedOn: null, sentOn: null, decided: false });
    expect(await sql("select 1 from credentialing.invitation_progress where npi = $1 and workspace_id = $2", [ROBIN.npi, ws])).toEqual([]);
    const next = await someone();
    expect(await start(next.id, code)).toMatchObject({ ok: true });
  });
});
