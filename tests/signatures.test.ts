// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicantView } from "@/components/applicant";
import { Evidence } from "@/components/evidence/evidence";
import { formsOn } from "@/domain/evaluate/signed-form";
import { BEFORE as UNDER_IT, reviewStatement } from "@/domain/review";
import type { SourceAnswer } from "@/domain/types";
import * as cmd from "@/server/commands";
import { reviewMark } from "@/server/sign-review";
import type { Question, Reply } from "@/sources";
import { openForApplicants, sql } from "./support/applicants";
import { FIRST, applied, approved, linesOf, ok, problems, type Answers } from "./support/story";

/**
 * When a plan is slow, a review is signed more than once. Every signature on it counts: what they said on the first is not
 * gone because the second says something else, and proof of what is on the first is no proof of what is on the second.
 */

const says = vi.hoisted(() => ({ next: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => (says.next as ((q: Question, usual: SourceAnswer) => Reply | null) | null)?.(q, (real.ask(q) as { answer: SourceAnswer }).answer) ?? real.ask(q) };
});
const sources = (what: (q: Question, usual: SourceAnswer) => SourceAnswer | null) => {
  says.next = (q: Question, usual: SourceAnswer): Reply | null => {
    const answer = what(q, usual);
    return answer && { outcome: "answered", answer };
  };
};
const asUsual = () => void (says.next = null);
openForApplicants();
beforeEach(asUsual);

const YES_BEFORE = "An answer changed from yes to no";
const FRAUD = { felony: "yes", felonyNote: "Convicted of health care fraud in May 2027." };
type At = Awaited<ReturnType<typeof applied>>;

/** A review that is signed on each of these days, because the plan takes four months every time. */
async function signedOften(which: "person" | "organization", signatures: [day: string, typed: Answers][]) {
  const at = await approved(which);
  const review = await at.review("2027-07-05");
  for (const [day, typed] of signatures) ok(await at.signReview(review, typed, day));
  return { at, review };
}

it("each signature on a review is news for the coordinator, also when nobody has asked for it", async () => {
  const { at, review } = await signedOften("person", [["2027-07-06", {}], ["2027-11-08", {}], ["2028-03-12", {}]]);
  const news = await sql("select at::date::text as day, says from credentialing.notice where workspace_id = $1 and case_id = $2 and person_id = 'nora' and kind = 'answered' order by seq", [at.ws, review]);
  expect(news).toEqual(["2027-07-06", "2027-11-08", "2028-03-12"].map((day) => ({ day, says: 'Robin Ashby sent "Recredentialing form".' })));
});

describe("a yes on the first signature of a review", () => {
  it.each([
    ["the second", [["2027-07-06", FRAUD], ["2027-11-08", {}]]],
    ["the third", [["2027-07-06", FRAUD], ["2027-11-08", {}], ["2028-03-12", {}]]],
    ["the third, when it was yes on the second", [["2027-07-06", {}], ["2027-11-08", FRAUD], ["2028-03-12", {}]]],
  ] as [string, [string, Answers][]][])("is still there on %s", async (_, signatures) => {
    const { at, review } = await signedOften("person", signatures);
    const day = signatures.at(-1)![0];
    await at.work(review, day);
    const now = await at.state(review, day);
    expect([now.stage, now.route, problems(now)]).toEqual(["ready", "committee", expect.stringContaining(YES_BEFORE)]);
    // So nobody can approve it alone.
    expect(await at.decide(review, { outcome: "approved" }, day)).toMatchObject({ ok: true });
    expect((await at.load(review)).decision).toMatchObject({ route: "committee" });
  });

  it.each([
    ["person", FRAUD],
    ["organization", { barred: "yes", barredNote: "Our chief of staff was convicted of fraud in May." }],
  ] as [("person" | "organization"), Answers][])("comes along to the next application of a %s, and so does the form it is on", async (which, yes) => {
    const second = which === "person" ? "2027-11-08" : "2028-01-10";
    const { at, review } = await signedOften(which, [["2027-07-06", yes], [second, {}]]);
    await at.work(review, second);
    await at.decline(review, second, "conduct");
    const next = await at.again(which === "person" ? at.id : review, {}, "2028-01-20");
    await at.work(next, "2028-01-20");
    const now = await at.state(next, "2028-01-20");
    expect([now.route, problems(now)]).toEqual(["committee", expect.stringContaining(YES_BEFORE)]);
    expect((await at.load(next)).documents.map((d) => d.body).join("\n")).toContain("fraud");
  });

  it("is over when the committee has approved the review", async () => {
    const { at, review } = await signedOften("person", [["2027-07-06", FRAUD], ["2027-11-08", {}]]);
    await at.work(review, "2027-11-08");
    await at.approve(review, "2027-11-09");
    const later = await at.review("2028-06-01");
    ok(await at.signReview(later, {}, "2028-06-02"));
    expect(problems(await at.state(later, "2028-06-02"))).not.toContain(YES_BEFORE);
  });

  it("is over when the next application was approved, also when all of it was on one day", async () => {
    const at = await applied("person", { answers: { felony: FRAUD } });
    await at.work(at.id, FIRST);
    await at.decline(at.id, "2027-01-05", "conduct");
    const second = await at.again(at.id, {}, "2027-01-05");
    await at.work(second, "2027-01-05");
    await at.approve(second, "2027-01-05");
    const review = await at.review("2027-07-20");
    ok(await at.signReview(review, {}, "2027-07-21"));
    expect(problems(await at.state(review, "2027-07-21"))).not.toContain(YES_BEFORE);
  });
});

describe("the second signature", () => {
  it("has the first one under it, so everybody can read both", async () => {
    // Both are a yes, so there is no answer that was taken back. What they wrote about it is another story now.
    const { at, review } = await signedOften("person", [["2027-07-06", FRAUD], ["2027-11-08", { felony: "yes", felonyNote: "A speeding matter, long ago." }], ["2028-03-12", {}]]);
    const file = await at.load(review);
    const [first, second, third] = formsOn(file).map((form) => form.body);
    expect(first).not.toContain(UNDER_IT);
    expect(second!.split(UNDER_IT)).toEqual([expect.stringContaining("speeding"), expect.stringContaining("health care fraud")]);
    expect([first, second!.split(UNDER_IT)[0]].map((form) => form!.includes("what I signed before"))).toEqual([false, true]);
    // The log has the words that they agreed to on each day.
    const agreed = await sql("select detail ->> 'statement' as version from credentialing.audit_event where workspace_id = $1 and action = 'review_signed' order by seq", [at.ws]);
    expect(agreed.map((one) => one.version)).toEqual([false, true, true].map((again) => reviewStatement(false, again).version));
    // Each is there once.
    expect(third!.split("health care fraud")).toHaveLength(2);
    expect(third!.split("A speeding matter")).toHaveLength(2);
    const state = await at.state(review, "2028-03-12");
    const line = state.lines.find((one) => one.requirement.id === "application")!;
    const page = renderToStaticMarkup(createElement(Evidence, { file, line, people: [], person: (await at.as("nora", "2028-03-12")).person, open: true, events: [], next: null }));
    expect(page).toContain("health care fraud");
  });

  it("says that they read what they signed before, and shows it to them", async () => {
    const at = await approved("person");
    const review = await at.review("2027-07-05");
    const page = async (day: string) => {
      const file = await at.load(review);
      const { known, before } = await at.start(review);
      const { says: words, agrees } = reviewStatement(false, before.length > 0);
      const shown = { known, before, dueOn: "2027-12-28", today: day, signer: "Robin Ashby", says: words, agrees, shown: reviewMark(known, before), password: "not asked" as const };
      return renderToStaticMarkup(createElement(ApplicantView, { file, state: await at.state(review, day), owned: false, review: shown }));
    };
    const first = await page("2027-07-06");
    expect(first).toContain("It is time for your recredentialing");
    expect(first).not.toMatch(/what I signed before|Read what you signed on/);
    ok(await at.signReview(review, FRAUD, "2027-07-06"));
    const second = await page("2027-11-08");
    for (const words of ["Please sign your recredentialing form again", "You signed on Jul 6, 2027", "Read what you signed on Jul 6, 2027", "health care fraud", "and what I signed before"]) expect(second).toContain(words);
    expect(reviewStatement(false, true).version).not.toBe(reviewStatement(false, false).version);
  });

  it("does not count when what they signed before has changed since the page was opened", async () => {
    const { at, review } = await signedOften("person", [["2027-07-06", FRAUD]]);
    const { known } = await at.start(review);
    const { signReview } = await import("@/server/sign-review");
    const { signingReview } = await import("./support/signing");
    const day = "2027-11-08";
    const input = await signingReview(at.db, at.ws, await at.load(review), { shown: reviewMark(known, []) });
    expect(await signReview(await at.as(review, day), review, input)).toMatchObject({ ok: false, error: expect.stringContaining("changed after this page was opened") });
  });
});

describe("an owner who sold, bought it back and says that they sold again", () => {
  const DELIA = "Delia Farrow";
  const sold = async (at: At, id: string): Promise<Answers> => ({ stillRight: "no", changed: `${DELIA} sold the whole share.`, [await at.boxOf(id, DELIA)]: "0" });
  const [ONCE, BACK, AGAIN] = ["2027-07-06", "2028-01-10", "2028-07-20"];

  it.each([
    ["without proof of the second sale", false],
    ["with proof of the second sale", true],
  ])("is held against the hospital %s", async (_, proof) => {
    const at = await approved("organization", { owners: [{ name: DELIA, share: "35" }] });
    const review = await at.review("2027-07-05");
    ok(await at.signReview(review, await sold(at, review), ONCE));
    await at.settle(review, ONCE, "owner_gone", "explained");
    ok(await at.signReview(review, { stillRight: "no", changed: `${DELIA} bought it back in December.`, [await at.boxOf(review, DELIA)]: "35" }, BACK));
    sources((q) => (q.requirementId === "owner_exclusion" && q.name === DELIA ? { found: true, matches: [{ name: DELIA, text: "Oklahoma.", since: "2028-01-01" }] } : null));
    await at.papers(review, BACK);
    await at.check(review, BACK);
    await at.settle(review, BACK, "possible_match", "same_person");

    ok(await at.signReview(review, await sold(at, review), AGAIN));
    await at.papers(review, AGAIN);
    await at.check(review, AGAIN);
    // Somebody has to look at this sale. What they saw a year ago was another one.
    const asked = (await at.state(review, AGAIN)).findings.filter((f) => f.kind === "owner_gone");
    expect(asked.map((f) => f.resolution)).toEqual([null]);
    await at.settle(review, AGAIN, "owner_gone", proof ? "explained" : "for_committee");
    await at.work(review, AGAIN);
    const now = await at.state(review, AGAIN);
    expect([linesOf(now, DELIA).length, now.barred.length]).toEqual(proof ? [0, 0] : [1, 1]);
    const [{ saw }] = await sql("select credentialing.saw_sale($1, $2, 'owner_exclusion:' || o.id) as saw from credentialing.owner o where o.workspace_id = $1 and o.name = $3", [at.ws, review, DELIA]);
    expect(saw).toBe(proof);
    expect(await at.decide(review, { outcome: "approved" }, AGAIN)).toMatchObject({ ok: proof });
    expect((await at.claims(at.id))[0]).toBe(proof ? "in_network" : "on_hold");
  });
});

describe("a source that said something was wrong, and says that it is fine again", () => {
  it.each([
    ["person", "license", "Suspended"],
    ["person", "dea", "Revoked"],
    ["person", "identity", "Deactivated"],
    ["person", "discipline", "Revoked"],
    ["organization", "facility_license", "Suspended"],
    ["organization", "facility_identity", "Deactivated"],
  ] as const)("comes up on the next application of a %s: %s, %s", async (which, requirement, status) => {
    const at = await applied(which);
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.requirementId === requirement ? { ...usual, status } : null));
    await at.work(at.id, FIRST);
    await at.decline(at.id, FIRST);
    asUsual();
    const next = await at.again(at.id, {}, "2027-01-05");
    await at.work(next, "2027-01-05");
    const now = await at.state(next, "2027-01-05");
    expect(now.lines.find((line) => line.requirement.id === requirement)!.findings.map((f) => f.title)).toEqual([expect.stringMatching(new RegExp(`: ${status} before$`, "i"))]);
    expect(now.route).toBe("committee");
  });

  it.each([null, "Please send the new certificate, or a survey report."])("can be asked again when it is the accreditor, after we wrote to them: %s", async (message) => {
    const at = await applied("organization");
    await at.papers(at.id, FIRST);
    sources((q, usual) => (q.requirementId === "accreditation" ? { ...usual, status: "Lapsed" } : null));
    await at.check(at.id, FIRST);
    asUsual();
    const line = async () => (await at.state(at.id, "2026-12-29")).lines.find((one) => one.requirement.id === "accreditation")!;
    if (message) ok(await cmd.askApplicant(await at.as("ike", "2026-12-29"), at.id, [(await line()).id], message));
    expect((await line()).state).toBe(message ? "with_applicant" : "ask_applicant");
    ok(await cmd.runChecks(await at.as("ike", "2026-12-29"), at.id, (await line()).id));
    expect((await line()).findings).toEqual([]);
  });
});

it("does not say that an owner has sold who has bought it back when they apply again", async () => {
  const { at, review } = await signedOften("organization", [["2027-07-06", { stillRight: "no", changed: "Victor Stroud bought a part.", newOwner1: "Victor Stroud", newShare1: "30" }]]);
  ok(await at.signReview(review, { stillRight: "no", changed: "Victor Stroud sold all of it.", [await at.boxOf(review, "Victor Stroud")]: "0" }, "2028-01-10"));
  await at.work(review, "2028-01-10");
  await at.decline(review, "2028-01-10");
  const next = await at.again(review, { stillRight: "no", changed: "Victor Stroud has a part of it again.", [await at.boxOf(review, "Victor Stroud")]: "20" }, "2028-01-20");
  const { findings } = await at.state(next, "2028-01-20");
  expect(findings.map((f) => f.kind)).not.toContain("owner_gone");
  // What they wrote on all three is still there, each once.
  expect(findings.filter((f) => f.kind === "changed").map((f) => /"(.+?)"/.exec(f.detail)![1])).toEqual(["Victor Stroud bought a part.", "Victor Stroud sold all of it.", "Victor Stroud has a part of it again."]);
  const { readings } = await at.load(next);
  expect(readings.filter((r) => ["changes", "owner_gone"].includes(r.field)).map((r) => r.field)).toEqual(["changes", "changes", "changes"]);
});

it("asks again about a new owner whose share is another one on the next signature", async () => {
  const share = (newShare1: string): Answers => ({ stillRight: "no", changed: "Victor Stroud bought a part.", newOwner1: "Victor Stroud", newShare1 });
  const { at, review } = await signedOften("organization", [["2027-07-06", share("5")]]);
  await at.settle(review, "2027-07-06", "mismatch", "explained");
  ok(await at.signReview(review, { stillRight: "no", changed: "Victor Stroud bought the rest.", [await at.boxOf(review, "Victor Stroud")]: "60" }, "2028-01-10"));
  const differ = (await at.state(review, "2028-01-10")).findings.filter((f) => f.title === "Owners differ");
  expect(differ).toMatchObject([{ detail: expect.stringContaining("Victor Stroud is on the form with 60%"), resolution: null }]);
});
