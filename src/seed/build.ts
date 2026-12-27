// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import type { CaseDocument, CaseFile, Reading } from "@/domain/types";
import type { AuditEntry } from "@/db/rows";
import { canAsk } from "@/domain/remedy";
import { checkReadings } from "@/extraction/extract";
import recorded from "@/extraction/recorded.json";
import { askSource } from "@/sources/ask-source";
import type { Paper } from "./papers";
import { CASES, type SeedCase } from "./world";

/** Builds the opening state of every file in memory, using the same rules the app uses. */

const PROMPTS: Record<string, string> = recorded.prompts;

const RECORDED: Record<string, unknown[]> = recorded.readings;

export const toDocument = (paper: Paper): CaseDocument => ({
  id: paper.key.replace("/", "-"),
  kind: paper.kind,
  title: paper.title,
  target: paper.target,
  body: paper.body,
  receivedOn: paper.receivedOn,
  requestId: null,
});

/**
 * What the model read in this document, each value checked against the page. The model ran once and its answers were
 * saved, so the demo is free and the same every time. A live version would call the model here and nowhere else.
 */
export function readPaper(paper: Paper): Reading[] {
  const document = toDocument(paper);
  const raw = RECORDED[paper.key];
  if (!raw) return [];
  return checkReadings(paper.kind, paper.body, { readings: raw }).map((reading, i) => ({
    ...reading,
    id: `${document.id}-r${i + 1}`,
    documentId: document.id,
    readBy: "ai",
    reader: `${recorded.model}, prompt ${PROMPTS[paper.key]}`,
  }));
}

export function buildCase(seed: SeedCase): { file: CaseFile; events: AuditEntry[] } {
  const file: CaseFile = {
    record: { id: seed.id, reason: seed.reason, receivedOn: seed.receivedOn, assignedTo: seed.assignedTo, subject: seed.subject, ...(seed.dueOn && { dueOn: seed.dueOn }) },
    documents: seed.papers.map(toDocument),
    readings: seed.papers.flatMap(readPaper),
    checks: [],
    reviews: [],
    resolutions: [],
    requests: [],
    escalations: [],
    proposedDeclines: [],
    decision: null,
  };
  const events: AuditEntry[] = [];
  const log = (on: string, time: string, actor: string, action: string, summary: string) =>
    events.push({ at: `${on}T${time}:00Z`, actor, action, caseId: seed.id, summary });

  log(seed.receivedOn, "14:02", "system", "received", `Received the application and ${seed.papers.length - 1} other documents.`);
  const refused = file.readings.filter((r) => !r.grounded).length;
  log(
    seed.receivedOn,
    "14:03",
    "system",
    "read",
    `Read ${file.readings.length} values from ${file.documents.length} documents (${recorded.model}).${refused ? ` ${refused} not confirmed, because the quoted text does not contain the value.` : ""}`,
  );

  const checkedOn = seed.checkedOn;
  if (checkedOn) {
    file.checks = evaluate(file, checkedOn).lines.filter(canAsk).map((line, i) => askSource(file, line, checkedOn, `${seed.id}-c${i + 1}`, null));
    const down = file.checks.filter((c) => c.outcome === "down").length;
    log(checkedOn, "15:10", "system", "checked", `Checked ${file.checks.length} sources.${down ? ` ${down} did not respond.` : ""}`);
  }

  const reviewedOn = checkedOn ? addDays(checkedOn, 1) : seed.receivedOn;
  file.reviews = evaluate(file, reviewedOn)
    .lines.filter((line) => line.state === "review" && !seed.leaveUnreviewed.includes(line.id))
    .map((line, i) => ({ id: `${seed.id}-v${i + 1}`, lineId: line.id, fingerprint: line.fingerprint, reviewedBy: seed.assignedTo, reviewedOn }));
  if (file.reviews.length > 0) {
    log(reviewedOn, "16:25", seed.assignedTo, "reviewed", `Reviewed ${file.reviews.length} items against their documents and source results.`);
  }
  return { file, events };
}

export const buildCases = () => CASES.map(buildCase);
