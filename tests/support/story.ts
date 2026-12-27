// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { expect } from "vitest";
import { loadFiles, loadLastChanges, loadMemberships, loadPeople } from "@/db/load";
import type { Applicant } from "@/domain/application";
import type { DecisionInput } from "@/domain/decide";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import type { Outcome } from "@/domain/types";
import { applyAgain, whyNotAgain } from "@/server/again";
import { addTo, fillInSample } from "@/server/applications";
import { startOf } from "@/server/carry";
import * as cmd from "@/server/commands";
import type { Context } from "@/server/context";
import { papersToSend, readPapers, sendAll, unreadPapers } from "@/server/papers";
import { signReview } from "@/server/sign-review";
import { NOW, here, someone, sql } from "./applicants";
import { decideFully } from "./decline";
import { reader } from "./reader";
import { signingAgain, signingReview } from "./signing";

/** What happens to one provider over months: they send papers, the plan works on them, somebody decides, and it starts again. */

/** The day the sample application is signed. */
export const FIRST = "2026-12-28";
export type Answers = Record<string, string>;

export const ok = (result: { ok: boolean }) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const APPROVE: DecisionInput = { outcome: "approved", reason: "Everything on the file is in order.", grounds: null, reviewInMonths: 12, votesFor: 5, votesAgainst: 0, noConflicts: true, fairnessReviewer: null };
const DECLINE: DecisionInput = { outcome: "declined", reason: "The committee read all of it and said no.", grounds: "standards", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true, fairnessReviewer: "lund" };

export function story(ws: string) {
  const { db } = here.site;
  const files = () => loadFiles(db, ws);
  const load = async (id: string) => (await loadFiles(db, ws, id))[0];
  const as = async (id: string, day: string): Promise<Context> => ({ db, workspaceId: ws, person: (await loadPeople(db, ws)).find((p) => p.id === id)!, now: new Date(`${day}T18:00:00Z`) });
  const state = async (id: string, day: string) => evaluate(await load(id), day);
  const coordinator = async (id: string) => ((await load(id)).record.subject.kind === "organization" ? "ike" : "nora");
  const start = async (id: string) => startOf(db, ws, await load(id));

  const papers = async (id: string, day: string) => {
    const file = await load(id);
    if (papersToSend(file, evaluate(file, day)).length > 0) ok(await sendAll(await as(id, day), id));
    if (unreadPapers(await load(id)).length > 0) ok(await readPapers(await as(id, day), id, { reader: reader() }));
  };
  const check = async (id: string, day: string) => {
    if ((await state(id, day)).lines.some((line) => line.state === "check" && line.source)) ok(await cmd.runChecks(await as(await coordinator(id), day), id, null));
  };
  const answer = async (id: string, day: string, { id: findingId, fingerprint }: { id: string; fingerprint: string }, outcome: Outcome) =>
    cmd.settleFinding(await as(await coordinator(id), day), id, { findingId, fingerprint, outcome, reason: "We looked at it together with them.", identityCheck: "Compared the Social Security number online." });
  /** The first open problem of a kind. */
  const settle = async (id: string, day: string, kind: string, outcome: Outcome) => {
    const found = (await state(id, day)).findings.find((one) => one.kind === kind && !one.resolution);
    if (!found) throw new Error(`No open ${kind} on ${id}`);
    ok(await answer(id, day, found, outcome));
  };
  /** Everything else, each in the friendliest way there is. */
  const settleAll = async (id: string, day: string) => {
    // One at a time, because an answer can take the next problem away with it.
    const next = async () => (await state(id, day)).findings.find((one) => !one.resolution && one.settledBy.length > 0);
    for (let f = await next(); f; f = await next()) {
      const { settledBy } = f;
      ok(await answer(id, day, f, (["explained", "accepted_alternative", "not_the_same_person", "for_committee"] as const).find((one) => settledBy.includes(one))!));
    }
  };
  const work = async (id: string, day: string) => {
    await papers(id, day);
    await check(id, day);
    await settleAll(id, day);
    for (const line of (await state(id, day)).lines.filter((one) => one.state === "review")) ok(await cmd.reviewLine(await as(await coordinator(id), day), id, line.id, line.fingerprint));
  };
  const decide = async (id: string, input: Partial<DecisionInput> & Pick<DecisionInput, "outcome">, day: string) => {
    const file = await load(id);
    const now = evaluate(file, day);
    const alone = input.outcome === "approved" && now.route === "medical_director";
    const base = input.outcome === "declined" ? DECLINE : { ...APPROVE, ...(alone && { votesFor: null, votesAgainst: null }) };
    return decideFully(await as(alone ? "brandt" : "osei", day), id, { ...base, ...input, fingerprint: evidenceHash(evidenceRecord(file, now)) });
  };
  return {
    ...{ db, ws, files, load, as, state, start, papers, check, settle, work, decide },
    approve: async (id: string, day: string) => ok(await decide(id, { outcome: "approved" }, day)),
    decline: async (id: string, day: string, grounds: DecisionInput["grounds"] = "standards") => ok(await decide(id, { outcome: "declined", grounds }, day)),
    monthly: async (day: string) => ok(await cmd.runMonthly(await as("ruth", day))),
    /** The full review that is open, after the monthly check has opened it. */
    review: async (day: string) => {
      ok(await cmd.runMonthly(await as("ruth", day)));
      return (await files()).find((f) => f.record.reason === "recredentialing" && !f.decision)!.record.id;
    },
    signReview: async (id: string, typed: Answers, day: string) => signReview(await as(id, day), id, await signingReview(db, ws, await load(id), { typed })),
    again: async (from: string, typed: Answers, day: string) => {
      const result = await applyAgain(await as(from, day), from, await signingAgain(db, ws, await load(from), { typed }));
      if (!result.ok) throw new Error(result.error);
      return result.caseId;
    },
    /** What the button on the page of a file goes by. */
    whyNot: async (id: string) => {
      const file = await load(id);
      const member = (await loadMemberships(db, ws)).find((m) => m.providerId === file.record.subject.id) ?? null;
      return whyNotAgain(file, (await start(id)).files, member);
    },
    /** The box on the next form that has the share of an owner. */
    boxOf: async (id: string, name: string) => {
      const i = (await start(id)).known.owners.findIndex((o) => o.name === name);
      if (i < 0) throw new Error(`${name} is not on the form`);
      return `owns${i + 1}`;
    },
    owners: async () => (await sql("select name, share::float8 as share from credentialing.owner where workspace_id = $1 order by name", [ws])).map(({ name, share }) => `${name} ${share}`),
    /** What the claims system was told last. */
    claims: async (id: string) => (await loadLastChanges(db, ws)).filter((c) => c.entry.providerId === id).map((c) => [c.entry.status, c.entry.since])[0],
  };
}

/** Somebody signs an application, with some answers of their own. */
export async function applied(which: Applicant, { answers = {}, owners = [] }: { answers?: Record<string, Answers>; owners?: { name: string; share: string }[] } = {}) {
  const dana = await someone();
  await fillInSample(here.site.db, dana.id, NOW, which);
  for (const [step, typed] of Object.entries(answers)) ok(await dana.save(step as Parameters<typeof dana.save>[0], typed as Parameters<typeof dana.save>[1]));
  for (const owner of owners) await addTo(here.site.db, dana.id, "owners", owner, NOW);
  const result = await dana.sign();
  if (!result.ok) throw new Error(result.error);
  const [{ workspaceId }] = await dana.signed();
  return { id: result.caseId, dana, ...story(workspaceId) };
}

/** The same, and the plan says yes for a year. */
export async function approved(...what: Parameters<typeof applied>) {
  const at = await applied(...what);
  await at.work(at.id, FIRST);
  await at.approve(at.id, FIRST);
  return at;
}

/** Every problem on a file in one text, with how somebody settled it. */
export const problems = (state: ReturnType<typeof evaluate>) => state.findings.map((f) => `${f.lineId}: ${f.title}${f.resolution ? ` (${f.resolution.outcome})` : ""}`).join("\n");
export const linesOf = (state: ReturnType<typeof evaluate>, targetName: string) => state.lines.filter((line) => line.targetName === targetName).map((line) => line.state);
