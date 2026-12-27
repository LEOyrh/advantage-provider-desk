// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import { loadFiles } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import type { Evaluation, Line } from "@/domain/evaluate/line";
import { awaitedOn, openRequest } from "@/domain/evaluate/requests";
import type { CaseDocument, CaseFile, DocumentKind } from "@/domain/types";
import { checkReadings, fieldsFor, promptVersion, type CheckedReading } from "@/extraction/extract";
import { textReader, type TextReader } from "@/extraction/text";
import { toDocument } from "@/seed/build";
import { madeUpPaper, type Copy } from "@/seed/made-up";
import type { Context, Result } from "./context";
import { must, onFile, openFile, type Desk } from "./unit-of-work";
import { mayCall } from "./scans";

/**
 * Papers on a file that somebody signed here. They send one, the AI reads it, and from there it is handled like any
 * other. The AI is asked while no transaction is open, because it can take seconds.
 */

/** A paper the file still needs, or one the plan has asked for. Each can be sent without waiting to be asked. */
export const wantsPaper = (file: CaseFile, line: Line) => line.state === "ask_applicant" || awaitedOn(file, line) !== null;

export interface Wanted {
  line: Line;
  /** What is wrong with the copy that has a mistake in it. */
  mistake: string;
  /** What to say when a letter can be sent in place of the usual document. */
  letter: string | null;
}

const LETTERS: Partial<Record<DocumentKind, string>> = {
  license_letter: "You can send a letter instead of the license. It has to say who operates the facility and that it meets the state's standards for a license.",
  federal_tort_letter: "You can send a letter instead of the policy. It has to say that the Federal Tort Claims Act covers the care you provide.",
};

/** The papers this applicant can send now. Empty for the sample files, which have their own. */
export const papersToSend = (file: CaseFile, state: Evaluation): Wanted[] =>
  state.lines.flatMap((line) => {
    const wrong = wantsPaper(file, line) && madeUpPaper(file.record.subject, line.requirement.id, line.target, "wrong", file.record.receivedOn);
    if (!wrong) return [];
    const letter = file.record.subject.kind === "organization" ? (LETTERS[wrong.paper.kind] ?? null) : null;
    return [{ line, mistake: wrong.mistake!, letter }];
  });

/** Puts one paper on the file, as an answer to the request if there is one. */
async function put({ tx, ws, today, file, log }: Desk, { requirement, target }: Line, copy: Copy): Promise<void> {
  const made = madeUpPaper(file.record.subject, requirement.id, target, copy, today);
  must(made, "This prototype has no sample document for that, and it does not accept uploads.");
  const document: CaseDocument = { ...toDocument(made.paper), id: `paper-${randomUUID()}`, receivedOn: today, requestId: openRequest(file, requirement.id, target)?.id ?? null };
  await insert(tx, "document", [rows.documentRow(ws, file.record.id, document)]);
  await log("sent", `Sent "${document.title}".`, { document: document.id });
}

export const sendPaper = (ctx: Context, caseId: string, requirementId: string, target: string | null, copy: Copy): Promise<Result> =>
  onFile(ctx, "send a document", caseId, ["applicant"], async (desk) => {
    openFile(desk.file);
    const line = desk.state.lines.find((l) => l.requirement.id === requirementId && l.target === target);
    must(line, "This item is not part of the file.");
    must(wantsPaper(desk.file, line), "This document was not requested.");
    await put(desk, line, copy);
    return "Sent. The credentialing team can see it now.";
  });

/** A right copy of everything that is still missing. */
export const sendAll = (ctx: Context, caseId: string): Promise<Result> =>
  onFile(ctx, "send documents", caseId, ["applicant"], async (desk) => {
    openFile(desk.file);
    const wanted = papersToSend(desk.file, desk.state);
    must(wanted.length > 0, "There are no more documents to send.");
    for (const { line } of wanted) await put(desk, line, "right");
    return `Sent ${wanted.length === 1 ? "one document" : `${wanted.length} documents`}. The credentialing team can see them now.`;
  });

/** Papers nobody has read yet. A letter has no values to copy. */
export const unreadPapers = (file: CaseFile) => file.documents.filter((doc) => fieldsFor(doc.kind).length > 0 && !file.readings.some((r) => r.documentId === doc.id));

export interface Outside {
  reader?: TextReader;
  openedFrom?: string | null;
}

/**
 * Has the AI read every paper on the file that nobody has read. Without an answer the paper stays as it is, and the line
 * says that a person has to read it.
 */
export async function readPapers(ctx: Context, caseId: string, { reader = textReader, openedFrom = null }: Outside = {}): Promise<Result> {
  const { role, caseId: own } = ctx.person;
  const theirs = role === "coordinator" || (role === "applicant" && own === caseId);
  const [found] = theirs ? await loadFiles(ctx.db, ctx.workspaceId, caseId) : [];
  const waiting = found && !found.decision ? unreadPapers(found) : [];
  const read = new Map<string, CheckedReading[]>();
  if (reader.ready()) {
    await Promise.all(
      waiting.map(async ({ id, kind, body }) => {
        try {
          if (await mayCall(ctx.db, ctx.workspaceId, openedFrom, reader.model)) read.set(id, checkReadings(kind, body, await reader.read(kind, body)));
        } catch (error) {
          console.error("The AI did not read a paper.", error instanceof Error ? error.message : error);
        }
      }),
    );
  }
  return onFile(ctx, "have a document read", caseId, ["applicant", "coordinator"], async ({ tx, ws, file, log }) => {
    openFile(file);
    // Someone else may have read it in the meantime.
    const now = unreadPapers(file);
    must(now.length > 0, "There are no more documents to read.");
    const done = now.filter((doc) => (read.get(doc.id) ?? []).length > 0);
    must(done.length > 0, "The AI did not respond, so a person has to read it.");
    for (const { id: documentId, kind, title } of done) {
      const readings = read.get(documentId)!;
      const readBy = `${reader.model}, prompt ${promptVersion(kind)}`;
      const made = readings.map((reading) => ({ ...reading, id: randomUUID(), documentId, readBy: "ai" as const, reader: readBy }));
      await insert(tx, "reading", made.map((reading) => rows.readingRow(ws, caseId, reading)));
      const refused = readings.filter((r) => !r.grounded).length;
      const values = `${readings.length} ${readings.length === 1 ? "value" : "values"}`;
      const unsure = refused ? ` ${refused} not confirmed, because the quoted text does not contain the value.` : "";
      const how = { document: documentId, model: reader.model, prompt: promptVersion(kind) };
      await log("read", `The AI read ${values} from "${title}".${unsure}`, how, "system");
    }
    return done.length === now.length ? "The AI read it. Compare the values with the document." : "The AI read some of the documents. A person has to read the others.";
  });
}
