// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadSubjects, type MonitoringResult } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn, longDate } from "@/domain/dates";
import { isNews, lettersFor, describeHit, sortAnswers, staffQuestions, type MonthlyQuestion } from "@/domain/monitor";
import { couldBeReal } from "@/domain/npi";
import type { CaseFile, Person, SourceCheck, Subject } from "@/domain/types";
import { ask } from "@/sources";
import { writeLog } from "./activity-log";
import { takeAlong } from "./carry";
import type { Context } from "./context";
import { createNotices } from "./tell";

/**
 * Source checks between two full reviews: every month, when a roster changes, and when a person is excluded or leaves
 * the network.
 */

interface Look {
  subject: Subject;
  /** All files of all providers, open and closed. */
  files: CaseFile[];
  questions: MonthlyQuestion[];
  people: Person[];
  because: "monthly monitoring" | "a new roster" | "a check on someone who works there";
}

/**
 * Checks a provider between two full reviews. New findings go on the open file, or open a new one. The caller must hold
 * the locks on the workspace and its files.
 */
export async function recordMonitoringChecks(tx: Db, ctx: Context, { subject, files, questions, people, because }: Look): Promise<MonitoringResult> {
  const ws = ctx.workspaceId;
  const today = dayIn(ctx.now);
  // These checks follow automatically from a decision or a confirmed match elsewhere. The person behind it hasn't
  // worked on this file, so their name isn't recorded here. For example, the chair who removes a doctor can still
  // decide about the hospital.
  const askedBy = because === "a check on someone who works there" ? null : ctx.person.id;
  const checks = questions.map((q): SourceCheck => {
    const reply = ask({ ...q, subject, attempt: 0, on: today });
    return {
      id: randomUUID(),
      requirementId: q.requirementId,
      target: q.target,
      source: q.source,
      outcome: reply.outcome,
      answer: reply.outcome === "answered" ? reply.answer : null,
      checkedOn: today,
      method: "automatic",
      reference: null,
      checkedBy: askedBy,
    };
  });
  const { fresh, cleared, open, says, owedFor, needsPerson, add } = sortAnswers(subject, checks, files, today);

  // A second file on the same day is possible if the first one was decided at once, so it needs a different id.
  const taken = files.filter((f) => f.record.subject.id === subject.id && f.record.id.startsWith(`${subject.id}-${today}`)).length;
  const caseId = open?.record.id ?? `${subject.id}-${today}${taken > 0 ? `-${taken + 1}` : ""}`;
  const news = [
    ...(owedFor ? [`A match on the exclusion list was confirmed on the file of ${owedFor.place} on ${longDate(owedFor.on)}. A decision about their place in the network is needed.`] : []),
    ...fresh.filter((hit) => add.includes(hit.check) && (!says || isNews(hit.check, says))).map(describeHit),
  ];
  if (add.length > 0) {
    if (!open) {
      await insert(tx, "credential_case", [rows.caseRow(ws, { id: caseId, reason: "monitoring", receivedOn: today, assignedTo: "nora", subject })]);
      // Without the letter, the new file would ask for a state license that this facility doesn't need.
      const kept = lettersFor(subject, files);
      const along = kept && takeAlong(kept.file, kept.letters, caseId);
      await insert(tx, "document", (along?.documents ?? []).map((document) => rows.documentRow(ws, caseId, document)));
      await insert(tx, "reading", (along?.readings ?? []).map((reading) => rows.readingRow(ws, caseId, reading)));
    }
    await insert(tx, "source_check", add.map((check) => rows.checkRow(ws, caseId, check)));
  }
  if (news.length > 0) {
    const Because = because[0].toUpperCase() + because.slice(1);
    const what = open ? `${Because} added to this file` : `Opened a file because of ${because}`;
    await writeLog(tx, ws, ctx.now, { actor: "system", action: "found", caseId, summary: `${what}: ${news.join(" ")}` });
    const told = new Set([open?.record.assignedTo ?? "nora", ...people.filter((p) => ["compliance", "medical_director"].includes(p.role)).map((p) => p.id)]);
    await createNotices(tx, ws, [...told].map((to) => ({ to, kind: "found", caseId, about: `${caseId} ${today}`, says: `There is a new finding about ${subject.name} from ${because}.` })), ctx.now);
  }
  await keepAnswers(tx, ws, subject, checks.filter((check) => !add.includes(check)));
  // Findings that are already on the file aren't logged again, but they still count as hits because a person has to
  // handle them.
  return { providerId: subject.id, asked: checks.length, hits: [...new Set([...news, ...fresh.map(describeHit)])], knownHits: cleared.map(describeHit), caseId: needsPerson ? caseId : null };
}

/**
 * Saves the exclusion list results for people on a roster that no file needed. A database trigger saves the results
 * that did go on a file.
 */
async function keepAnswers(tx: Db, ws: string, subject: Subject, checks: SourceCheck[]) {
  if (subject.kind !== "organization") return;
  const names = new Map(subject.staff.map((s) => [s.id, s.name]));
  const about = checks.filter((check) => check.requirementId === "staff_exclusion");
  await insert(tx, "staff_answer", about.map((check) => rows.staffAnswerRow(ws, { npi: check.target!, name: names.get(check.target!)!, on: check.checkedOn, found: check.answer?.found ?? null })));
}

const loadAll = async (tx: Db, ws: string) => {
  const [subjects, files, memberships, people] = await Promise.all([loadSubjects(tx, ws), loadFiles(tx, ws), loadMemberships(tx, ws), loadPeople(tx, ws)]);
  return { subjects, files, memberships, people };
};

/**
 * Checks people on an organization's roster against the exclusion list. People in the network are left out, because the
 * plan checks them directly. An organization that is not in the network and has no open file isn't checked.
 */
async function screen(
  tx: Db,
  ctx: Context,
  { subjects, files, memberships, people }: Awaited<ReturnType<typeof loadAll>>,
  organizationId: string,
  wanted: Set<string>,
  because: Look["because"],
): Promise<MonitoringResult | null> {
  const subject = subjects.get(organizationId)!;
  const theirs = files.filter((f) => f.record.subject.id === organizationId);
  const concerns = theirs.some((f) => !f.decision) || memberships.some((m) => m.providerId === organizationId && m.status === "active");
  const questions = concerns ? staffQuestions(subject, (npi) => wanted.has(npi)) : [];
  return questions.length > 0 ? recordMonitoringChecks(tx, ctx, { subject, files, questions, people, because }) : null;
}

/**
 * Runs after a roster update, and returns the text to show about it. The exclusion list is fictional, so nobody at an
 * organization that could be real is checked.
 */
export async function screenNew(tx: Db, ctx: Context, organizationId: string, npis: string[]): Promise<string | null> {
  const all = await loadAll(tx, ctx.workspaceId);
  if (couldBeReal(all.subjects.get(organizationId)!.npi)) return "No one on the list was checked, because this organization's number can be a real one and the exclusion list in this demo is simulated.";
  const result = await screen(tx, ctx, all, organizationId, new Set(npis), "a new roster");
  if (!result) return null;
  if (result.hits.length > 0) return `Needs review now: ${result.hits.join(" ")}`;
  return result.asked === 1 ? "The person we checked is not on the exclusion list." : `We checked ${result.asked} people, and none of them are on the exclusion list.`;
}

/**
 * Runs when a person leaves the network or is confirmed as excluded. They are no longer checked on their own, so the
 * organizations that list them are checked on the same day. If an organization's file confirmed the match, their own
 * place in the network needs a decision too.
 */
export async function screenWhereTheyWork(tx: Db, ctx: Context, npi: string) {
  const all = await loadAll(tx, ctx.workspaceId);
  const self = [...all.subjects.values()].find((s) => s.kind === "practitioner" && s.npi === npi);
  if (self?.confirmed?.some((one) => one.line === "exclusion" && one.place !== null && one.over === null) && all.memberships.some((m) => m.providerId === self.id && m.status === "active")) {
    await recordMonitoringChecks(tx, ctx, {
      subject: self,
      files: all.files,
      people: all.people,
      questions: [{ requirementId: "exclusion", target: null, source: "oig_exclusions" }],
      because: "a check on someone who works there",
    });
  }
  for (const subject of all.subjects.values())
    if (subject.kind === "organization" && subject.staff.some((s) => s.id === npi)) await screen(tx, ctx, all, subject.id, new Set([npi]), "a check on someone who works there");
}
