// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApplicantView } from "@/components/applicant";
import { Evidence } from "@/components/evidence/evidence";
import { loadAudit, loadFiles, loadPeople } from "@/db/load";
import type { Applicant } from "@/domain/application";
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { openRequest } from "@/domain/evaluate/requests";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { plain } from "@/domain/names";
import { FACILITY_TYPES, MEDICAL_GROUP } from "@/domain/policy";
import type { Organization, Practitioner, Subject } from "@/domain/types";
import { fieldsFor } from "@/extraction/extract";
import { appliedHere, madeUpPaper, type Copy } from "@/seed/made-up";
import { waysToWrite } from "@/seed/papers";
import { fillInSample } from "@/server/applications";
import * as cmd from "@/server/commands";
import type { Result } from "@/server/context";
import { papersToSend, readPapers, sendAll, sendPaper, unreadPapers } from "@/server/papers";
import { compareList, updateRoster } from "@/server/rosters";
import { READ_LIMITS } from "@/server/scans";
import { createWorkspace } from "@/server/workspace";
import { ask } from "@/sources";
import { NOW, REAL, TODAY, applicant, here, openForApplicants, organization, someone, sql } from "./support/applicants";
import { asked, reader } from "./support/reader";

/** Papers for somebody who applied here: made up on the spot, read by the AI, and checked like any other. */

vi.mock("server-only", () => ({}));

openForApplicants();

const PAPERS = {
  person: ["license", "training", "board_certification", "dea", "state_drug_registration", "malpractice_cover"],
  organization: ["facility_license", "medicare_agreement", "accreditation", "facility_cover"],
} as const;

const ok = (result: Result) => expect(result).toMatchObject({ ok: true });
const no = (result: Result, why: RegExp) => expect(result).toEqual({ ok: false, error: expect.stringMatching(why) });

async function openFor(which: Applicant = "person") {
  const dana = await applicant(which);
  const { caseId, workspaceId, as } = dana;
  const plan = which === "organization" ? "ike" : "nora";
  const file = async () => (await loadFiles(here.site.db, workspaceId, caseId))[0];
  const lines = async () => evaluate(await file(), TODAY).lines;
  return {
    ...dana,
    plan,
    file,
    lines,
    line: async (id: string) => (await lines()).find((one) => one.id === id)!,
    send: (line: Pick<Line, "requirement" | "target">, copy: Copy) => sendPaper(as(caseId), caseId, line.requirement.id, line.target, copy),
    all: () => sendAll(as(caseId), caseId),
    read: (outside = reader(), who = caseId) => readPapers(as(who), caseId, { reader: outside }),
    check: (id: string | null = null) => cmd.runChecks(as(plan), caseId, id),
  };
}

describe.each(["person", "organization"] as const)("the papers of a made-up %s", (which) => {
  it("are all there to send, before anybody asked for one", async () => {
    const { file } = await openFor(which);
    const it = await file();
    const state = evaluate(it, TODAY);
    const wanted = papersToSend(it, state);
    expect(wanted.map((one) => one.line)).toEqual(state.lines.filter((line) => line.state === "ask_applicant"));
    expect([...new Set(wanted.map((one) => one.line.requirement.id))].sort()).toEqual([...PAPERS[which]].sort());
  });

  it("pass when they are right: the sources say the same", async () => {
    const { all, read, check, lines, file } = await openFor(which);
    ok(await all());
    expect(unreadPapers(await file()).length).toBeGreaterThan(3);
    ok(await read());
    expect(unreadPapers(await file())).toEqual([]);
    ok(await check());
    const open = (await lines()).filter((line) => !["review", "settle"].includes(line.state));
    expect(open.map((line) => [line.id, line.findings.map((f) => f.title)])).toEqual([]);
    // What is left is what the sample application itself tells: time without a job, and a fine.
    expect((await lines()).flatMap((line) => line.findings.map((f) => f.kind))).toEqual([which === "person" ? "gap" : "declared"]);
    no(await all(), /no more documents to send/);
  });

  it.each(PAPERS[which])("with a mistake in it, the %s is noticed, and a right copy puts it right", async (requirement) => {
    const { send, read, check, lines, line, plan, as, caseId, all } = await openFor(which);
    const wanted = (await lines()).find((one) => one.requirement.id === requirement)!;
    ok(await send(wanted, "wrong"));
    ok(await all()); // the others are in order
    ok(await read());
    await check();
    const wrong = await line(wanted.id);
    expect(["read", "settle"], wrong.id).toContain(wrong.state);
    expect(wrong.findings).toHaveLength(1);
    expect(["unreadable", "mismatch", "low_cover"]).toContain(wrong.findings[0].kind);
    no(await send(wanted, "right"), /was not requested/); // until the plan writes
    ok(await cmd.askApplicant(as(plan), caseId, [wrong.id], "Please send us a copy without a mistake."));
    ok(await send(wanted, "right"));
    ok(await read());
    await check();
    expect(await line(wanted.id)).toMatchObject({ state: "review", findings: [] });
  });
});

it("ends in the network: from the signature to the decision, on the applicant's own desk", async () => {
  const { all, read, check, lines, file, as, caseId, plan } = await openFor();
  ok(await all());
  ok(await read());
  ok(await check());
  const [gap] = (await lines()).flatMap((line) => line.findings);
  ok(await cmd.settleFinding(as(plan), caseId, { findingId: gap.id, fingerprint: gap.fingerprint, outcome: "explained", reason: "The application says what happened in that time.", identityCheck: "" }));
  for (const line of (await lines()).filter((one) => one.state === "review")) ok(await cmd.reviewLine(as(plan), caseId, line.id, line.fingerprint));
  const state = evaluate(await file(), TODAY);
  expect(state).toMatchObject({ stage: "ready", route: "medical_director" });
  const input = { outcome: "approved" as const, reason: "Everything on the file is in order.", reviewInMonths: 36, grounds: null, votesFor: 0, votesAgainst: 0, noConflicts: false, fairnessReviewer: null };
  ok(await cmd.decide(as("brandt"), caseId, { ...input, fingerprint: evidenceHash(evidenceRecord(await file(), state)) }));
  expect((await file()).decision).toMatchObject({ outcome: "approved", decidedBy: "brandt" });
});

describe("reading what arrived", () => {
  it("writes down which AI it was, and what it could not see", async () => {
    const { lines, send, read, file, line, workspaceId, caseId } = await openFor();
    const training = (await lines()).find((one) => one.id === "training")!;
    ok(await send(training, "wrong"));
    ok(await read());
    const [paper] = (await file()).documents.slice(-1);
    expect(paper).toMatchObject({ kind: "training_letter", receivedOn: TODAY, requestId: null, body: expect.stringContaining("[not readable]") });
    expect((await file()).readings.filter((r) => r.documentId === paper.id)).toMatchObject([{ field: "program", readBy: "ai", reader: expect.stringMatching(/^a-stand-in, prompt \d{4}/), grounded: true }]);
    expect((await line("training")).state).toBe("read");
    expect((await loadAudit(here.site.db, workspaceId, caseId)).slice(0, 2)).toMatchObject([
      { actor: "system", action: "read", summary: 'The AI read 1 value from "Training completion letter".' },
      { actor: caseId, action: "sent", summary: 'Sent "Training completion letter".' },
    ]);
  });

  it("answers the request that the plan has sent, and no other", async () => {
    const { lines, send, file, as, caseId } = await openFor();
    const [one, other] = (await lines()).filter((line) => line.state === "ask_applicant");
    ok(await cmd.askApplicant(as("nora"), caseId, [one.id, other.id], "Please send us these papers."));
    ok(await send(one, "right"));
    const now = await file();
    expect(now.documents.at(-1)!.requestId).toBe(now.requests.find((request) => request.requirementId === one.requirement.id)!.id);
    expect(openRequest(now, one.requirement.id, one.target)).toBeNull();
    expect((await lines()).find((line) => line.id === other.id)!.state).toBe("with_applicant");
  });

  it("never tells the plan what the mistake is", async () => {
    const { lines, send, read, file, workspaceId, caseId } = await openFor();
    for (const line of (await lines()).filter((one) => one.state === "ask_applicant")) ok(await send(line, "wrong"));
    ok(await read());
    const told = JSON.stringify([await file(), await loadAudit(here.site.db, workspaceId, caseId)]);
    for (const requirement of PAPERS.person) {
      const { mistake } = madeUpPaper((await file()).record.subject, requirement, (await file()).record.subject.locations[0].id, "wrong", TODAY)!;
      expect(told).not.toContain(mistake);
    }
  });

  const silent = { "has no key": reader({ ready: () => false }), "does not answer": reader({ read: async () => Promise.reject(new Error("too slow")) }), "answers something else": reader({ read: async () => "yes" }), "finds nothing": reader({ read: async () => ({ readings: [] }) }) };
  it.each(Object.keys(silent) as (keyof typeof silent)[])("leaves a paper to a person when the AI %s, and can be tried again", async (how) => {
    const heard = vi.spyOn(console, "error").mockImplementation(() => {});
    const { lines, send, read, line, file, as } = await openFor();
    const license = (await lines()).find((one) => one.requirement.id === "license")!;
    ok(await send(license, "right"));
    no(await read(silent[how]), /a person has to read it/);
    expect(await line(license.id)).toMatchObject({ state: "read", readings: [] });
    const now = await file();
    const page = renderToStaticMarkup(
      createElement(Evidence, { file: now, line: evaluate(now, TODAY).lines.find((one) => one.id === license.id)!, people: await loadPeople(here.site.db, as("nora").workspaceId), person: as("nora").person, open: true, events: [], next: null }),
    );
    expect(page).toContain("Read with AI");
    ok(await read(reader(), "nora"));
    expect((await line(license.id)).state).toBe("check");
    no(await read(reader(), "nora"), /no more documents to read/);
    heard.mockRestore();
  });

  it("keeps what is right when it could read only some of them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { all, read, file } = await openFor();
    ok(await all());
    const good = reader();
    expect(await read(reader({ read: async (kind, body) => (kind === "license" ? Promise.reject(new Error("no")) : good.read(kind, body)) }))).toMatchObject({ ok: true, message: expect.stringContaining("the others") });
    expect(unreadPapers(await file()).map((doc) => doc.kind)).toEqual(["license"]);
  });

  it("trusts no value that the paper does not show", async () => {
    const { lines, send, read, line } = await openFor();
    const license = (await lines()).find((one) => one.requirement.id === "license")!;
    ok(await send(license, "right"));
    const good = reader();
    ok(await read(reader({ read: async (kind, body) => ({ readings: ((await good.read(kind, body)) as { readings: { field: string; value: string; quote: string }[] }).readings.map((r) => (r.field === "license_expires" ? { ...r, value: "2031-01-01" } : r)) }) })));
    expect(await line(license.id)).toMatchObject({ state: "read", findings: [{ kind: "unreadable", title: expect.stringContaining("not confirmed") }] });
  });

  it("asks about each paper once, and counts it", async () => {
    const { all, read, workspaceId } = await openFor();
    const calls = async () => (await sql("select model from credentialing.model_call where workspace_id = $1", [workspaceId])).length;
    ok(await all());
    asked.length = 0;
    ok(await read());
    expect(asked).toHaveLength(PAPERS.person.length);
    expect(await calls()).toBe(PAPERS.person.length);
    no(await read(), /no more documents to read/);
    expect(await calls()).toBe(PAPERS.person.length);
  });

  it("writes nothing down twice when two people ask at the same moment", async () => {
    const { all, read, file } = await openFor();
    ok(await all());
    const slow = reader();
    let first = true;
    const meanwhile = reader({
      read: async (kind, body) => {
        if (first) {
          first = false;
          ok(await read(slow, "nora"));
        }
        return slow.read(kind, body);
      },
    });
    no(await read(meanwhile), /no more documents to read/);
    const { readings } = await file();
    const values = readings.filter((one) => one.readBy === "ai").map((one) => [one.documentId, one.field].join());
    expect(new Set(values).size).toBe(values.length);
  });

  it("stops at the limit of the desk, and a person goes on", async () => {
    const { all, read, workspaceId } = await openFor();
    await sql("insert into credentialing.model_call (workspace_id, opened_from, model) select $1, null, 'a-stand-in' from generate_series(1, $2::int)", [workspaceId, READ_LIMITS.perDesk]);
    ok(await all());
    asked.length = 0;
    no(await read(), /a person has to read it/);
    expect(asked).toEqual([]);
    await sql("delete from credentialing.model_call where workspace_id = $1", [workspaceId]);
  });
});

describe("whoever has nothing to do with it", () => {
  it("cannot send a paper, or have one read", async () => {
    const dana = await openFor();
    const { as, caseId } = dana;
    const other = await openFor();
    for (const who of ["nora", "brandt", "osei", "ruth"]) no(await sendPaper(as(who), caseId, "dea", null, "right"), /Your role/);
    no(await sendAll(as("nora"), caseId), /Your role/);
    no(await sendPaper(other.as(other.caseId), caseId, "dea", null, "right"), /your own file/);
    ok(await dana.all());
    asked.length = 0;
    for (const who of ["brandt", "ruth"]) no(await readPapers(as(who), caseId, { reader: reader() }), /Your role/);
    no(await readPapers(other.as(other.caseId), caseId, { reader: reader() }), /your own file/);
    expect(asked, "nobody pays for an answer that cannot be kept").toEqual([]);
  });

  it("cannot send what nobody needs", async () => {
    const { as, caseId } = await openFor();
    for (const [requirement, target] of [["exclusion", null], ["application", null], ["dea", "somewhere"], ["facility_license", null]] as const) {
      expect((await sendPaper(as(caseId), caseId, requirement, target, "right")).ok, requirement).toBe(false);
    }
  });

  it("gets nothing made up for a sample file", async () => {
    const ws = await createWorkspace(here.site.db, null);
    const marsh = (await loadPeople(here.site.db, ws)).find((one) => one.id === "marsh")!;
    const [file] = await loadFiles(here.site.db, ws, "marsh");
    expect(papersToSend(file, evaluate(file, TODAY))).toEqual([]);
    no(await sendPaper({ db: here.site.db, workspaceId: ws, person: marsh, now: NOW }, "marsh", "state_drug_registration", null, "right"), /has no sample document for that/);
  });

  it("gets nothing made up for somebody who can be real", async () => {
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW);
    await dana.save("npi", { npi: REAL });
    await dana.sign();
    const [{ workspaceId, caseId, real }] = await dana.signed();
    expect(real).toBe(true);
    const [file] = await loadFiles(here.site.db, workspaceId, caseId);
    const state = evaluate(file, TODAY);
    expect(papersToSend(file, state)).toEqual([]);
    const person = (await loadPeople(here.site.db, workspaceId)).find((one) => one.id === caseId)!;
    no(await sendPaper({ db: here.site.db, workspaceId, person, now: NOW }, caseId, "dea", null, "right"), /has no sample document for that/);
    const page = renderToStaticMarkup(createElement(ApplicantView, { file, state, owned: true }));
    expect(page).toContain("This application stops here,");
    expect(page).not.toMatch(/Send a good copy|documents? to send/);
  });

  it("gets nothing made up about the people of a hospital that can be real", async () => {
    here.registry = () => organization();
    const dana = await someone();
    await fillInSample(here.site.db, dana.id, NOW, "organization");
    await dana.save("number", { orgNpi: REAL });
    await dana.sign();
    const [{ workspaceId, caseId, real }] = await dana.signed();
    expect(real).toBe(true);
    const ike = { db: here.site.db, workspaceId, person: (await loadPeople(here.site.db, workspaceId)).find((one) => one.id === "ike")!, now: NOW };
    const list = "NPI,Name,Title,Location,Role\n1990000805,Carla Dunmore,RN,Wren Hollow main hospital,supervised";
    const compared = await compareList(ike, caseId, list, true);
    if (!compared.ok) throw new Error(compared.problems.join(" "));
    // Her name is on the made-up list. Nobody may learn that about somebody at a real place.
    expect(await updateRoster(ike, caseId, { text: list, whole: true, mark: compared.mark, looked: true })).toEqual({ ok: true, message: expect.stringContaining("No one on the list was checked") });
    const [file] = await loadFiles(here.site.db, workspaceId, caseId);
    expect(file.checks.filter((check) => check.requirementId === "staff_exclusion")).toEqual([]);
    expect(await sql("select npi from credentialing.staff_answer where workspace_id = $1 and npi = '1990000805'", [workspaceId])).toEqual([]);
  });
});

describe("the applicant's page", () => {
  const view = async (dana: Awaited<ReturnType<typeof openFor>>) => {
    const file = await dana.file();
    return renderToStaticMarkup(createElement(ApplicantView, { file, state: evaluate(file, TODAY), owned: true }));
  };

  it("lists every paper with both copies, and says what the mistake is", async () => {
    const dana = await openFor();
    const page = await view(dana);
    expect(page).toContain("6 documents to send");
    expect(page).toContain("Send good copies of all 6");
    expect(page.match(/>Send a good copy</g)).toHaveLength(6);
    expect(page.match(/>Send one with an error</g)).toHaveLength(6);
    expect(page).toContain("One digit of the number is wrong.");
    expect(page).toContain("We need something from you");
    ok(await dana.all());
    const after = await view(dana);
    expect(after).not.toMatch(/documents? to send|Send a good copy/);
    expect(after).toContain("No action needed right now");
    expect(after.match(/Filled in and signed on this site\./g)).toHaveLength(1);
    expect(after.match(/Sample document created for this demo\./g)).toHaveLength(6);
  });

  it("shows what the plan wrote, once, and a letter where one can help", async () => {
    const dana = await openFor();
    ok(await cmd.askApplicant(dana.as("nora"), dana.caseId, ["dea"], "We still need your DEA certificate."));
    const page = await view(dana);
    expect(page.match(/We still need your DEA certificate\./g)).toHaveLength(1);
    expect(page).not.toContain("Your letter");
    const cover = (await dana.lines()).find((one) => one.requirement.id === "malpractice_cover")!;
    ok(await dana.send(cover, "wrong"));
    ok(await dana.read());
    ok(await cmd.askApplicant(dana.as("nora"), dana.caseId, [cover.id], "Your insurance is lower than we ask for."));
    const low = await view(dana);
    expect(low).toContain("Your letter");
    expect(low).toContain("The insurance is lower than the plan asks for.");
  });
});

describe("making a paper up", () => {
  const place = { id: "application-x-place", name: "Osage Hills Clinic", city: "Pawhuska", state: "OK", tribalProgram: false, employed: false };
  const person = (change: Partial<Practitioner> = {}): Practitioner => ({ kind: "practitioner", id: "application-x", name: "Dana Whitcomb", formerNames: [], birthDate: "1984-05-11", npi: "1990000300", profession: "MD", specialty: "Family medicine", locations: [place], ...change });
  const facility = (facilityType: string): Organization => ({ kind: "organization", id: "application-y", name: "Osage Hills", npi: "1990000300", facilityType, locations: [place, { ...place, id: "application-x-place-2" }], owners: [], staff: [] });
  const subjects: [string, Subject][] = [
    ...(["MD", "DO", "NP"] as const).map((profession): [string, Subject] => [profession, person({ profession })]),
    ["a tribal employee", person({ locations: [{ ...place, tribalProgram: true, employed: true }] })],
    ["the last digit is a nine", person({ npi: "1990000309" })],
    ...Object.keys(FACILITY_TYPES).filter((type) => type !== MEDICAL_GROUP).map((type): [string, Subject] => [type, facility(type)]),
  ];
  it.each(subjects)("gives two copies that differ in one thing: %s", (_, subject) => {
    for (const requirement of PAPERS[subject.kind === "practitioner" ? "person" : "organization"]) {
      const [right, wrong] = (["right", "wrong"] as const).map((copy) => madeUpPaper(subject, requirement, place.id, copy, TODAY)!);
      expect(right.mistake).toBeNull();
      expect(wrong.mistake, requirement).toBeTruthy();
      expect(wrong.paper.kind).toBe(right.paper.kind);
      const differs = fieldsFor(right.paper.kind).filter((field) => right.paper.truth[field] !== wrong.paper.truth[field]);
      expect(differs, requirement).toEqual(requirement.endsWith("cover") && right.paper.kind === "insurance" ? ["per_claim", "aggregate"] : [expect.any(String)]);
      for (const { paper } of [right, wrong]) for (const value of Object.values(paper.truth) as string[]) {
        const ways = /^\d{4}-/.test(value) ? waysToWrite(value) : [value, ...(paper.kind === "license" ? [`(${value})`] : [])];
        expect(ways.some((way) => paper.body.toLowerCase().includes(way.toLowerCase())), `${requirement}: ${value}`).toBe(true);
      }
    }
  });

  it.each(["2026-12-28", "2027-05-31", "2027-06-30", "2027-07-02", "2027-11-15", "2028-02-29", "2030-12-28"])("gives a copy on %s that is good for two more months, whenever the source is asked", (sent) => {
    for (const [, subject] of subjects) for (const requirement of PAPERS[subject.kind === "practitioner" ? "person" : "organization"]) {
      const { truth, body } = madeUpPaper(subject, requirement, place.id, "right", sent)!.paper;
      const until = Object.entries(truth).filter(([field]) => /_expires$/.test(field)).map(([, value]) => value as string);
      for (const end of until) expect(end >= addDays(sent, 60), `${requirement} ends ${end}`).toBe(true);
      // From the source later has the same number, and never an end before the one on the paper.
      const later = ask({ source: "dea", requirementId: requirement, subject, target: place.id, attempt: 0, on: addDays(sent, 45) });
      const answer = later.outcome === "answered" ? later.answer : null;
      if (requirement.endsWith("cover")) expect(body, "the policy has begun").not.toMatch(new RegExp(`Policy period:\\s+\\d\\d/\\d\\d/${Number(sent.slice(0, 4)) + 1}`));
      else {
        const number = truth.license_number ?? truth.dea_number ?? truth.registration_number ?? truth.ccn;
        expect(answer?.number, requirement).toBe(number);
        for (const end of until) expect(answer!.expires! >= end, `${requirement}: the source says ${answer!.expires}`).toBe(true);
      }
    }
  });

  it("has a letter from another employer in the copy with a mistake, whatever the clinic is called", () => {
    for (const name of ["Osage Hills Clinic", "Redbird Creek Health Center", "REDBIRD CREEK Health Center.", "Clear Fork Tribal Clinic"]) {
      const at = person({ locations: [{ ...place, name, tribalProgram: true, employed: true }] });
      const [right, wrong] = (["right", "wrong"] as const).map((copy) => madeUpPaper(at, "malpractice_cover", place.id, copy, TODAY)!.paper);
      expect(right.truth.covered_employer).toBe(name);
      expect(plain(wrong.truth.covered_employer as string), name).not.toBe(plain(name));
      expect(right.body, "signed on a day that has been").toContain("December 1, 2026");
    }
  });

  it("gives each place of a facility a license of its own", () => {
    const [one, two] = ["application-x-place", "application-x-place-2"].map((target) => madeUpPaper(facility("Hospital"), "facility_license", target, "right", TODAY)!.paper.truth.license_number);
    expect(one).not.toBe(two);
    expect(madeUpPaper(facility("Hospital"), "facility_license", "elsewhere", "right", TODAY)).toBeNull();
  });

  it("has a letter instead of a policy for an employee of a tribal program, and only there", () => {
    const kind = (change: object) => madeUpPaper(person({ locations: [{ ...place, ...change }] }), "malpractice_cover", place.id, "right", TODAY)!.paper.kind;
    expect(kind({ tribalProgram: true, employed: true })).toBe("federal_tort_letter");
    expect(kind({ tribalProgram: true })).toBe("insurance");
    expect(kind({ employed: true })).toBe("insurance");
  });

  it("is only for a file that arrived here, about nobody who can be real", () => {
    expect(appliedHere(person())).toBe(true);
    expect(madeUpPaper(person({ id: "marsh" }), "dea", null, "right", TODAY)).toBeNull();
    expect(madeUpPaper(person({ npi: REAL }), "dea", null, "right", TODAY)).toBeNull();
    expect(madeUpPaper(person(), "exclusion", null, "right", TODAY)).toBeNull();
  });

  it("does not change what a source says about somebody else", () => {
    const question = { source: "dea" as const, requirementId: "dea", target: null, attempt: 0, on: TODAY };
    expect(ask({ ...question, subject: person() })).toMatchObject({ answer: { number: "XX0000300", expires: "2028-06-30" } });
    expect(ask({ ...question, subject: person({ id: "somebody" }) })).toEqual({ outcome: "answered", answer: { found: true, name: "Dana Whitcomb", status: "Active", number: undefined, expires: undefined } });
  });
});
