// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AllAnswers, FormSoFar } from "@/components/answers";
import { PapersToSend } from "@/components/papers";
import { isDone, problemsIn, sampleOrganization } from "@/domain/application";
import { routeWords } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { LETTER_FOR_POLICY, OPERATED_BY } from "@/domain/policy";
import { lapseOf } from "@/domain/stops";
import type { CaseDocument, CaseFile, Operator, Organization, Reading, SourceAnswer, SourceCheck } from "@/domain/types";
import { checkReadings } from "@/extraction/extract";
import { madeUpPaper, type Copy } from "@/seed/made-up";
import * as cmd from "@/server/commands";
import { papersToSend, readPapers, sendPaper } from "@/server/papers";
import type { Question, Reply } from "@/sources";
import { TODAY, openForApplicants, sql } from "./support/applicants";
import { reader } from "./support/reader";
import { FIRST, applied, approved, ok } from "./support/story";
import { said } from "./support/world";

/**
 * A facility operated by the Indian Health Service, a tribe or an urban Indian organization. A letter can take the place of
 * its state license (25 U.S.C. 1647a), and for the first two also of its liability policy (25 U.S.C. 5321(d)).
 */

const says = vi.hoisted(() => ({ next: null as unknown, listed: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  const listed: Reply = { outcome: "answered", answer: { found: true, matches: [{ name: "Wren Hollow Community Hospital", text: "Listed in Oklahoma." }] } };
  return { ...real, ask: (q: Question) => (q.source === "ok_health_department" && says.next ? (says.next as Reply) : q.requirementId === "facility_exclusion" && says.listed ? listed : real.ask(q)) };
});
/** What the state health department says from now on, or null for what it says by itself. */
const state = (answer: SourceAnswer | "down" | null) => void (says.next = answer === "down" ? { outcome: "down" } : answer && { outcome: "answered", answer });
openForApplicants();
beforeEach(() => {
  state(null);
  says.listed = false;
});

const NAME = "Wren Hollow Community Hospital";
const PLACE = "Wren Hollow main hospital";
const license = (status: string, expires?: string): SourceAnswer => ({ found: true, name: NAME, number: "FA-DEMO-1", status, expires });
const GONE: SourceAnswer = { found: false };

describe("the rules, without a database", () => {
  const subject = (operatedBy?: Operator): Organization => ({
    kind: "organization", id: "application-t", name: NAME, npi: "1990000359", facilityType: "Hospital", ...(operatedBy && { operatedBy }),
    locations: [{ id: "main", name: PLACE, city: "Shawnee", state: "OK", tribalProgram: false, employed: false }], owners: [], staff: [],
  });
  /** `letters` is whose letters are on the file. Somebody can send one that the law does not give them. */
  async function fileOf(who: Organization, letters: Operator, { copy = "right" as Copy, checks = [] as SourceCheck[] } = {}): Promise<CaseFile> {
    const documents: CaseDocument[] = [];
    const readings: Reading[] = [];
    for (const [requirement, target] of [["facility_license", "main"], ["facility_cover", null]] as const) {
      const { paper } = madeUpPaper(subject(letters), requirement, target, copy, TODAY)!;
      documents.push({ id: requirement, kind: paper.kind, title: paper.title, target, body: paper.body, receivedOn: TODAY, requestId: null });
      const read = checkReadings(paper.kind, paper.body, await reader().read(paper.kind, paper.body));
      readings.push(...read.map((r, i): Reading => ({ ...r, id: `${requirement}-${i}`, documentId: requirement, readBy: "ai", reader: "a-stand-in" })));
    }
    return { record: { id: "f", reason: "initial", receivedOn: TODAY, assignedTo: "ike", subject: who }, documents, readings, checks, reviews: [], resolutions: [], requests: [], escalations: [], proposedDeclines: [], decision: null };
  }
  const lineOf = (file: CaseFile, id: string): Line => evaluate(file, TODAY).lines.find((one) => one.requirement.id === id)!;
  const kinds = (line: Line) => line.findings.map((f) => f.kind);
  const asked = (answer: SourceAnswer, on = TODAY) => said("facility_license", answer, { source: "ok_health_department", target: "main", on });

  it.each(["ihs", "tribe", "urban"] as const)("takes a letter in place of the license when it is operated by: %s", async (operatedBy) => {
    const line = lineOf(await fileOf(subject(operatedBy), operatedBy, { checks: [asked(GONE)] }), "facility_license");
    expect(line).toMatchObject({ byLetter: true, state: "settle", findings: [{ kind: "facility_exemption", settledBy: ["accepted_alternative", "for_committee"] }] });
    expect(line.findings[0].detail).toContain(`${PLACE} meets all applicable Oklahoma standards`);
    expect(line.findings[0].detail).toContain(OPERATED_BY[operatedBy]);
  });

  it("asks everybody else for the license, and says why", async () => {
    const file = await fileOf(subject(), "tribe", { checks: [asked(GONE)] });
    expect(lineOf(file, "facility_license")).toMatchObject({ byLetter: false, state: "ask_applicant", findings: [{ kind: "missing", settledBy: [], detail: expect.stringContaining("Nothing on file says that this facility is operated by the Indian Health Service, a tribe") }] });
    expect(lineOf(file, "facility_cover")).toMatchObject({ state: "ask_applicant", findings: [{ kind: "missing", detail: expect.stringMatching(/Nothing on file says that .+ is operated by the Indian Health Service, a tribe/) }] });
  });

  it.each(["ihs", "tribe"] as const)("takes the federal tort letter in place of the policy when it is operated by: %s", async (operatedBy) => {
    expect(lineOf(await fileOf(subject(operatedBy), operatedBy), "facility_cover")).toMatchObject({ state: "settle", findings: [{ kind: "tort_cover", settledBy: ["accepted_alternative", "for_committee"] }] });
  });

  it("asks an urban Indian organization for its policy, because the law about tribes does not name it", async () => {
    const line = lineOf(await fileOf(subject("urban"), "tribe"), "facility_cover");
    expect(line).toMatchObject({ state: "ask_applicant", findings: [{ kind: "missing", detail: expect.stringContaining("does not name urban Indian organizations") }] });
  });

  it("sees that a letter is about somebody else", async () => {
    const file = await fileOf(subject("tribe"), "tribe", { copy: "wrong", checks: [asked(GONE)] });
    expect(kinds(lineOf(file, "facility_license"))).toEqual(["mismatch", "facility_exemption"]);
    expect(kinds(lineOf(file, "facility_cover"))).toEqual(["mismatch", "tort_cover"]);
  });

  it("does not believe a letter that says the opposite", async () => {
    const file = await fileOf(subject("tribe"), "tribe", { checks: [asked(GONE)] });
    const reading = file.readings.find((r) => r.field === "meets_standards")!;
    const [read] = checkReadings("license_letter", "This facility does not meet all applicable standards.", { readings: [{ field: "meets_standards", value: "meet all applicable standards", quote: "This facility does not meet all applicable standards." }] });
    Object.assign(reading, read);
    expect(lineOf(file, "facility_license")).toMatchObject({ state: "read", findings: [{ kind: "unreadable" }] });
  });

  it.each(["does not meet all applicable standards.", "doesn’t meet all applicable standards.", "meets all applicable standards except those for fire safety.", "meets most applicable standards.", "meets nearly all applicable standards.", "meets all applicable standards, with the exception of fire safety.", "meets all applicable standards other than those for fire safety.", "meets all applicable standards apart from fire safety.", "will meet all applicable standards once the work is finished."])("asks for a new letter when it says that the facility %s", async (words) => {
    const file = await fileOf(subject("tribe"), "tribe", { checks: [asked(GONE)] });
    const reading = file.readings.find((r) => r.field === "meets_standards")!;
    Object.assign(reading, { value: `This facility ${words}`, quote: `This facility ${words}`, grounded: true });
    expect(lineOf(file, "facility_license")).toMatchObject({ state: "ask_applicant", findings: [{ kind: "missing", settledBy: [], detail: expect.stringContaining(words) }] });
  });

  it.each([`${NAME} meets every applicable standard for a license.`, `${PLACE} meets or exceeds all applicable standards.`, "The Wren Hollow Not-for-Profit Hospital meets all applicable standards."])("takes a clear sentence: %s", async (words) => {
    const file = await fileOf(subject("tribe"), "tribe", { checks: [asked(GONE)] });
    Object.assign(file.readings.find((r) => r.field === "meets_standards")!, { value: words, quote: words, grounded: true });
    Object.assign(file.readings.find((r) => r.field === "facility_name")!, words.includes("Profit") && { value: "The Wren Hollow Not-for-Profit Hospital" });
    expect(kinds(lineOf(file, "facility_license"))).toContain("facility_exemption");
  });

  it("still reports a missing record for a facility that stands on a license", async () => {
    const file = await fileOf(subject("tribe"), "tribe", { checks: [asked(GONE)] });
    file.documents[0] = { ...file.documents[0], kind: "facility_license" };
    file.readings = file.readings.filter((r) => r.documentId !== "facility_license").concat(
      [["license_number", "FA-DEMO-1", "License number: FA-DEMO-1"], ["license_expires", "2027-12-31", "This license ends on December 31, 2027"]].map(([field, value, quote]): Reading => ({ id: field, documentId: "facility_license", field, value, quote, readBy: "ai", reader: "x", grounded: true })),
    );
    expect(lineOf(file, "facility_license")).toMatchObject({ byLetter: false, state: "check", findings: [{ kind: "not_found" }] });
  });

  it.each<[string, SourceAnswer[], string[]]>([
    ["suspended", [license("Suspended")], ["facility_exemption", "not_in_effect"]],
    ["revoked", [license("Revoked")], ["facility_exemption", "not_in_effect"]],
    ["a status nobody knows", [license("Surrendered")], ["facility_exemption", "not_in_effect"]],
    ["revoked, and later without a record", [license("Revoked"), GONE], ["facility_exemption", "not_in_effect"]],
    ["revoked, and later inactive", [license("Revoked"), license("Inactive")], ["facility_exemption", "not_in_effect", "board_action"]],
    ["suspended, and later expired", [license("Suspended"), license("Expired", "2026-01-31")], ["facility_exemption", "not_in_effect", "board_action"]],
    ["revoked, lapsed, and later without a record", [license("Revoked"), license("Lapsed"), GONE], ["facility_exemption", "not_in_effect", "board_action"]],
    ["revoked, without a record, and later inactive", [license("Revoked"), GONE, license("Inactive")], ["facility_exemption", "not_in_effect", "board_action"]],
    ["revoked, active again, and later expired", [license("Revoked"), license("Active"), license("Expired")], ["facility_exemption", "board_action", "board_action"]],
    ["on probation, and later expired", [license("On probation"), license("Expired")], ["facility_exemption", "board_action", "board_action"]],
    ["suspended, active again, and later without a record", [license("Suspended"), license("Active"), GONE], ["facility_exemption", "board_action"]],
    ["expired", [license("Expired")], ["facility_exemption", "board_action"]],
    ["active, with an end date in the past", [license("Active", "2026-01-31")], ["facility_exemption", "board_action"]],
    ["expired, with that end date too", [license("Expired", "2026-01-31")], ["facility_exemption", "board_action"]],
    ["active", [license("Active", "2027-12-31")], ["facility_exemption"]],
  ])("weighs what the state has on a license next to the letter: %s", async (_, answers, expected) => {
    const checks = answers.map((answer, i) => asked(answer, `2026-12-${20 + i}`));
    const file = await fileOf(subject("tribe"), "tribe", { checks });
    const line = lineOf(file, "facility_license");
    expect(kinds(line)).toEqual(expected);
    for (const f of line.findings) file.resolutions.push({ id: f.id, findingId: f.id, fingerprint: f.fingerprint, sameAs: f.sameAs, outcome: f.settledBy.at(-1)!, reason: "Looked at with the source.", identityCheck: null, resolvedBy: "ike", resolvedOn: TODAY });
    const isBarred = expected.includes("not_in_effect");
    expect(lineOf(file, "facility_license").state).toBe(isBarred ? "barred" : "done");
    // The claims system goes by the same thing: a license that was taken away holds the bills, and one that ran out does not.
    if (isBarred) expect(lapseOf(line, TODAY)?.back).toBeNull();
    expect(lapseOf(line, TODAY)?.since ?? null).toEqual(isBarred || ["Suspended", "Revoked"].includes(answers[0].status!) ? expect.any(String) : null);
  });

  /** "R" is the state itself, "iR" is Ike by hand and "nR" is Nora by hand. "G" is no record, and "D" is no response. */
  const STATUS: Record<string, string> = { A: "Active", R: "Revoked", I: "Inactive" };
  const answers = (steps: string[]) => steps.map((step, i) => {
    const what = step.slice(-1);
    return said("facility_license", what === "D" ? null : what === "G" ? GONE : license(STATUS[what]), { source: "ok_health_department", target: "main", on: `2026-12-${10 + i}`, ...(step.length > 1 && { by: step[0] === "i" ? "ike" : "nora" }) });
  });
  /** The state said so itself, or two people wrote down the same after its last answer. Only "Active" ends it. */
  function isTakenAway(steps: string[]) {
    let away = false;
    let byHand: Record<string, string> = {};
    for (const step of steps) {
      const what = step.slice(-1);
      if (step === "D") continue;
      byHand = step.length === 1 ? {} : { ...byHand, [step[0]]: what };
      if (step.length === 1 || byHand.i === byHand.n) away = what === "R" || (away && what !== "A");
    }
    return away;
  }

  it("counts a license as taken away only if the state or two people said so, in every order of up to three answers", async () => {
    const steps = ["A", "R", "I", "G", "D", "iA", "iR", "iI", "iG", "nA", "nR", "nI", "nG"];
    const orders = [1, 2, 3].flatMap((n) => Array.from({ length: n }).reduce<string[][]>((all) => all.flatMap((one) => steps.map((step) => [...one, step])), [[]]));
    const file = await fileOf(subject("tribe"), "tribe");
    const seen = { away: 0, not: 0 };
    for (const order of orders) {
      const line = lineOf({ ...file, checks: answers(order) }, "facility_license");
      const away = isTakenAway(order);
      seen[away ? "away" : "not"] += 1;
      // While one person has written down something else, nobody can approve it either, because a second one has to look.
      const isOpen = line.findings.some((f) => f.settledBy.length === 0 && f.kind !== "not_in_effect");
      expect([order.join(" "), kinds(line).includes("not_in_effect") || (away && isOpen), lapseOf(line, TODAY)?.back === null]).toEqual([order.join(" "), away, away]);
    }
    expect(seen).toEqual({ away: expect.any(Number), not: expect.any(Number) });
    expect(seen.away).toBeGreaterThan(200);
  });

  it("does not hold the bills because one person wrote down the wrong status and corrected it", async () => {
    const file = await fileOf(subject("tribe"), "tribe");
    for (const order of ["iR nG iG", "iR nG iG G", "iR nI iI", "iR nI iI G"]) {
      const line = lineOf({ ...file, checks: answers(order.split(" ")) }, "facility_license");
      expect([order, kinds(line).includes("not_in_effect"), lapseOf(line, TODAY)]).toEqual([order, false, null]);
    }
  });

  it("holds the bills of a facility whose license ran out when it stands on that license", async () => {
    const line = lineOf(await fileOf(subject("tribe"), "tribe", { checks: [asked(license("Expired", "2026-01-31"))] }), "facility_license");
    expect([lapseOf(line, TODAY), lapseOf({ ...line, byLetter: false }, TODAY)?.says]).toEqual([null, "State facility license: expired"]);
  });
});

const run = (operatedBy: string) => ({ answers: { organization: { orgName: NAME, orgType: "Hospital", operatedBy } } });
type At = Awaited<ReturnType<typeof applied>>;
const licenses = async (at: At, id: string, day: string) => (await at.state(id, day)).lines.filter((line) => line.requirement.id === "facility_license");
const letters = async (at: At, id: string) => (await at.load(id)).documents.filter((doc) => ["license_letter", "federal_tort_letter"].includes(doc.kind)).map((doc) => doc.kind).sort();

describe("the question on the application", () => {
  const a = sampleOrganization();
  it("has to be answered, with one of the choices", () => {
    for (const operatedBy of ["", "somebody", "toString"]) expect(problemsIn("organization", { ...a, operatedBy }, TODAY)).toEqual([{ field: "operatedBy", text: "Choose who operates the organization." }]);
    for (const operatedBy of Object.keys(OPERATED_BY)) expect(isDone("organization", { ...a, operatedBy }, TODAY)).toBe(true);
  });

  it("shows on the list of answers, and in the form beside the questions", () => {
    const answers = { ...a, operatedBy: "tribe" };
    expect(renderToStaticMarkup(createElement(AllAnswers, { answers, today: TODAY }))).toMatch(/Operated by<\/dt><dd[^>]*>A tribe or tribal organization/);
    expect(renderToStaticMarkup(createElement(FormSoFar, { answers, now: "sites", today: TODAY }))).toContain("Operated by: A tribe or tribal organization");
  });

  it("is on the signed form and in the profile, and only the three with a rule of their own are kept there", async () => {
    for (const [answer, kept, says] of [["tribe", "tribe", "Operated by: A tribe or tribal organization"], ["other", undefined, "Operated by: Someone other than the Indian Health Service"]] as const) {
      const at = await applied("organization", run(answer));
      const file = await at.load(at.id);
      expect(file.documents[0].body).toContain(says);
      expect((file.record.subject as Organization).operatedBy).toBe(kept);
    }
  });

  it("is refused by the database for a person, and for an answer it does not know", async () => {
    const [org, person] = [await applied("organization", run("tribe")), await applied("person")];
    const set = (at: At, value: string) => sql("update credentialing.provider p set operated_by = $3 from credentialing.credential_case c where c.workspace_id = $1 and c.id = $2 and p.workspace_id = $1 and p.id = c.provider_id returning p.id", [at.ws, at.id, value]);
    await expect(set(person, "tribe")).rejects.toThrow(/check constraint/);
    await expect(set(org, "other")).rejects.toThrow(/check constraint/);
    expect(await set(org, "urban")).toHaveLength(1);
  });
});

describe("a visitor who tries it", () => {
  it("sends good copies, and has the letters and their issues where the license and the policy would be", async () => {
    const at = await applied("organization", run("tribe"));
    const file = await at.load(at.id);
    const wanted = papersToSend(file, await at.state(at.id, FIRST));
    expect(renderToStaticMarkup(createElement(PapersToSend, { file, wanted }))).toMatch(/letter instead of the license[\s\S]*letter instead of the policy/);
    await at.papers(at.id, FIRST);
    expect(await letters(at, at.id)).toEqual(["federal_tort_letter", "license_letter", "license_letter"]);
    await at.check(at.id, FIRST);
    const asked = (await at.load(at.id)).checks.filter((check) => check.requirementId === "facility_license");
    expect(asked.map((check) => check.answer)).toEqual([{ found: false }, { found: false }]);
    const now = await at.state(at.id, FIRST);
    expect(now.findings.map((f) => f.kind).sort()).toEqual(["declared", "facility_exemption", "facility_exemption", "tort_cover"]);
    expect(now.routeReasons).toEqual(expect.arrayContaining(["Letter instead of a state license.", "Federal tort coverage instead of a policy."]));
    // Two buildings have two letters. The reason is on the page once.
    expect(routeWords(now).split("Letter instead of a state license.")).toHaveLength(2);
    await at.work(at.id, FIRST);
    await at.approve(at.id, FIRST);
    expect((await at.claims(at.id))[0]).toBe("in_network");
  });

  it("gets a license and a policy for the sample hospital, as before", async () => {
    const at = await applied("organization");
    const file = await at.load(at.id);
    const wanted = papersToSend(file, await at.state(at.id, FIRST));
    expect(wanted.map((one) => one.letter)).toEqual(wanted.map(() => null));
    await at.papers(at.id, FIRST);
    expect(await letters(at, at.id)).toEqual([]);
  });

  it("has a letter for the license and a policy when it is an urban Indian organization", async () => {
    const at = await applied("organization", run("urban"));
    await at.papers(at.id, FIRST);
    expect(await letters(at, at.id)).toEqual(["license_letter", "license_letter"]);
    expect((await at.load(at.id)).documents.map((doc) => doc.kind)).toContain("insurance");
    expect(LETTER_FOR_POLICY.has("urban")).toBe(false);
  });

  it("cannot be approved while the facility is on the exclusion list, with or without the letters", async () => {
    const at = await applied("organization", run("tribe"));
    says.listed = true;
    await at.papers(at.id, FIRST);
    await at.check(at.id, FIRST);
    await at.settle(at.id, FIRST, "possible_match", "same_person");
    expect((await at.state(at.id, FIRST)).barred).toHaveLength(1);
    expect(await at.decide(at.id, { outcome: "approved" }, FIRST)).toMatchObject({ ok: false });
  });
});

describe("a check by hand", () => {
  const input = { name: "", number: "", status: "No record", expires: "", reference: "Phoned the licensing desk at 10:40" };

  it("can say that the state has no record, once two people have said so", async () => {
    const at = await applied("organization", run("tribe"));
    state("down");
    await at.papers(at.id, FIRST);
    await at.check(at.id, FIRST);
    const line = async () => (await licenses(at, at.id, FIRST))[0];
    expect((await line()).state).toBe("check");
    ok(await cmd.checkByHand(await at.as("ike", FIRST), at.id, (await line()).id, input));
    expect((await line()).state).toBe("confirm");
    ok(await cmd.checkByHand(await at.as("nora", FIRST), at.id, (await line()).id, input));
    expect(await line()).toMatchObject({ state: "settle", findings: [{ kind: "facility_exemption" }] });
  });

  it("cannot say that there is no record and describe one", async () => {
    const at = await applied("organization", run("tribe"));
    state("down");
    await at.papers(at.id, FIRST);
    await at.check(at.id, FIRST);
    const [line] = await licenses(at, at.id, FIRST);
    for (const typed of [{ name: PLACE }, { number: "FA-DEMO-3591" }, { expires: "2027-06-30" }])
      expect(await cmd.checkByHand(await at.as("ike", FIRST), at.id, line.id, { ...input, ...typed })).toMatchObject({ ok: false, error: expect.stringContaining("You entered details of a record") });
  });

  it("cannot say that about a facility that needs a license", async () => {
    const at = await applied("organization");
    state("down");
    await at.papers(at.id, FIRST);
    await at.check(at.id, FIRST);
    const [line] = await licenses(at, at.id, FIRST);
    expect(await cmd.checkByHand(await at.as("ike", FIRST), at.id, line.id, input)).toMatchObject({ ok: false, error: expect.stringContaining("This item cannot be completed without a record") });
  });
});

describe("after the approval", () => {
  const FEBRUARY = "2027-02-05";

  it("the monthly check does not mind that the state has no record", async () => {
    const at = await approved("organization", run("tribe"));
    await at.monthly(FEBRUARY);
    expect((await at.files()).filter((file) => file.record.reason === "monitoring" && file.record.subject.name === NAME)).toEqual([]);
    expect((await at.claims(at.id))[0]).toBe("in_network");
  });

  it("the monthly check finds a suspended license, and only that needs a decision", async () => {
    const at = await approved("organization", run("tribe"));
    state(license("Suspended"));
    await at.monthly(FEBRUARY);
    const opened = (await at.files()).find((file) => file.record.reason === "monitoring" && file.record.subject.name === NAME)!;
    const now = await at.state(opened.record.id, FEBRUARY);
    expect(now.findings.map((f) => f.kind)).toEqual(["not_in_effect", "not_in_effect"]);
    expect((await at.claims(at.id))[0]).toBe("on_hold");
    // The record is gone a month later. That does not give the license back, and it is no error either.
    state(GONE);
    await at.monthly("2027-03-08");
    expect((await at.state(opened.record.id, "2027-03-08")).findings.map((f) => f.kind)).toEqual(["not_in_effect", "not_in_effect"]);
    await at.work(opened.record.id, "2027-03-08");
    expect((await at.state(opened.record.id, "2027-03-08")).barred).toHaveLength(2);
    expect(await at.decide(opened.record.id, { outcome: "approved" }, "2027-03-08")).toMatchObject({ ok: false });
  });

  it("the monthly check still reports it when the state loses the license of a facility that has one", async () => {
    const at = await approved("organization");
    state(GONE);
    await at.monthly(FEBRUARY);
    const opened = (await at.files()).find((file) => file.record.reason === "monitoring" && file.record.subject.name === NAME)!;
    expect((await at.state(opened.record.id, FEBRUARY)).findings.map((f) => f.kind)).toEqual(["not_found", "not_found"]);
  });

  it("recredentialing keeps the answer and the letters, and somebody weighs them again", async () => {
    const at = await approved("organization", run("tribe"));
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, {}, "2027-07-06"));
    expect((await at.load(review)).documents.at(-1)!.body).toContain("Operated by: A tribe or tribal organization");
    expect(await letters(at, review)).toEqual(["federal_tort_letter", "license_letter", "license_letter"]);
    await at.check(review, "2027-07-06");
    expect((await at.state(review, "2027-07-06")).findings.filter((f) => !f.resolution).map((f) => f.kind).sort()).toEqual(["facility_exemption", "facility_exemption", "taken_back", "tort_cover"]);
    await at.work(review, "2027-07-06");
    await at.approve(review, "2027-07-06");
  });

  it("applying again keeps them too, also the answer behind the signature", async () => {
    const at = await applied("organization", run("tribe"));
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST);
    const next = await at.again(at.id, {}, "2027-01-05");
    const file = await at.load(next);
    expect((file.record.subject as Organization).operatedBy).toBe("tribe");
    expect(file.documents.map((doc) => doc.body).join("\n")).toContain("Operated by: A tribe or tribal organization");
    await at.check(next, "2027-01-05");
    expect((await licenses(at, next, "2027-01-05")).map((line) => line.findings.map((f) => [f.kind, f.resolution]))).toEqual([[["facility_exemption", null]], [["facility_exemption", null]]]);
  });
});

it("a letter with a mistake is found, and a new one puts it right", async () => {
  const at = await applied("organization", run("ihs"));
  const cover = async () => (await at.state(at.id, FIRST)).lines.find((line) => line.requirement.id === "facility_cover")!;
  ok(await sendPaper(await at.as(at.id, FIRST), at.id, "facility_cover", null, "wrong"));
  ok(await readPapers(await at.as(at.id, FIRST), at.id, { reader: reader() }));
  expect((await cover()).findings.map((f) => f.title)).toEqual(["The letter is about another organization", "Federal tort coverage instead of a policy"]);
  ok(await cmd.askApplicant(await at.as("ike", FIRST), at.id, [(await cover()).id], "Please send a letter about your own hospital."));
  ok(await sendPaper(await at.as(at.id, FIRST), at.id, "facility_cover", null, "right"));
  ok(await readPapers(await at.as(at.id, FIRST), at.id, { reader: reader() }));
  expect((await cover()).findings.map((f) => f.kind)).toEqual(["tort_cover"]);
});
