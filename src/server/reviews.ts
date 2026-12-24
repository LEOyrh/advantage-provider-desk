// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadSubjects } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn, longDate } from "@/domain/dates";
import { evaluate, problemOf } from "@/domain/evaluate";
import { isGroup } from "@/domain/policy";
import { questionOn } from "@/domain/remedy";
import { formLine, opensOn, signBy } from "@/domain/review";
import type { CaseFile, CaseRecord } from "@/domain/types";
import { takeAlong } from "./carry";
import type { Context } from "./commands";
import { tellNews } from "./notices";

/**
 * The full review. The monthly check opens it six months before the last one runs out. The provider reads what the plan
 * has, answers the questions again and signs. From there it is a file like any other: every source is asked again.
 */

/**
 * Opens the reviews that are due. Whoever has another file open waits until it is closed, and the next monthly check
 * opens theirs. Whoever calls this holds the desk and its files. Returns the new files by provider.
 */
export async function openReviews(tx: Db, ctx: Context): Promise<Map<string, string>> {
  const ws = ctx.workspaceId;
  const today = dayIn(ctx.now);
  const [subjects, memberships, files, people] = await Promise.all([loadSubjects(tx, ws), loadMemberships(tx, ws), loadFiles(tx, ws), loadPeople(tx, ws)]);
  const opened = new Map<string, string>();
  for (const { providerId, status, nextReviewOn } of memberships) {
    if (status !== "active" || !nextReviewOn || opensOn(nextReviewOn) > today) continue;
    const subject = subjects.get(providerId)!;
    const theirs = files.filter((file) => file.record.subject.id === providerId);
    // A medical group has a contract, and its people have the files.
    if (isGroup(subject) || theirs.some((file) => !file.decision)) continue;

    const last = lastReview(theirs);
    const record: CaseRecord = {
      id: `${providerId}-review-${today}`,
      reason: "recredentialing",
      receivedOn: today,
      assignedTo: last?.record.assignedTo ?? (subject.kind === "organization" ? "ike" : "nora"),
      subject,
      dueOn: nextReviewOn,
    };
    await insert(tx, "credential_case", [rows.caseRow(ws, record)]);
    // For an organization this is the officer who signed before, as long as nobody else has.
    await insert(tx, "person", [rows.personRow(ws, { id: record.id, name: people.find((p) => p.caseId === last?.record.id)?.name ?? subject.name, role: "applicant", caseId: record.id })]);
    const papers = last ? takeAlong(last, papersOf(last), record.id) : { documents: [], readings: [] };
    await insert(tx, "document", papers.documents.map((document) => rows.documentRow(ws, record.id, document)));
    await insert(tx, "reading", papers.readings.map((reading) => rows.readingRow(ws, record.id, reading)));

    const file = { ...EMPTY_FILE, record };
    const form = formLine(evaluate(file, today))!;
    const dueOn = signBy(today, nextReviewOn);
    const message = "Review your information, answer the questions and sign.";
    await insert(tx, "applicant_request", [rows.requestRow(ws, record.id, { id: randomUUID(), requirementId: form.requirement.id, target: null, message, sentBy: ctx.person.id, sentOn: today, dueOn, about: questionOn(file, form).map(problemOf) })]);
    const along = papers.documents.length > 0 ? ` ${papers.documents.length === 1 ? "One document was" : `${papers.documents.length} documents were`} carried over from the last file.` : "";
    await insert(tx, "audit_event", [
      rows.auditRow(ws, { at: ctx.now.toISOString(), actor: "system", action: "review_opened", caseId: record.id, summary: `Opened recredentialing. The current approval ends on ${longDate(nextReviewOn)}. Requested a signature by ${longDate(dueOn)}.${along}` }),
    ]);
    await tellNews(tx, ws, record.id, null, ctx.now);
    opened.set(providerId, record.id);
  }
  return opened;
}

const EMPTY_FILE = { documents: [], readings: [], checks: [], reviews: [], resolutions: [], requests: [], escalations: [], proposedDeclines: [], decision: null };

/** The last time all of it was looked at. A file the monthly check opened holds only what it found. */
export const lastReview = (files: CaseFile[]) => files.filter((file) => file.decision?.outcome === "approved" && file.record.reason !== "monitoring").at(-1) ?? null;

/** Without the form, which gets signed again, and without what is asked once in a lifetime. */
function papersOf(file: CaseFile) {
  const { lines } = evaluate(file, file.decision!.decidedOn);
  const form = lines.find((line) => line.requirement.shape === "statement")?.documents ?? [];
  return [...new Set(lines.filter((line) => line.requirement.only !== "initial").flatMap((line) => line.documents))].filter((doc) => !form.includes(doc));
}
