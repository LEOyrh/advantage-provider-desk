// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicantView } from "@/components/applicant";
import { Evidence } from "@/components/evidence/evidence";
import { routeWords } from "@/domain/describe";
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { remindersOn } from "@/domain/notices";
import { canRequest, resolutionSteps } from "@/domain/remedy";
import type { Known } from "@/domain/review";
import type { SourceAnswer } from "@/domain/types";
import { applyAgain, confirmPassword } from "@/server/again";
import * as cmd from "@/server/commands";
import { papersToSend, readPapers, sendPaper } from "@/server/papers";
import { loadNews, remind } from "@/server/notices";
import { loadPeople } from "@/db/load";
import type { Line } from "@/domain/evaluate/line";
import { awaited } from "@/domain/evaluate/requests";
import { signReview } from "@/server/sign-review";
import type { Question, Reply } from "@/sources";
import { PASSWORD } from "./support/accounts";
import { openForApplicants, sql } from "./support/applicants";
import { reader } from "./support/reader";
import { signingAgain, signingReview } from "./support/signing";
import { FIRST, applied, approved, linesOf, ok, problems, type Answers } from "./support/story";

/**
 * Stories that take months and more than one file. Each step in them was right on its own, and the whole was not: every
 * one is something a reader of the code found while all other tests passed.
 */

const says = vi.hoisted(() => ({ next: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => (says.next as ((q: Question, usual: SourceAnswer) => Reply | null) | null)?.(q, (real.ask(q) as { answer: SourceAnswer }).answer) ?? real.ask(q) };
});
/** Sources say this instead of what they usually say. */
const sources = (what: (q: Question, usual: SourceAnswer) => SourceAnswer | null) => {
  says.next = (q: Question, usual: SourceAnswer): Reply | null => {
    const answer = what(q, usual);
    return answer && { outcome: "answered", answer };
  };
};
const asUsual = () => (says.next = null);
const listed = (name: string): SourceAnswer => ({ found: true, matches: [{ name, text: "Oklahoma.", since: "2021-04-20" }] });
const suspended = (q: Question, usual: SourceAnswer) => (["ok_medical_board", "ok_health_department"].includes(q.source) ? { ...usual, status: "Suspended" } : null);

openForApplicants();
beforeEach(asUsual);

describe("what was wrong before an approval", () => {
  const LATER = "2027-07-20";
  // Each no is on the day of the yes, or on the day before it. There is no difference.
  it.each(["2027-01-05", "2027-01-06"])("is over after two applications that ended with a no, and a yes on %s", async (yes) => {
    const at = await applied("person", { answers: { felony: { felony: "yes", felonyNote: "Convicted of health care fraud in May 2026." } } });
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.requirementId === "identity" ? { ...usual, status: "Deactivated" } : null));
    await at.work(at.id, FIRST);
    await at.decline(at.id, "2027-01-05", "conduct");
    asUsual();
    const second = await at.again(at.id, {}, "2027-01-05");
    await at.work(second, "2027-01-05");
    expect(problems(await at.state(second, "2027-01-05"))).toMatch(/An answer changed from yes to no[^]*deactivated before/i);
    await at.decline(second, "2027-01-05", "conduct");
    const third = await at.again(second, {}, "2027-01-05");
    await at.work(third, yes);
    await at.approve(third, yes);
    const review = await at.review(LATER);
    expect((await at.start(review)).known.saidYes).toEqual([]);
    ok(await at.signReview(review, {}, LATER));
    await at.work(review, LATER);
    expect((await at.state(review, LATER)).route).toBe("medical_director");
    // The review ends with a no for another reason, and none of the old things come back.
    await at.decline(review, LATER);
    const last = await at.again(third, {}, LATER);
    await at.work(last, LATER);
    expect(problems(await at.state(last, LATER))).not.toMatch(/before/i);
  });

  it.each(["2027-11-08", "2027-11-09"])("is over after a review that ended with a no, and a new application with a yes on %s", async (yes) => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, { felony: "yes", felonyNote: "Convicted of health care fraud in May 2027.", stillRight: "no", changed: "I moved to Tulsa in June." }, "2027-11-01"));
    await at.work(review, "2027-11-08");
    await at.decline(review, "2027-11-08", "conduct");
    const next = await at.again(at.id, {}, "2027-11-08");
    await at.work(next, yes);
    await at.approve(next, yes);
    const later = await at.review("2028-06-01");
    expect((await at.start(later)).known).toMatchObject({ saidYes: [], changes: [] });
  });
});

describe("a request for a paper that nobody needs any more", () => {
  it("is over once the paper is there, also when something is wrong with it", async () => {
    const at = await applied("person");
    const lines = (await at.state(at.id, FIRST)).lines.filter((line) => line.state === "ask_applicant");
    ok(await cmd.askApplicant(await at.as("nora", FIRST), at.id, lines.map((line) => line.id), "Please send us what is missing here."));
    const waiting = async () => {
      const file = await at.load(at.id);
      return awaited(file, evaluate(file, FIRST)).map((r) => r.requirementId);
    };
    expect(await waiting()).toEqual(lines.map((line) => line.requirement.id));
    const license = lines.find((line) => line.requirement.id === "license")!;
    ok(await sendPaper(await at.as(at.id, FIRST), at.id, "license", license.target, "wrong"));
    // Not read yet, so the line is not fine. But it is for the plan to do something now.
    expect((await at.state(at.id, FIRST)).lines.find((line) => line.id === license.id)).toMatchObject({ state: "read" });
    expect(await waiting()).toEqual(lines.filter((line) => line !== license).map((line) => line.requirement.id));
  });

  it("does not come back with its old date when something else goes wrong there later", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, { stillRight: "no", changed: "I moved to Tulsa in June." }, "2027-08-20"));
    ok(await cmd.askApplicant(await at.as("nora", "2027-08-21"), review, ["application"], "Please tell us where the new place is."));
    await at.settle(review, "2027-08-22", "changed", "explained");
    await at.work(review, "2027-08-22");
    // Four months later the signature is too old. Nobody has asked them for a new one, so they have not missed anything.
    const line = async (day: string) => (await at.state(review, day)).lines.find((one) => one.requirement.id === "application")!.state;
    expect([await line("2027-12-17"), await line("2027-12-20")]).toEqual(["done", "ask_applicant"]);
    expect((await at.state(review, "2027-12-29")).unfinished).toBe(false);
    ok(await cmd.askApplicant(await at.as("nora", "2027-12-20"), review, ["application"], "Please sign your form once more."));
    const file = await at.load(review);
    expect(awaited(file, evaluate(file, "2027-12-20")).map((r) => [r.message, r.dueOn])).toEqual([["Please sign your form once more.", "2028-01-03"]]);
    expect((await at.state(review, "2027-12-29")).unfinished).toBe(false);
    expect(await at.decide(review, { outcome: "declined", grounds: "unfinished" }, "2027-12-29")).toMatchObject({ ok: false });
    expect((await at.state(review, "2028-01-04")).unfinished).toBe(true);
  });

  it("counts only for what they were asked about, also while something else on the form is open", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, { stillRight: "no", changed: "I moved to Tulsa in June.", felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." }, "2027-08-20"));
    ok(await cmd.askApplicant(await at.as("nora", "2027-08-21"), review, ["application"], "Please tell us where the new place is."));
    await at.settle(review, "2027-09-02", "changed", "explained");
    // Their yes still waits for the plan, so the line was never fine. In December the signature is too old as well.
    const now = async (day: string) => {
      const state = await at.state(review, day);
      const line = state.lines.find((one) => one.requirement.id === "application")!;
      return [line.state, state.unfinished, resolutionSteps(await at.load(review), line, String)[0].note];
    };
    expect(await now("2027-12-17")).toEqual(["settle", false, "Requested. A response is due by Sep 4, 2027."]);
    expect(await now("2027-12-29")).toEqual(["ask_applicant", false, null]);
    expect(await at.decide(review, { outcome: "declined", grounds: "unfinished" }, "2027-12-29")).toMatchObject({ ok: false });
    ok(await cmd.askApplicant(await at.as("nora", "2027-12-29"), review, ["application"], "Please sign your form once more."));
    // The new request takes the place of the old one, and has a day of its own.
    expect((await at.load(review)).requests.map((r) => [r.dueOn, r.endedOn])).toEqual([["2027-09-29", null], ["2027-09-04", "2027-12-29"], ["2028-01-12", null]]);
    expect(await now("2028-01-12")).toEqual(["with_applicant", false, "Requested. A response is due by Jan 12, 2028."]);
    expect((await at.state(review, "2028-01-13")).unfinished).toBe(true);
    ok(await at.decide(review, { outcome: "declined", grounds: "unfinished" }, "2028-01-13"));
  });

  const NAMES = "Please tell us why the names differ.";
  const LETTER = "I married in 2020, and the board still has the name I had before that.";
  const OTHER_NUMBER = { number: "OK-DEMO-9999" };
  /** The board has another name for them, and may have another number. */
  const boardHas = (more: Partial<SourceAnswer> = {}) => sources((q, usual) => (q.requirementId === "license" ? { ...usual, name: "Robin Q Somebody", ...more } : null));

  it.each(["2027-12-03", null])("is not about a paper that the plan has not read, when they were asked about a name (again on %s)", async (again) => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    boardHas();
    ok(await at.signReview(review, {}, "2027-12-01"));
    await at.check(review, "2027-12-01");
    const license = async (day: string) => (await at.state(review, day)).lines.find((one) => one.requirement.id === "license")!;
    const ask = async (day: string) => ok(await cmd.askApplicant(await at.as("nora", day), review, [(await license(day)).id], NAMES));
    await ask("2027-12-01");
    // They answer with a copy of their license. The AI is not there that day, so nobody has read it.
    ok(await sendPaper(await at.as(review, "2027-12-02"), review, "license", (await license("2027-12-01")).target, "right"));
    if (again) await ask(again);
    await at.settle(review, "2027-12-04", "mismatch", "explained");
    expect((await license("2027-12-29")).state).toBe("read");
    expect((await at.state(review, "2027-12-29")).unfinished).toBe(false);
    expect(await at.decide(review, { outcome: "declined", grounds: "unfinished" }, "2027-12-29")).toMatchObject({ ok: false });
  });

  it.each(["is hidden, because the answer is too old", "was the second of two and is the first now", "was the first and is the second of two now"])("stays open while its problem %s", async (how) => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    const [hides, wasSecond, isSecond] = [how.startsWith("is hidden"), how.startsWith("was the second"), how.startsWith("was the first")];
    boardHas(wasSecond ? OTHER_NUMBER : {});
    await at.check(at.id, FIRST);
    if (wasSecond) await at.settle(at.id, FIRST, "mismatch", "explained");
    const [asked, then] = hides ? [addDays(FIRST, 118), addDays(FIRST, 121)] : [FIRST, FIRST];
    const license = async () => (await at.state(at.id, then)).lines.find((one) => one.requirement.id === "license")!;
    ok(await cmd.askApplicant(await at.as("nora", asked), at.id, [(await license()).id], NAMES));
    boardHas(isSecond ? OTHER_NUMBER : {});
    if (!hides) ok(await cmd.runChecks(await at.as("nora", then), at.id, (await license()).id));
    // It is the number that stands first, so that is what they settle.
    if (isSecond) await at.settle(at.id, then, "mismatch", "explained");
    await remind(at.db, at.ws, new Date(`${then}T15:00:00Z`));

    const line = await license();
    expect(line.findings.map((f) => [f.title.split(": ").at(-1), f.resolution?.outcome])).toEqual([...(isSecond ? [["numbers differ", "explained"]] : []), [hides ? "check has expired" : "Names differ", undefined]]);
    const [file, state] = [await at.load(at.id), await at.state(at.id, then)];
    expect(awaited(file, state).map((r) => r.message)).toEqual([NAMES]);
    expect(renderToStaticMarkup(createElement(ApplicantView, { file, state, owned: true }))).toContain("Your letter");
    ok(await cmd.writeLetter(await at.as(at.id, then), at.id, "license", line.target, LETTER));
    if (hides) ok(await cmd.runChecks(await at.as("nora", then), at.id, line.id));
    // Somebody has to read it, so what was settled before it came is open again.
    const { state: next, letters, findings } = await license();
    expect([next, letters.length, findings.filter((f) => !f.resolution).length]).toEqual(["settle", 1, isSecond ? 2 : 1]);
  });

  it("is over when the name is right, also when the number is wrong now", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    boardHas();
    await at.check(at.id, FIRST);
    const { id } = (await at.state(at.id, FIRST)).lines.find((one) => one.requirement.id === "license")!;
    const ask = async (what: string) => cmd.askApplicant(await at.as("nora", FIRST), at.id, [id], what);
    const waiting = async () => awaited(await at.load(at.id), await at.state(at.id, FIRST)).map((r) => r.message);
    ok(await ask(NAMES));
    sources((q, usual) => (q.requirementId === "license" ? { ...usual, ...OTHER_NUMBER } : null));
    ok(await cmd.runChecks(await at.as("nora", FIRST), at.id, id));
    expect(await waiting()).toEqual([]);
    ok(await ask("Please tell us which number is right."));
    expect(await waiting()).toEqual(["Please tell us which number is right."]);
  });

  it("can be about something new after a letter, and never again about what the letter was for", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    boardHas();
    await at.check(at.id, FIRST);
    const license = async () => (await at.state(at.id, FIRST)).lines.find((one) => one.requirement.id === "license")!;
    const ask = async (what: string) => cmd.askApplicant(await at.as("nora", FIRST), at.id, [(await license()).id], what);
    const step = async () => resolutionSteps(await at.load(at.id), await license(), (id) => id).find((one) => one.way === "ask_applicant");
    ok(await ask(NAMES));
    ok(await cmd.writeLetter(await at.as(at.id, FIRST), at.id, "license", (await license()).target, LETTER));
    expect(await ask(NAMES)).toMatchObject({ ok: false });
    expect(await step()).toMatchObject({ stands: "done", note: "The applicant sent a letter." });
    boardHas(OTHER_NUMBER);
    ok(await cmd.runChecks(await at.as("nora", FIRST), at.id, (await license()).id));
    expect((await step())?.stands).not.toBe("done");
    ok(await ask("Please tell us which number is right."));
    expect((await at.load(at.id)).requests.at(-1)!.about).toEqual([expect.stringContaining("numbers differ")]);
    expect(await ask("Please tell us which number is right.")).toMatchObject({ ok: false });
  });

  it("can be about another conviction, reported after the letter about the first", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    const form = async (day: string) => (await at.state(review, day)).lines.find((one) => one.requirement.id === "application")!;
    const ask = async (day: string, what: string) => cmd.askApplicant(await at.as("nora", day), review, [(await form(day)).id], what);
    ok(await at.signReview(review, { felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." }, "2027-08-20"));
    ok(await ask("2027-08-20", "Please tell us what happened in 2019."));
    ok(await cmd.writeLetter(await at.as(review, "2027-08-20"), review, "application", null, "I left income out in 2019 and paid all of it back."));
    expect(await ask("2027-08-21", "Please tell us what happened in 2019.")).toMatchObject({ ok: false });
    ok(await ask("2027-12-20", "Please sign your form once more."));
    ok(await at.signReview(review, { felony: "yes", felonyNote: "Assault, in Texas, in November 2027." }, "2027-12-21"));
    expect(resolutionSteps(await at.load(review), await form("2027-12-21"), (id) => id).find((one) => one.way === "ask_applicant")?.stands).not.toBe("done");
    ok(await ask("2027-12-21", "Please tell us what happened in Texas."));
  });

  it.each(["wrote a letter about the first", "had the first one settled", "were asked about the first and said nothing"])("can be about another action of a board, when they %s and then sign a form that reports a second one", async (how) => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    const discipline = async (day: string) => (await at.state(review, day)).lines.find((line) => line.requirement.id === "discipline")!;
    const open = async (day: string) => (await discipline(day)).findings.filter((f) => !f.resolution).map((f) => f.kind);
    const day = "2027-08-20";
    ok(await at.signReview(review, { discipline: "yes", disciplineNote: "A fine in Kansas in 2015 for late records." }, day));
    await at.papers(review, day);
    await at.check(review, day);
    expect(await open(day)).toEqual(["disclosed"]);
    ok(await cmd.askApplicant(await at.as("nora", day), review, [(await discipline(day)).id], "Please tell us about Kansas."));
    const write = async (on: string) => cmd.writeLetter(await at.as(review, on), review, "discipline", (await discipline(on)).target, LETTER);
    if (!how.includes("said nothing")) ok(await write(day));
    if (how.includes("settled")) await at.settle(review, day, "disclosed", "for_committee");
    expect(await open(day)).toEqual(how.includes("settled") ? [] : ["disclosed"]);
    expect(canRequest(await discipline(day), await at.load(review))).toBe(false);

    const late = "2027-12-20";
    ok(await cmd.askApplicant(await at.as("nora", late), review, ["application"], "Please sign your form once more."));
    ok(await at.signReview(review, { discipline: "yes", disciplineNote: "Suspended in Texas in November 2027." }, late));
    await at.papers(review, late);
    await at.check(review, late);
    expect(await open(late)).toEqual(["disclosed"]);
    // A letter that comes now is about the first one, and nobody waits for that any more.
    if (how.includes("said nothing")) expect(await write(late)).toMatchObject({ ok: false });
    expect(canRequest(await discipline(late), await at.load(review))).toBe(true);
    ok(await cmd.askApplicant(await at.as("nora", late), review, [(await discipline(late)).id], "Please tell us about Texas."));
    expect(canRequest(await discipline(late), await at.load(review))).toBe(false);
    ok(await write(late));
    expect(canRequest(await discipline(late), await at.load(review))).toBe(false);
  });
  it("can be about the number after they applied again, when the letter that came along is about the name", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    boardHas({ status: "Revoked" });
    await at.check(at.id, FIRST);
    const license = async (id: string, day: string) => (await at.state(id, day)).lines.find((one) => one.requirement.id === "license")!;
    ok(await cmd.askApplicant(await at.as("nora", FIRST), at.id, [(await license(at.id, FIRST)).id], NAMES));
    ok(await cmd.writeLetter(await at.as(at.id, FIRST), at.id, "license", (await license(at.id, FIRST)).target, LETTER));
    await at.settle(at.id, FIRST, "mismatch", "explained");
    await at.settle(at.id, FIRST, "not_in_effect", "for_committee");
    await at.decline(at.id, FIRST, "license");
    const next = await at.again(at.id, {}, "2027-01-10");
    sources((q, usual) => (q.requirementId === "license" ? { ...usual, ...OTHER_NUMBER } : null));
    await at.check(next, "2027-01-10");
    const line = await license(next, "2027-01-10");
    expect([line.state, line.letters.length]).toEqual(["settle", 1]);
    ok(await cmd.askApplicant(await at.as("nora", "2027-01-10"), next, [line.id], "Please tell us which number is right."));
  });

  it.each(["person", "organization"] as const)("is not sent on a file of the monthly check, which has no page for them: %s", async (which) => {
    const at = await approved(which);
    const [what, who] = which === "person" ? ["license", "nora"] : ["facility_license", "ike"];
    sources((q, usual) => (q.requirementId === what ? { ...usual, name: "Robin Q Somebody", status: "Probation" } : null));
    await at.monthly("2027-02-01");
    const file = (await at.files()).find((one) => one.record.reason === "monitoring")!;
    const line: Line = (await at.state(file.record.id, "2027-02-01")).lines.find((one) => one.requirement.id === what)!;
    expect([line.state, line.findings.map((f) => f.kind)]).toEqual(["settle", expect.arrayContaining(["mismatch"])]);
    expect(canRequest(line, file)).toBe(false);
    expect(await cmd.askApplicant(await at.as(who, "2027-02-01"), file.record.id, [line.id], NAMES)).toMatchObject({ ok: false, error: expect.stringContaining("cannot see this file online") });
    const steps = resolutionSteps(file, line, (id) => id);
    expect(steps.map((one) => one.way)).not.toContain("ask_applicant");
    expect(steps.find((one) => one.way === "settle")).toMatchObject({ stands: "now", note: expect.stringContaining("by phone or mail") });
  });

  it("is not on the page any more once the file is closed", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.requirementId === "license" ? { ...usual, status: "Revoked" } : q.requirementId === "dea" ? { ...usual, name: "Robin Q Somebody" } : null));
    await at.check(at.id, FIRST);
    const dea = (await at.state(at.id, FIRST)).lines.find((one) => one.requirement.id === "dea")!;
    ok(await cmd.askApplicant(await at.as("nora", FIRST), at.id, [dea.id], NAMES));
    const page = async () => renderToStaticMarkup(createElement(ApplicantView, { file: await at.load(at.id), state: await at.state(at.id, "2026-12-29"), owned: true }));
    expect(await page()).toContain(NAMES);
    await at.settle(at.id, FIRST, "not_in_effect", "for_committee");
    await at.decline(at.id, FIRST, "license");
    expect(await page()).toContain("Your application was declined");
    expect(await page()).not.toMatch(/Please tell us|Please send it by|Your letter/);
  });

  it("never gives its day to the signature that is due as well", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    boardHas();
    ok(await at.signReview(review, { felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." }, "2027-08-20"));
    await at.papers(review, "2027-08-21");
    await at.check(review, "2027-08-21");
    const lines = (await at.state(review, "2027-08-21")).lines.filter((one) => ["application", "license"].includes(one.requirement.id)).map((one) => one.id);
    ok(await cmd.askApplicant(await at.as("nora", "2027-08-21"), review, lines, "Please tell us more about this."));
    const page = async (day: string) => {
      const [file, state, { known, before }] = [await at.load(review), await at.state(review, day), await at.start(review)];
      expect(awaited(file, state).map((r) => r.dueOn)).toContain("2027-09-04");
      const form = { known, before, dueOn: file.record.dueOn!, today: day, signer: "Robin Ashby", says: "I sign", agrees: "I agree", shown: "x", password: "not asked" as const };
      return renderToStaticMarkup(createElement(ApplicantView, { file, state, owned: true, review: form })).match(/Please sign by [^.<]*/g);
    };
    // The signature is too old, and nobody has asked for a new one yet.
    expect(await page("2027-12-19")).toBeNull();
    ok(await cmd.askApplicant(await at.as("nora", "2027-12-20"), review, ["application"], "Please sign your form once more."));
    expect(await page("2027-12-20")).toEqual(["Please sign by Jan 3, 2028"]);
  });

  it("does not take a letter that is no longer needed, and says why", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    const write = async () => cmd.writeLetter(await at.as(review, "2027-08-22"), review, "application", null, "The new place is on Main Street in Tulsa, and it opened in June.");
    ok(await at.signReview(review, { stillRight: "no", changed: "I moved to Tulsa in June." }, "2027-08-20"));
    expect(await write()).toMatchObject({ ok: false, error: "This document was not requested." });
    ok(await cmd.askApplicant(await at.as("nora", "2027-08-21"), review, ["application"], "Please tell us where the new place is."));
    await at.settle(review, "2027-08-22", "changed", "explained");
    expect(await write()).toMatchObject({ ok: false, error: "This question is closed, so a letter is no longer needed." });
  });

  it("is over the next day when nothing on its own file has changed", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, {}, "2027-08-20"));
    await at.work(review, "2027-08-20");
    const license = (await at.state(review, "2027-08-20")).lines.find((line) => line.requirement.id === "license")!;
    await sql("insert into credentialing.applicant_request (workspace_id, id, case_id, requirement_id, target, message, sent_by, sent_on, due_on) values ($1, 'old', $2, 'license', $3, 'Please send it.', 'nora', '2027-08-01', '2027-08-15')", [at.ws, review, license.target]);
    const ends = async () => (await at.load(review)).requests.filter((r) => r.id === "old").map((r) => r.endedOn);
    expect(await ends()).toEqual([null]);
    // Until then nobody asks them for it either.
    expect(papersToSend(await at.load(review), await at.state(review, "2027-08-20"))).toEqual([]);
    for (const day of ["2027-08-21", "2027-08-22"]) await remind(at.db, at.ws, new Date(`${day}T15:00:00Z`));
    expect(await ends()).toEqual(["2027-08-21"]);
    await expect(sql("update credentialing.request_end set ended_on = '2028-01-01' where workspace_id = $1", [at.ws])).rejects.toThrow(/cannot be changed/);
  });

  it("is gone from the page, from the documents to send and from the reminders", async () => {
    const at = await applied("organization");
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.requirementId === "accreditation" ? { ...usual, status: "Lapsed" } : null));
    await at.check(at.id, FIRST);
    const line = async () => (await at.state(at.id, "2026-12-29")).lines.find((one) => one.requirement.id === "accreditation")!;
    ok(await cmd.askApplicant(await at.as("ike", "2026-12-29"), at.id, [(await line()).id], "Please send a survey report."));
    const asked = async () => {
      const file = await at.load(at.id);
      const state = await at.state(at.id, "2026-12-29");
      const [{ dueOn }] = file.requests;
      const page = renderToStaticMarkup(createElement(ApplicantView, { file, state, owned: true }));
      return [page.includes("Please send a survey report."), papersToSend(file, state).length > 0, remindersOn({ file, state }, dueOn, await loadPeople(at.db, at.ws)).some((n) => n.says.startsWith("Please send this by"))];
    };
    expect(await asked()).toEqual([true, true, true]);
    asUsual();
    ok(await cmd.runChecks(await at.as("ike", "2026-12-29"), at.id, (await line()).id));
    expect((await line()).state).toBe("review");
    expect(await asked()).toEqual([false, false, false]);
  });
});

const BEFORE = "An answer changed from yes to no";
const FRAUD = { felony: "yes", felonyNote: "Convicted of health care fraud in May 2027." };

describe("an answer that was yes and is a no now", () => {
  it.each([
    ["person", { felony: { felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." } }, { felony: "no" }],
    ["organization", {}, { agencyAction: "no", barred: "no" }],
  ] as const)("comes up on the full review of a %s", async (which, answers, now) => {
    const at = await approved(which, { answers });
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, now, "2027-07-06"));
    expect(problems(await at.state(review, "2027-07-06"))).toContain(BEFORE);
  });

  it("comes up on a full review, also when somebody has closed a finding of the monthly check since", async () => {
    const at = await approved("person", { answers: { felony: { felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." } } });
    // Somebody else with the same name is on the list.
    sources((q) => (q.requirementId === "exclusion" ? listed("Robin Ashby") : null));
    await at.monthly("2027-02-12");
    asUsual();
    const found = (await at.files()).find((f) => f.record.reason === "monitoring")!.record.id;
    await at.work(found, "2027-02-20");
    await at.approve(found, "2027-02-20");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, { felony: "no" }, "2027-07-06"));
    expect(problems(await at.state(review, "2027-07-06"))).toContain(BEFORE);
  });

  it("comes up when a full review ended with it, and they apply again from the application before that", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, FRAUD, "2027-07-06"));
    await at.work(review, "2027-07-06");
    await at.decline(review, "2027-07-07", "conduct");
    expect([await at.whyNot(review), await at.whyNot(at.id)]).toEqual([expect.stringMatching(/does not ask about work history/), null]);

    const next = await at.again(at.id, { felony: "no" }, "2027-07-08");
    // What they wrote then is on what they sign now, so everybody can read both.
    expect((await at.load(next)).documents.map((d) => d.body).join("\n")).toContain("health care fraud");
    await at.work(next, "2027-07-08");
    const now = await at.state(next, "2027-07-08");
    expect(problems(now)).toContain(BEFORE);
    expect(now.route).toBe("committee");
  });

  it("comes up again when nobody settled it the first time", async () => {
    const at = await applied("person", { answers: { felony: FRAUD } });
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST, "conduct");
    const second = await at.again(at.id, { felony: "no" }, "2027-01-05");
    // The license ends the second one before anybody gets to that question.
    sources(suspended);
    await at.papers(second, "2027-01-05");
    await at.check(second, "2027-01-05");
    await at.settle(second, "2027-01-05", "not_in_effect", "for_committee");
    await at.decline(second, "2027-01-06", "license");
    asUsual();
    const third = await at.again(second, { felony: "no" }, "2027-02-01");
    expect(problems(await at.state(third, "2027-02-01"))).toContain(BEFORE);
  });

  it("does not come up after an approval, because somebody has weighed it", async () => {
    const at = await applied("person", { answers: { felony: FRAUD } });
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST, "conduct");
    const second = await at.again(at.id, { felony: "no" }, "2027-01-05");
    await at.work(second, "2027-01-05");
    await at.approve(second, "2027-01-06");
    const review = await at.review("2027-07-20");
    ok(await at.signReview(review, {}, "2027-07-21"));
    expect(problems(await at.state(review, "2027-07-21"))).not.toContain(BEFORE);
  });
});

it("asks again about a change that they wrote down when that file ended with a no", async () => {
  const at = await applied("person");
  await at.work(at.id, FIRST);
  await at.decline(at.id, FIRST);
  const second = await at.again(at.id, { stillRight: "no", changed: "The Texas board opened a case about me in January." }, "2027-01-05");
  await at.work(second, "2027-01-05");
  await at.decline(second, "2027-01-06");
  const third = await at.again(second, { stillRight: "no", changed: "I moved to Tulsa." }, "2027-02-01");
  // Each is a question of its own, so an answer about the move does not close the case in Texas.
  const now = await at.state(third, "2027-02-01");
  expect(now.findings.filter((f) => f.kind === "changed").map((f) => f.detail)).toEqual([expect.stringContaining("Texas board"), expect.stringContaining("moved to Tulsa")]);
  await at.settle(third, "2027-02-01", "changed", "explained");
  expect((await at.state(third, "2027-02-01")).findings.filter((f) => f.kind === "changed").map((f) => f.resolution?.outcome ?? null)).toEqual(["explained", null]);
});

describe("what a source said that was wrong", () => {
  /** The board has suspended them, and the exclusion list has their name. Nobody compares the numbers. */
  const refusedOn = async (day: string) => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources((q, usual) => suspended(q, usual) ?? (q.requirementId === "exclusion" ? listed(q.subject.name) : null));
    await at.check(at.id, FIRST);
    await at.settle(at.id, FIRST, "not_in_effect", "for_committee");
    await at.decline(at.id, day, "license");
    asUsual();
    return at;
  };
  it.each([
    ["2027-01-20", "23"],
    ["2027-02-02", "36"],
  ])("comes along when the committee met on %s, %s days after the answers", async (day) => {
    const at = await refusedOn(day);
    const next = await at.again(at.id, {}, day);
    expect((await at.load(next)).checks.map((c) => c.requirementId).sort()).toEqual(["exclusion", "license"]);
    await at.work(next, day);
    const now = await at.state(next, day);
    expect(problems(now)).toMatch(/Possible match/);
    expect(problems(now)).toMatch(/suspended before/);
    expect(now.route).toBe("committee");
  });

  it("comes along when it was too old to count on the day of the decision", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources((q, usual) => suspended(q, usual) ?? (q.requirementId === "exclusion" ? listed(q.subject.name) : null));
    await at.check(at.id, FIRST);
    // Four months later somebody asks the exclusion list again, and nobody asks the board.
    const LATE = "2027-05-03";
    ok(await cmd.runChecks(await at.as("nora", LATE), at.id, "exclusion"));
    await at.settle(at.id, LATE, "possible_match", "same_person");
    await at.decline(at.id, LATE, "excluded");
    asUsual();
    const next = await at.again(at.id, {}, "2027-06-01");
    await at.work(next, "2027-06-01");
    expect(problems(await at.state(next, "2027-06-01"))).toMatch(/suspended before/);
  });

  it("is announced on the page before anybody has asked the source again, and then comes up", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources(suspended);
    await at.check(at.id, FIRST);
    await at.settle(at.id, FIRST, "not_in_effect", "for_committee");
    await at.decline(at.id, FIRST, "license");
    asUsual();
    const next = await at.again(at.id, {}, "2027-01-11");
    await at.papers(next, "2027-01-11");
    const said = async () => {
      const file = await at.load(next);
      const state = evaluate(file, "2027-01-11");
      const line = state.lines.find((one) => one.requirement.id === "license")!;
      const html = renderToStaticMarkup(createElement(Evidence, { file, line, people: [], person: (await at.as("nora", "2027-01-11")).person, open: true, events: [], next: null }));
      return { line: html, file: routeWords(state) };
    };
    const before = await said();
    expect(before.file).toBe("So far, this file does not need a committee decision. An earlier file had an issue, which will be shown here after the source is checked again.");
    expect(before.line).toMatch(/Not checked yet\.<\/p><p[^>]*>There was an issue here on an earlier file\. It will be shown again after the source is checked\./);
    await at.check(next, "2027-01-11");
    const after = await said();
    expect(after.file).toMatch(/suspended before/i);
    expect(after.line).not.toContain("Not checked yet");
  });

  it("is announced as well while the source is down", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources(suspended);
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST, "license");
    const next = await at.again(at.id, {}, "2027-01-11");
    says.next = (q: Question): Reply | null => (q.requirementId === "license" ? { outcome: "down" } : null);
    await at.check(next, "2027-01-11");
    const file = await at.load(next);
    const state = evaluate(file, "2027-01-11");
    const line = state.lines.find((one) => one.requirement.id === "license")!;
    expect(line.check).toMatchObject({ outcome: "down" });
    expect(routeWords(state)).toContain("An earlier file had an issue");
    const html = renderToStaticMarkup(createElement(Evidence, { file, line, people: [], person: (await at.as("nora", "2027-01-11")).person, open: true, events: [], next: null }));
    expect(html).toContain("There was an issue here on an earlier file. It will be shown again after the source is checked.");
  });

  it("stays in the Data Bank, and keeps nobody from applying again", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources((q, usual) => (["claims_history", "discipline"].includes(q.requirementId) ? { ...usual, status: "Revoked" } : null));
    await at.work(at.id, FIRST);
    expect(problems(await at.state(at.id, FIRST))).toMatch(/^claims_history: .*revoked/im);
    await at.decline(at.id, FIRST);
    asUsual();
    const next = await at.again(at.id, {}, "2027-01-05");
    expect((await at.load(next)).checks.map((c) => c.requirementId)).toEqual(["discipline"]);
  });

  it("comes along when the number on the paper was another one", async () => {
    const at = await applied("person");
    const place = (await at.state(at.id, FIRST)).lines.find((line) => line.requirement.id === "license")!.target;
    ok(await sendPaper(await at.as(at.id, FIRST), at.id, "license", place, "wrong"));
    await at.papers(at.id, FIRST);
    sources((q, usual) => suspended(q, usual) ?? (q.requirementId === "exclusion" ? listed(q.subject.name) : null));
    ok(await cmd.runChecks(await at.as("nora", FIRST), at.id, null));
    await at.settle(at.id, FIRST, "possible_match", "same_person");
    await at.decline(at.id, FIRST, "excluded");
    asUsual();
    const next = await at.again(at.id, {}, "2027-01-05");
    // What somebody confirmed goes along with the person, on every file about them.
    expect((await at.load(next)).checks.map((c) => c.requirementId)).toEqual(["license"]);
  });

  it("comes along from a full review that nobody finished", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-28");
    sources((q) => (q.requirementId === "exclusion" ? listed("Robin Ashby") : null));
    await at.monthly("2027-11-27");
    expect(await at.claims(at.id)).toEqual(["on_hold", "2027-11-27"]);
    await at.decline(review, "2027-12-29", "unfinished");
    asUsual();
    const next = await at.again(at.id, {}, "2027-12-30");
    await at.papers(next, "2027-12-30");
    expect(routeWords(await at.state(next, "2027-12-30"))).toContain("An earlier file had an issue");
    await at.check(next, "2027-12-30");
    // Nobody has compared it yet, so the text ends there.
    expect(problems(await at.state(next, "2027-12-30"))).toMatch(/Possible match on the OIG exclusion list$/m);
    // Whether it is them is for a coordinator to say, so the committee has nothing to do with it yet.
    expect(routeWords(await at.state(next, "2027-12-30"))).toBe("So far, this file does not need a committee decision.");
  });

  const LOST = [
    ["dea", "controlledDrugs"],
    ["board_certification", "boardCertified"],
  ] as const;
  const revoked = (requirement: string) => (q: Question, usual: SourceAnswer) => (q.requirementId === requirement ? { ...usual, status: "Revoked", detail: "Revoked for selling prescriptions." } : null);
  it.each(LOST)("stays when they say that they do without the %s now", async (requirement, question) => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources(revoked(requirement));
    await at.check(at.id, FIRST);
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST, "conduct");
    asUsual();
    const next = await at.again(at.id, { [question]: "no" }, "2027-01-05");
    const line = (await at.state(next, "2027-01-05")).lines.find((one) => one.requirement.id === requirement)!;
    expect(line.needed).toBe(false);
    // Nobody asks them for a certificate that they do not have, and nobody minds that the source has none either.
    expect(line.state).not.toMatch(/applicant/);
    sources((q) => (q.requirementId === requirement ? { found: false } : null));
    await at.work(next, "2027-01-05");
    const now = await at.state(next, "2027-01-05");
    expect(now.route).toBe("committee");
    expect(now.lines.find((one) => one.requirement.id === requirement)!.findings.map((f) => f.title)).toEqual([expect.stringMatching(/revoked before/)]);
  });
  it.each(LOST)("stays on a full review when the %s was revoked before they signed", async (requirement, question) => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    sources(revoked(requirement));
    ok(await cmd.runChecks(await at.as("nora", "2027-08-05"), review, null));
    ok(await at.signReview(review, { [question]: "no" }, "2027-08-06"));
    await at.work(review, "2027-08-06");
    const now = await at.state(review, "2027-08-06");
    expect([now.route, problems(now)]).toEqual(["committee", expect.stringMatching(/revoked/i)]);
  });
  it("has no line for somebody who does without it, and never lost it", async () => {
    const at = await applied("person");
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST);
    const next = await at.again(at.id, { controlledDrugs: "no", boardCertified: "no" }, "2027-01-05");
    expect((await at.state(next, "2027-01-05")).lines.map((line) => line.requirement.id).filter((id) => ["dea", "state_drug_registration", "board_certification"].includes(id))).toEqual([]);
  });

  it("stays behind when it is a report of the Data Bank, which is asked again", async () => {
    const at = await applied("person");
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.source === "npdb" ? { ...usual, found: true, actions: [{ on: "2020-01-01", text: "A payment of $185,000." }] } : suspended(q, usual)));
    await at.check(at.id, FIRST);
    const reports = (await at.load(at.id)).checks.filter((c) => c.source === "npdb");
    expect(reports).toHaveLength(1);
    await at.settle(at.id, FIRST, "not_in_effect", "for_committee");
    await at.decline(at.id, FIRST, "license");
    const next = await at.again(at.id, {}, "2027-01-05");
    expect((await at.load(next)).checks.map((c) => c.source)).toEqual(["ok_medical_board"]);
    // Nor by hand, past the app.
    const [{ row }] = (await sql("select to_jsonb(t) - 'seq' as row from credentialing.source_check t where workspace_id = $1 and id = $2", [at.ws, reports[0].id])) as { row: object }[];
    const names = Object.keys(row).join(", ");
    const copy = JSON.stringify({ ...row, id: "a-copy", case_id: next, copy_of: reports[0].id });
    await expect(sql(`insert into credentialing.source_check (${names}) select ${names} from jsonb_populate_record(null::credentialing.source_check, $1::text::jsonb)`, [copy])).rejects.toThrow(/copy/);
  });
});

const VICTOR = "Victor Stroud";
const BOUGHT = { stillRight: "no", changed: `${VICTOR} bought a part of it in May.`, newOwner1: VICTOR, newShare1: "30" };
const SOLD = { stillRight: "no", changed: `${VICTOR} sold his share on January 5.` };

describe("a hospital that was turned out over a new owner", () => {
  const FARROW = { owners: [{ name: "Delia Farrow", share: "35" }] };
  it.each([
    ["on the exclusion list", true],
    ["whose name nobody has compared yet", false],
  ])("cannot leave out the owner %s", async (_, compared) => {
    const at = await approved("organization", FARROW);
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, BOUGHT, "2027-07-06"));
    await at.papers(review, "2027-07-06");
    if (!compared) sources(suspended);
    await at.check(review, "2027-07-06");
    await at.settle(review, "2027-07-06", compared ? "possible_match" : "not_in_effect", compared ? "same_person" : "for_committee");
    await at.decline(review, "2027-07-07", compared ? "excluded" : "license");
    asUsual();

    // Its first application does not know about him, so that is no place to start from.
    expect([await at.whyNot(at.id), await at.whyNot(review)]).toEqual(["There is already a newer application.", null]);
    const next = await at.again(review, {}, "2027-07-20");
    await at.papers(next, "2027-07-20");
    await at.check(next, "2027-07-20");
    const now = await at.state(next, "2027-07-20");
    expect(linesOf(now, VICTOR)).toEqual(["settle"]);
    // Somebody confirmed it on the review. No answer on this file changes that.
    expect(now.barred).toEqual(compared ? [expect.stringContaining(`${VICTOR} is on the OIG exclusion list. This was confirmed on an earlier file`)] : []);
    expect(await at.decide(next, { outcome: "approved" }, "2027-07-20")).toMatchObject({ ok: false });
    // And from the new one there is one way on again.
    await at.work(next, "2027-07-20");
    await at.decline(next, "2027-07-20");
    expect([await at.whyNot(at.id), await at.whyNot(review), await at.whyNot(next)]).toEqual([expect.any(String), expect.any(String), null]);
  });
});

describe("an owner who has sold", () => {
  const STROUD = { owners: [{ name: VICTOR, share: "40" }, { name: "Delia Farrow", share: "35" }] };
  const excluded = async () => {
    const at = await applied("organization", STROUD);
    await at.papers(at.id, FIRST);
    await at.check(at.id, FIRST);
    await at.settle(at.id, FIRST, "possible_match", "same_person");
    await at.decline(at.id, FIRST, "excluded");
    return at;
  };
  const without = async (at: Awaited<ReturnType<typeof excluded>>, name: string, typed: Answers = SOLD) => ({ ...typed, [await at.boxOf(at.id, name)]: "0" });

  it.each([
    [null, "2027-01-12"],
    ["2027-01-11", "2027-01-12"],
    ["2027-01-12", "2027-01-12"],
  ])("does not hold up the hospital when somebody compared his name on %s, and the approval is from %s", async (compared, yes) => {
    const at = await excluded();
    const next = await at.again(at.id, await without(at, VICTOR), "2027-01-11");
    await at.papers(next, "2027-01-11");
    await at.check(next, "2027-01-11");
    if (compared) await at.settle(next, compared, "possible_match", "same_person");
    await at.settle(next, yes, "owner_gone", "explained");
    await at.work(next, yes);
    await at.approve(next, yes);
    expect([await at.claims(at.id), await at.owners()]).toEqual([["in_network", yes], ["Delia Farrow 35"]]);
    // Nor later on: the check of every month finds nothing, and the next full review can end with a yes.
    await at.monthly("2027-02-12");
    expect((await at.files()).filter((f) => !f.decision)).toEqual([]);
    const review = await at.review("2027-08-01");
    ok(await at.signReview(review, {}, "2027-08-02"));
    await at.work(review, "2027-08-02");
    await at.approve(review, "2027-08-03");
    expect((await at.claims(at.id))[0]).toBe("in_network");
  });

  it("is asked about once more when the file with the proof ended with a no", async () => {
    const at = await excluded();
    const second = await at.again(at.id, await without(at, VICTOR), "2027-01-11");
    await at.settle(second, "2027-01-11", "owner_gone", "explained");
    expect(linesOf(await at.state(second, "2027-01-11"), VICTOR)).toEqual([]);
    await at.work(second, "2027-01-11");
    await at.decline(second, "2027-01-12");
    const third = await at.again(second, {}, "2027-02-01");
    await at.papers(third, "2027-02-01");
    await at.check(third, "2027-02-01");
    // He bars the new file until somebody has looked at the proof there, and there is a place to say so.
    const now = await at.state(third, "2027-02-01");
    expect([now.barred.length, problems(now)]).toEqual([1, expect.stringContaining(`${VICTOR} is no longer an owner`)]);
    await at.work(third, "2027-02-01");
    await at.approve(third, "2027-02-02");
    expect([await at.claims(at.id), await at.owners()]).toEqual([["in_network", "2027-02-02"], ["Delia Farrow 35"]]);
  });

  it.each([
    ["for_committee", ["Delia Farrow 0", "Prairie Lantern Holdings LLC 40"], ["monitoring"]],
    ["explained", ["Prairie Lantern Holdings LLC 40"], []],
  ] as const)("is checked every month until somebody has seen proof: %s", async (how, profile, opened) => {
    const at = await applied("organization", { owners: [{ name: "Delia Farrow", share: "35" }, { name: "Prairie Lantern Holdings LLC", share: "40" }] });
    await at.work(at.id, FIRST);
    const delia = (await at.state(at.id, FIRST)).lines.find((line) => line.targetName === "Delia Farrow")!.target;
    await at.decline(at.id, FIRST);
    const next = await at.again(at.id, await without(at, "Delia Farrow", { stillRight: "no", changed: "Delia Farrow sold her part in January." }), "2027-01-11");
    await at.settle(next, "2027-01-11", "owner_gone", how);
    await at.work(next, "2027-01-11");
    await at.approve(next, "2027-01-12");
    expect(await at.owners()).toEqual(profile);
    sources((q) => (q.requirementId === "owner_exclusion" && q.target === delia ? listed("Delia Farrow") : null));
    await at.monthly("2027-02-12");
    expect((await at.files()).filter((f) => !f.decision).map((f) => f.record.reason)).toEqual(opened);
  });

  it("can buy a part again, and sell it again", async () => {
    const at = await approved("organization", { owners: [{ name: "Delia Farrow", share: "35" }, { name: "Prairie Lantern Holdings LLC", share: "40" }] });
    const seen: string[][] = [];
    const round = async (monthly: string, day: string, typed: (id: string) => Promise<Answers>) => {
      const id = await at.review(monthly);
      ok(await at.signReview(id, await typed(id), day));
      await at.work(id, day);
      await at.approve(id, day);
      seen.push(await at.owners());
    };
    await round("2027-07-05", "2027-07-06", async (id) => ({ stillRight: "no", changed: "Delia Farrow sold her part.", [await at.boxOf(id, "Delia Farrow")]: "0" }));
    await round("2028-02-05", "2028-02-06", async () => ({ stillRight: "no", changed: "She bought it back.", newOwner1: "Delia Farrow", newShare1: "20" }));
    await round("2028-09-05", "2028-09-06", async (id) => ({ stillRight: "no", changed: "She sold it once more.", [await at.boxOf(id, "Delia Farrow")]: "0" }));
    expect(seen).toEqual([["Prairie Lantern Holdings LLC 40"], ["Delia Farrow 20", "Prairie Lantern Holdings LLC 40"], ["Prairie Lantern Holdings LLC 40"]]);
  });

  it("holds the file when somebody confirmed them on another one, and this one does not name them", async () => {
    const at = await approved("organization");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, BOUGHT, "2027-07-06"));
    await at.papers(review, "2027-07-06");
    await at.check(review, "2027-07-06");
    await at.settle(review, "2027-07-06", "possible_match", "same_person");
    await at.decline(review, "2027-07-07", "excluded");
    const next = await at.again(review, {}, "2027-07-20");
    // Without his line, as if the form had never named him.
    const file = await at.load(next);
    const silent = { ...file, readings: file.readings.filter((r) => !r.value.includes(VICTOR)) };
    const now = evaluate(silent, "2027-07-20");
    expect([linesOf(now, VICTOR), now.barred.join("\n")]).toEqual([[], expect.stringMatching(/^An owner is on/)]);
  });

  it("has to have proof of each sale, and the proof of one says nothing about another", async () => {
    const at = await excluded();
    const typed = { ...(await without(at, VICTOR)), [await at.boxOf(at.id, "Delia Farrow")]: "0" };
    const next = await at.again(at.id, typed, "2027-01-11");
    const gone = async () => (await at.state(next, "2027-01-11")).findings.filter((f) => f.kind === "owner_gone");
    expect(await gone()).toHaveLength(2);
    for (const f of await gone()) {
      const outcome = f.title.startsWith(VICTOR) ? "for_committee" : "explained";
      ok(await cmd.settleFinding(await at.as("ike", "2027-01-11"), next, { findingId: f.id, fingerprint: f.fingerprint, outcome, reason: "This is what the papers show.", identityCheck: "" }));
    }
    await at.papers(next, "2027-01-11");
    await at.check(next, "2027-01-11");
    const now = await at.state(next, "2027-01-11");
    expect([linesOf(now, "Delia Farrow"), linesOf(now, VICTOR).length, now.barred.length]).toEqual([[], 1, 1]);
    const sold = (await sql("select credentialing.saw_sale($1, $2, 'owner_exclusion:' || o.id) as saw, o.name from credentialing.owner o where o.workspace_id = $1 order by o.name", [at.ws, next])).map(({ name, saw }) => [name, saw]);
    expect(sold).toEqual([["Delia Farrow", true], [VICTOR, false]]);
    // If the form has him again as an owner, an old proof does not matter.
    const file = await at.load(next);
    const back = { ...file, readings: file.readings.filter((r) => r.field !== "owner_gone") };
    expect(linesOf(evaluate(back, "2027-01-11"), "Delia Farrow")).toHaveLength(1);
  });

  it("is off the next form once an approval has taken the sale over", async () => {
    const at = await excluded();
    const next = await at.again(at.id, await without(at, VICTOR), "2027-01-11");
    await at.work(next, "2027-01-11");
    await at.approve(next, "2027-01-12");
    sources(suspended);
    await at.monthly("2027-02-12");
    const found = (await at.files()).find((f) => f.record.reason === "monitoring")!.record.id;
    await at.work(found, "2027-02-12");
    await at.decline(found, "2027-02-13", "license");
    expect([await at.whyNot(next), (await at.start(next)).known.owners]).toEqual([null, [{ name: "Delia Farrow", share: "35" }]]);
  });
});

describe("a plan that takes too long", () => {
  it("asks for the signature once more, and nobody loses their place over it", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, { stillRight: "no", changed: "I see patients on Fridays too." }, "2027-07-05"));
    await at.papers(review, "2027-07-05");
    await at.settle(review, "2027-07-05", "changed", "explained");
    // They cannot sign twice while the first one counts.
    expect(await at.signReview(review, {}, "2027-07-06")).toMatchObject({ ok: false });
    const LATE = "2027-11-05";
    expect((await at.state(review, LATE)).lines.find((line) => line.requirement.id === "application")!.state).toBe("ask_applicant");
    ok(await at.signReview(review, {}, LATE));
    const forms = (await at.load(review)).documents.filter((d) => d.id.startsWith(`${review}-form`)).map((d) => d.receivedOn);
    expect(forms).toEqual(["2027-07-05", LATE]);
    // What they wrote the first time is on the new form as well, and somebody has taken care of it already.
    expect((await at.state(review, LATE)).findings.filter((f) => f.kind === "changed")).toMatchObject([{ detail: expect.stringContaining("Fridays"), resolution: { outcome: "explained" } }]);
    // So the chair cannot end it as a review that they did not finish.
    expect(await at.decide(review, { outcome: "declined", grounds: "unfinished" }, "2027-12-29")).toMatchObject({ ok: false });
    await at.work(review, LATE);
    await at.approve(review, LATE);
    expect((await at.claims(at.id))[0]).toBe("in_network");
  });

  it("keeps both signatures of somebody with an account", async () => {
    const at = await approved("person");
    const signer = async () => {
      const entered = await confirmPassword(at.dana.desk(), PASSWORD);
      if (!entered.ok) throw new Error(entered.error);
      return entered;
    };
    const review = await at.review("2027-07-05");
    for (const day of ["2027-07-05", "2027-11-05"]) ok(await signReview(await at.as(review, day), review, await signingReview(at.db, at.ws, await at.load(review), { typedName: "  robin   ashby " }), await signer()));
    const signed = (await at.dana.signed()).filter((one) => one.caseId === review);
    expect(signed.map((one) => [one.intact, one.typedName])).toEqual([[true, "robin ashby"], [true, "robin ashby"]]);
    // Two signatures on one review are still one file, and its news come once.
    const news = await loadNews(at.db, at.dana.id);
    expect(new Set(news.map((n) => n.id)).size).toBe(news.length);
  });
});

it("does not count a full review as one of the five applications of an account", async () => {
  const at = await approved("person");
  const signer = async () => {
    const entered = await confirmPassword(at.dana.desk(), PASSWORD);
    if (!entered.ok) throw new Error(entered.error);
    return entered;
  };
  const DAYS = ["2027-07-05", "2028-01-10", "2028-07-15", "2029-01-20"];
  for (const day of DAYS) {
    const review = await at.review(day);
    ok(await signReview(await at.as(review, day), review, await signingReview(at.db, at.ws, await at.load(review)), await signer()));
    await at.work(review, day);
    if (day === DAYS.at(-1)) await at.decline(review, day);
    else await at.approve(review, day);
  }
  expect(await at.dana.signed()).toHaveLength(5);
  ok(await applyAgain(await at.as(at.id, "2029-02-10"), at.id, await signingAgain(at.db, at.ws, await at.load(at.id)), await signer()));
});

it("reads a new copy of a license by hand when the AI has not read it", async () => {
  const at = await applied("person");
  const license = async () => (await at.state(at.id, FIRST)).lines.find((line) => line.requirement.id === "license")!;
  ok(await sendPaper(await at.as(at.id, FIRST), at.id, "license", (await license()).target, "wrong"));
  ok(await readPapers(await at.as(at.id, FIRST), at.id, { reader: reader() }));
  await at.check(at.id, FIRST);
  expect((await license()).findings.map((f) => f.title)).toEqual(["State license: numbers differ"]);
  ok(await cmd.askApplicant(await at.as("nora", FIRST), at.id, [(await license()).id], "The number on it is not right. Send another copy."));
  ok(await sendPaper(await at.as(at.id, FIRST), at.id, "license", (await license()).target, "right"));
  const good = (await at.load(at.id)).documents.at(-1)!;
  expect([(await license()).state, (await license()).documents.map((d) => d.id)]).toEqual(["read", [good.id]]);
  const [quote, value] = /License No\.\s+(\S+)/.exec(good.body)!;
  ok(await cmd.readByHand(await at.as("nora", FIRST), at.id, { documentId: good.id, field: "license_number", value: value!, quote }));
});

describe("what goes to the browser with the form", () => {
  const KEYS = {
    practitioner: ["birthDate", "formerNames", "kind", "locations", "name", "npi", "profession", "specialty"],
    organization: ["facilityType", "kind", "locations", "name", "npi"],
  };
  it.each(["person", "organization"] as const)("is only what is printed on it, for a %s", async (which) => {
    const at = await applied(which);
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST);
    const { known } = await at.start(at.id);
    const { subject }: Known = known;
    expect(Object.keys(known).sort()).toEqual(["changes", "owners", "saidYes", "subject"]);
    expect(Object.keys(subject).sort()).toEqual(KEYS[subject.kind]);
    expect(new Set(subject.locations.flatMap((l) => Object.keys(l)))).toEqual(new Set(["name", "city", "state"]));
    expect(known.owners.every((o) => Object.keys(o).sort().join() === "name,share")).toBe(true);
  });
});

describe("the database, past the app", () => {
  it("keeps what a file is about, and lets another coordinator have it", async () => {
    const at = await applied("person");
    await sql("update credentialing.credential_case set assigned_to = 'ike' where workspace_id = $1 and id = $2", [at.ws, at.id]);
    for (const change of ["reason = 'monitoring'", "received_on = '2020-01-01'", "due_on = '2030-01-01'", "provider_id = 'marsh'", "follows = null, received_on = '2026-01-01'"]) {
      await expect(sql(`update credentialing.credential_case set ${change} where workspace_id = $1 and id = $2`, [at.ws, at.id]), change).rejects.toThrow(/cannot be changed/);
    }
  });
  it("takes nothing for the share of whoever has sold, and nothing below it", async () => {
    const at = await applied("organization", { owners: [{ name: "Delia Farrow", share: "35" }] });
    const set = (share: number) => sql("update credentialing.owner set share = $2 where workspace_id = $1", [at.ws, share]);
    await set(0);
    await expect(set(-1)).rejects.toThrow(/owner_share_check/);
    await expect(set(101)).rejects.toThrow(/owner_share_check/);
  });
});
