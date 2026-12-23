// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db, Row } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadRuns, loadSubjects, type MonitoringResult } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { addDays, addMonths, dayIn, isDate } from "@/domain/dates";
import { NOT_THEIRS, needsVote, refuseDecision, type DecisionInput } from "@/domain/decide";
import { evaluate, openRequest, ownersOf, peopleWhoWorkedOn, wantedFields, type Evaluation, type Line } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { fits, hint, isList, label } from "@/domain/fields";
import { REVIEWERS, canAskColleague, canBeAsked, canExplain, canRequest, hasToStayOut } from "@/domain/remedy";
import { isGrounded } from "@/domain/ground";
import { monthlyQuestions, newToFile, readMonth, sayHit, type MonthlyQuestion } from "@/domain/monitor";
import { CLOCK, SOURCE_NAMES } from "@/domain/policy";
import { couldBeReal } from "@/domain/application";
import { hasSsn } from "@/domain/ssn";
import type { CaseFile, Escalation, Outcome, Person, Role, SourceAnswer, SourceCheck, Subject } from "@/domain/types";
import { askSource, canAsk, canAskAgain, readPaper, toDocument } from "@/seed/build";
import { CASES } from "@/seed/world";
import { ask } from "@/sources";
import { askRegistry, type RegistryReply } from "@/sources/registry";
import { noteLook } from "./access";
import { noteDecision } from "./invitations";
import { tell, tellNews } from "./notices";
import { holdOwner } from "./outbox";
import { LIMITS, mayAskRegistry, mayChange } from "./workspace";

/**
 * Everything a person can do. Each command checks the role, locks the file, evaluates it fresh, makes the change, writes
 * the log line and tells whoever has to know, all in one transaction. If any part fails, none of it happened.
 */

export interface Context {
  db: Db;
  workspaceId: string;
  person: Person;
  /** Demo time. */
  now: Date;
}

export type Result = { ok: true; message: string } | { ok: false; error: string };

/** A rule said no. The message is for the person using the app. */
class Refused extends Error {}
/** Not theirs to do, whatever they typed. This one goes into the log. */
class NotTheirs extends Refused {}
export function must<T>(value: T | null | undefined | false, message: string): asserts value is T {
  if (value === null || value === undefined || value === false) throw new Refused(message);
}

interface Desk {
  tx: Db;
  ws: string;
  today: string;
  file: CaseFile;
  state: Evaluation;
  log(action: string, summary: string, detail?: Row): Promise<void>;
}

/** By now the change is undone, so the line about a refusal is written on its own. */
async function attempt(ctx: Context, tried: string, caseId: string | null, work: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await work() };
  } catch (error) {
    if (error instanceof NotTheirs) await noteLook(ctx, "refused", caseId, `Tried to ${tried} and was told: "${error.message}"`);
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

const FULL = `This desk has had ${LIMITS.changes} changes, and that is the most it can.`;

type Change = Pick<Desk, "tx" | "log">;

/**
 * For work that is about the desk and not yet about a file, and has to wait for something slow. The waiting happens
 * outside the transaction. What it leads to, and its log line, go in together through `change`.
 */
export function onDesk(ctx: Context, tried: string, roles: Role[], work: (change: (write: (desk: Change) => Promise<string>) => Promise<string>) => Promise<string>): Promise<Result> {
  return attempt(ctx, tried, null, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role cannot do this.");
    // Asked now as well, so nobody pays for an answer that could not be kept.
    must(await mayChange(ctx.db, ctx.workspaceId), FULL);
    return work((write) =>
      ctx.db.transaction(async (tx) => {
        await holdOwner(tx, ctx.workspaceId);
        await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ctx.workspaceId]);
        must(await mayChange(tx, ctx.workspaceId), FULL);
        let logged = 0;
        const message = await write({
          tx,
          log: async (action, summary, detail) => {
            logged += 1;
            await insert(tx, "audit_event", [rows.auditRow(ctx.workspaceId, { at: ctx.now.toISOString(), actor: ctx.person.id, action, caseId: null, summary, detail })]);
          },
        });
        if (logged === 0) throw new Error("A change was made without a log line.");
        return message;
      }),
    );
  });
}

export function onFile(ctx: Context, tried: string, caseId: string, roles: Role[], work: (desk: Desk) => Promise<string>): Promise<Result> {
  return attempt(ctx, tried, caseId, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role cannot do this.");
    if (ctx.person.role === "applicant" && ctx.person.caseId !== caseId) throw new NotTheirs("You can only open your own file.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      await holdOwner(tx, ws);
      const found = await tx.query("select id from credentialing.credential_case where workspace_id = $1 and id = $2 for no key update", [ws, caseId]);
      must(found.length === 1, "This file does not exist.");
      must(await mayChange(tx, ws), FULL);
      const [file] = await loadFiles(tx, ws, caseId);
      const today = dayIn(ctx.now);
      const state = evaluate(file, today);
      let logged = 0;
      const message = await work({
        tx,
        ws,
        today,
        file,
        state,
        log: async (action, summary, detail) => {
          logged += 1;
          await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action, caseId, summary, detail })]);
        },
      });
      if (logged === 0) throw new Error("A change was made without a log line.");
      await tellNews(tx, ws, caseId, { file, state }, ctx.now);
      return message;
    });
  });
}

export const openFile = (file: CaseFile) => must(!file.decision, "This file is decided and closed.");

function lineOf(state: Evaluation, lineId: string): Line {
  const line = state.lines.find((l) => l.id === lineId);
  must(line, "This line is not part of the file.");
  return line;
}

const nameOf = (line: Line) => (line.targetName ? `${line.requirement.title}, ${line.targetName}` : line.requirement.title);

/** They record that they compared a Social Security number, not the number itself. */
export function noSsn(text: string): string {
  const clean = text.trim();
  must(!hasSsn(clean), "Leave out the Social Security number. Say that you compared it, not what it is.");
  return clean;
}

function safeText(text: string, atLeast: number, what: string): string {
  const clean = noSsn(text);
  // Counted the way the database counts, where one emoji is one character.
  must([...clean].length >= atLeast, `${what} needs a full sentence.`);
  return clean;
}

export const COORDINATOR: Role[] = ["coordinator"];

/**
 * The other sources are simulated, and nothing may be made up about a real person. So a number that could belong to one
 * goes to the real registry and nowhere else. The registry is asked before the file is locked, because it can be slow.
 */
async function askForReal(ctx: Context, caseId: string, lineId: string | null): Promise<RegistryReply | "too often" | null> {
  if (!COORDINATOR.includes(ctx.person.role)) return null;
  const [row] = await ctx.db.query<{ npi: string }>(
    "select p.npi from credentialing.credential_case c join credentialing.provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id where c.workspace_id = $1 and c.id = $2",
    [ctx.workspaceId, caseId],
  );
  if (!row || !couldBeReal(row.npi)) return null;
  const [file] = await loadFiles(ctx.db, ctx.workspaceId, caseId);
  const line = evaluate(file, dayIn(ctx.now)).lines.find((l) => l.source === "nppes");
  const wanted = line && !file.decision && (lineId === null ? canAsk(line) : line.id === lineId && (canAsk(line) || canAskAgain(line)));
  if (!wanted) return null;
  return (await mayAskRegistry(ctx.db, ctx.workspaceId)) ? askRegistry(row.npi) : "too often";
}

export const runChecks = async (ctx: Context, caseId: string, lineId: string | null) => {
  const registry = await askForReal(ctx, caseId, lineId);
  return onFile(ctx, "ask the sources", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const real = couldBeReal(file.record.subject.npi);
    const asked = lineId === null ? state.lines.filter(canAsk) : state.lines.filter((line) => line.id === lineId && (canAsk(line) || canAskAgain(line)));
    must(asked.length > 0, "There is nothing to ask right now.");
    const lines = real ? asked.filter((line) => line.source === "nppes") : asked;
    must(lines.length > 0, "This NPI number can belong to a real person. The other sources are simulated in this demo, so they are not asked about real people.");
    must(registry !== "too often", `This desk has asked the registry ${LIMITS.lookups} times, and that is the most it can.`);
    must(!real || registry, "The file changed just now, so nobody was asked. Try again.");
    const checks = lines.map((line): SourceCheck => {
      if (!real) return askSource(file, line, today, randomUUID(), ctx.person.id);
      const answered = registry !== "too often" && registry?.outcome === "answered" ? registry.answer : null;
      return { id: randomUUID(), requirementId: line.requirement.id, target: line.target, source: "nppes", outcome: answered ? "answered" : "down", answer: answered, checkedOn: today, method: "automatic", reference: null, checkedBy: ctx.person.id };
    });
    await insert(tx, "source_check", checks.map((check) => rows.checkRow(ws, caseId, check)));
    const down = checks.filter((check) => check.outcome === "down").map((check) => SOURCE_NAMES[check.source]);
    const summary =
      checks.length === 1
        ? `Asked for "${nameOf(lines[0])}". Source: ${SOURCE_NAMES[checks[0].source]}. ${down.length ? "No answer." : "It answered."}`
        : `Asked ${checks.length} sources.${down.length ? ` No answer from: ${down.join(", ")}.` : " All answered."}`;
    await log("checked", summary, { checks: checks.map((check) => ({ id: check.id, source: check.source, outcome: check.outcome })) });
    return down.length ? `${down.join(", ")} did not answer. Try again, or check by hand.` : checks.length === 1 ? "The source answered." : `${checks.length} sources answered.`;
  });
};

export interface HandCheck {
  /** Whose record it is, as the source has it. Copied from the source, so a different name shows. */
  name: string;
  number: string;
  status: string;
  expires: string;
  reference: string;
}

/**
 * A person phoned or looked it up themselves, and says how. It counts once a second person has done the same and wrote
 * down the same. Until then nobody is shown what the first one wrote.
 */
export const checkByHand = (ctx: Context, caseId: string, lineId: string, input: HandCheck) =>
  onFile(ctx, "check a line by hand", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    const { source } = line;
    must(source, "This line has no source to check.");
    must(canAsk(line) || line.state === "confirm", "This line is not waiting for a source.");
    must(line.state !== "confirm" || line.repeat || line.check!.checkedBy !== ctx.person.id, "You did this check. Someone else has to repeat it.");
    must(line.requirement.shape === "credential", "This source has to be asked directly.");
    const answer: SourceAnswer = {
      found: true,
      name: noSsn(input.name),
      number: noSsn(input.number) || undefined,
      status: noSsn(input.status),
      expires: input.expires || undefined,
    };
    must(answer.name, "Write the name on the record.");
    must(answer.status, "Say what status the source gave.");
    must(!answer.expires || isDate(answer.expires), "Write the end date as 2027-06-30.");
    const check: SourceCheck = {
      id: randomUUID(),
      requirementId: line.requirement.id,
      target: line.target,
      source,
      outcome: "answered",
      answer,
      checkedOn: today,
      method: "by_hand",
      reference: safeText(input.reference, 10, "How you checked"),
      checkedBy: ctx.person.id,
    };
    await insert(tx, "source_check", [rows.checkRow(ws, caseId, check)]);
    const after = evaluate({ ...file, checks: [...file.checks, check] }, today).lines.find((l) => l.id === lineId)!;
    await log("checked_by_hand", `Checked "${nameOf(line)}" by hand. Source: ${SOURCE_NAMES[source]}. ${after.hidden ? "How stays hidden until someone else has done the same check." : `How: ${check.reference}`}`, { check: check.id });
    if (after.state !== "confirm") return "Recorded. Both checks say the same.";
    return after.repeat ? "Recorded. The two checks do not say the same." : "Recorded, with your name on it. Now someone else has to do the same check.";
  });

/** A person reads a value the AI missed or got wrong. The first reading stays on file. */
export const readByHand = (ctx: Context, caseId: string, input: { documentId: string; field: string; value: string; quote: string }) =>
  onFile(ctx, "correct a reading", caseId, COORDINATOR, async ({ tx, ws, file, state, log }) => {
    openFile(file);
    const document = file.documents.find((d) => d.id === input.documentId);
    must(document, "That document is not in this file.");
    const line = state.lines.find((l) => l.documents.some((d) => d.id === document.id) && wantedFields(l.requirement, document).includes(input.field));
    must(line, "That value does not belong to this document.");
    must(!isList(input.field), "Lists are corrected by asking for a new document.");
    must(!file.readings.some((r) => r.documentId === document.id && r.reader === caseId), "The applicant typed and signed this, so there is nothing to read again.");
    const reading = { value: noSsn(input.value), quote: noSsn(input.quote) };
    must(fits(input.field, reading), `That does not look like the ${label(input.field)}. ${hint(input.field)}`);
    must(isGrounded(document.body, reading), "Those words are not in the document, or they do not show this value. Copy them exactly.");
    const before = file.readings.filter((r) => r.documentId === document.id && r.field === input.field).at(-1);
    await insert(tx, "reading", [
      rows.readingRow(ws, caseId, { id: randomUUID(), documentId: document.id, field: input.field, ...reading, readBy: "person", reader: ctx.person.id, grounded: true }),
    ]);
    await log("corrected", `Read the ${label(input.field)} on "${document.title}" by hand: ${reading.value}`, { document: document.id, before: before?.value ?? null, after: reading.value });
    return "Saved. The AI's reading stays on file next to yours.";
  });

export const reviewLine = (ctx: Context, caseId: string, lineId: string, fingerprint: string) =>
  onFile(ctx, "review a line", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    must(line.fingerprint === fingerprint, "The evidence changed while you were looking. Read it again.");
    must(line.state === "review", "This line is not ready for review.");
    await insert(tx, "line_review", [rows.reviewRow(ws, caseId, { id: randomUUID(), lineId, fingerprint, reviewedBy: ctx.person.id, reviewedOn: today })]);
    await log("reviewed", `Reviewed "${nameOf(line)}".`, { line: lineId, fingerprint });
    return `${nameOf(line)} is reviewed.`;
  });

export interface Settlement {
  findingId: string;
  fingerprint: string;
  outcome: Outcome;
  reason: string;
  identityCheck: string;
}

const SETTLED_AS: Record<Outcome, string> = {
  explained: "explained",
  not_the_same_person: "not the same person",
  same_person: "the same person",
  accepted_alternative: "accepted",
  for_committee: "left for the committee",
};

export const settleFinding = (ctx: Context, caseId: string, input: Settlement) =>
  onFile(ctx, "settle a problem", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const finding = state.findings.find((f) => f.id === input.findingId);
    must(finding, "This problem is no longer on the file.");
    must(finding.fingerprint === input.fingerprint, "The evidence changed while you were looking. Read it again.");
    must(!finding.resolution, "Someone already settled this.");
    must(finding.settledBy.includes(input.outcome), "This problem cannot be settled that way.");
    const line = lineOf(state, finding.lineId);
    must(!line.escalation, "A colleague was asked about this line. Wait for the answer, or take the question back.");
    const reason = safeText(input.reason, 15, "The reason");
    const identityCheck = finding.kind === "possible_match" ? safeText(input.identityCheck, 10, "How you compared the number") : null;
    await insert(tx, "resolution", [
      rows.resolutionRow(ws, caseId, {
        id: randomUUID(),
        findingId: finding.id,
        fingerprint: finding.fingerprint,
        outcome: input.outcome,
        reason,
        identityCheck,
        resolvedBy: ctx.person.id,
        resolvedOn: today,
      }),
    ]);
    await log("settled", `"${finding.title}": ${SETTLED_AS[input.outcome]}.${line.requirement.restricted ? "" : ` ${reason}`}`, { finding: finding.id, outcome: input.outcome, evidence: finding.detail, identityCheck });
    return "Settled, with your name and reason on it.";
  });

export const askApplicant = (ctx: Context, caseId: string, lineIds: string[], message: string) =>
  onFile(ctx, "ask the applicant for something", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const lines = [...new Set(lineIds)].map((id) => lineOf(state, id));
    must(lines.length > 0, "Choose what to ask for.");
    must(lines.every((line) => canRequest(line, file)), "One of these was already asked for, or is not something the applicant can send.");
    const text = safeText(message, 15, "The message");
    const dueOn = addDays(today, 14);
    await insert(
      tx,
      "applicant_request",
      lines.map((line) => rows.requestRow(ws, caseId, { id: randomUUID(), requirementId: line.requirement.id, target: line.target, message: text, sentBy: ctx.person.id, sentOn: today, dueOn })),
    );
    await log("asked_applicant", `Asked the applicant about ${lines.map((line) => `"${nameOf(line)}"`).join(", ")}.`, { lines: lines.map((line) => line.id), message: text, dueOn });
    return "Sent. The applicant can see it now.";
  });

/** Compliance reads the log, and may not see what the Data Bank says. */
const inTheLog = (line: Line, words: string) => (line.requirement.restricted ? "." : `: ${words}`);

/** The usual steps did not help, or it takes someone who knows more. One named person gets the question, and a day to answer by. */
export const askColleague = (ctx: Context, caseId: string, lineId: string, input: { to: string; question: string }) =>
  onFile(ctx, "ask a colleague", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    must(!line.escalation, "A colleague was already asked about this line.");
    must(canAskColleague(line), "This line is finished, so there is nothing to ask.");
    const people = await loadPeople(tx, ws);
    const to = people.find((p) => p.id === input.to);
    must(to, "Choose someone from the list.");
    must(canBeAsked(to, ctx.person, line), "This person cannot be asked about this line.");
    must(!hasToStayOut(to, file, people), "One medical director has to stay out of this file, to check a decline if it comes to that. Ask someone else.");
    const question = safeText(input.question, 15, "The question");
    must(question.length <= 500, "Keep the question under 500 characters.");
    const asked: Escalation = { id: randomUUID(), lineId, to: to.id, question, askedBy: ctx.person.id, askedOn: today, dueOn: addDays(today, CLOCK.colleague), reply: null };
    await insert(tx, "escalation", [rows.escalationRow(ws, caseId, asked)]);
    await log("asked_colleague", `Asked ${to.name} about "${nameOf(line)}"${inTheLog(line, question)}`, { line: lineId, escalation: asked.id, dueOn: asked.dueOn });
    return `${to.name} has until ${asked.dueOn} to answer.`;
  });

const openQuestion = (file: CaseFile, id: string): Escalation => {
  const asked = file.escalations.find((e) => e.id === id);
  must(asked, "This question is not on the file.");
  must(!asked.reply, "This question is closed.");
  return asked;
};

/** Advice, with a name on it. What it means for the line is still the coordinator's to say. */
export const answerColleague = (ctx: Context, caseId: string, escalationId: string, answer: string) =>
  onFile(ctx, "answer a question about a file", caseId, ["coordinator", "medical_director", "compliance"], async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const asked = openQuestion(file, escalationId);
    if (asked.to !== ctx.person.id) throw new NotTheirs("Only the person who was asked can answer.");
    const says = safeText(answer, 15, "The answer");
    must(says.length <= 1000, "Keep the answer under 1,000 characters.");
    await insert(tx, "escalation_reply", [rows.replyRow(ws, caseId, asked.id, { kind: "answered", says, by: ctx.person.id, on: today })]);
    const line = lineOf(state, asked.lineId);
    await log("colleague_answered", `Answered the question about "${nameOf(line)}"${inTheLog(line, says)}`, { line: asked.lineId, escalation: asked.id });
    return "Sent. The coordinator goes on from here.";
  });

export const takeBackQuestion = (ctx: Context, caseId: string, escalationId: string) =>
  onFile(ctx, "take back a question", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const asked = openQuestion(file, escalationId);
    await insert(tx, "escalation_reply", [rows.replyRow(ws, caseId, asked.id, { kind: "taken_back", says: null, by: ctx.person.id, on: today })]);
    await log("question_taken_back", `Took back the question about "${nameOf(lineOf(state, asked.lineId))}".`, { line: asked.lineId, escalation: asked.id });
    return "Taken back.";
  });

/** The applicant answers a request. In the demo the document is one of the samples kept back for this. */
export const sendDocument = (ctx: Context, caseId: string, requirementId: string, target: string | null) =>
  onFile(ctx, "send a document", caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    openFile(file);
    const request = openRequest(file, requirementId, target);
    must(request, "Nobody is waiting for this.");
    const held = CASES.find((c) => c.id === caseId)?.held.find((h) => h.requirementId === requirementId && h.target === target);
    must(held, "There is no sample document for this one.");
    const document = { ...toDocument(held.paper), receivedOn: today, requestId: request.id };
    must(!file.documents.some((d) => d.id === document.id), "You already sent this.");
    const readings = readPaper(held.paper);
    await insert(tx, "document", [rows.documentRow(ws, caseId, document)]);
    await insert(tx, "reading", readings.map((reading) => rows.readingRow(ws, caseId, reading)));
    await log("sent", `Sent "${document.title}".${readings.length ? ` The AI read ${readings.length} values from it.` : ""}`, { document: document.id });
    return "Sent. The credentialing team can see it now.";
  });

/** The applicant explains something in their own words. It is what they say, so a person still has to weigh it. */
export const writeLetter = (ctx: Context, caseId: string, requirementId: string, target: string | null, text: string) =>
  onFile(ctx, "write a letter", caseId, ["applicant"], async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const request = openRequest(file, requirementId, target);
    must(request, "Nobody is waiting for this.");
    const line = state.lines.find((l) => l.requirement.id === requirementId && l.target === target);
    must(line, "This line is not part of the file.");
    must(canExplain(line), "A letter cannot take the place of this document.");
    const body = safeText(text, 30, "Your letter");
    must(body.length <= 2000, "Keep the letter under 2,000 characters.");
    const id = `letter-${request.id}`;
    await insert(tx, "document", [rows.documentRow(ws, caseId, { id, kind: "explanation", title: "Letter from the applicant", target: line.id, body: `${body}\n\n${ctx.person.name}`, receivedOn: today, requestId: request.id })]);
    await log("sent", 'Sent "Letter from the applicant".', { document: id, line: line.id });
    return "Sent. The credentialing team can see it now.";
  });

export interface Signature extends DecisionInput {
  /** Hash of all the evidence on the page the person is signing. */
  fingerprint: string;
}

export const decide = (ctx: Context, caseId: string, input: Signature) =>
  onFile(ctx, "decide the file", caseId, ["medical_director", "committee_chair"], async ({ tx, ws, today, file, state, log }) => {
    const refusal = refuseDecision(state, input, ctx.person, peopleWhoWorkedOn(file), await loadPeople(tx, ws));
    if (refusal && (Object.values(NOT_THEIRS) as string[]).includes(refusal)) throw new NotTheirs(refusal);
    must(!refusal, refusal ?? "");
    const reason = safeText(input.reason, 15, "The reason");
    const approved = input.outcome === "approved";
    const committee = needsVote(state, input.outcome);
    const evidence = evidenceRecord(file, state);
    const hash = evidenceHash(evidence);
    must(input.fingerprint === hash, "The evidence changed while you were looking. Reload the page and read it again.");
    await insert(tx, "decision", [
      {
        workspace_id: ws,
        case_id: caseId,
        outcome: input.outcome,
        route: committee ? "committee" : "medical_director",
        decided_by: ctx.person.id,
        decided_on: today,
        reason,
        grounds: approved ? null : input.grounds,
        review_in_months: approved ? input.reviewInMonths : null,
        votes_for: committee ? input.votesFor : null,
        votes_against: committee ? input.votesAgainst : null,
        no_conflicts: input.noConflicts,
        fairness_reviewer: approved ? null : input.fairnessReviewer,
        evidence_hash: hash,
        evidence,
      },
    ]);
    const { subject, reason: why } = file.record;
    const providerId = subject.id;
    if (approved) {
      // A file the monthly check opened looks at one finding. It can bring the full review forward, never push it back.
      await tx.query(
        `insert into credentialing.membership as m (workspace_id, provider_id, status, since, next_review_on) values ($1, $2, 'active', $3::date, $4::date)
         on conflict (workspace_id, provider_id) do update
           set status = 'active', ended_on = null, next_review_on = case when $5::boolean then least(m.next_review_on, excluded.next_review_on) else excluded.next_review_on end`,
        [ws, providerId, today, addMonths(today, input.reviewInMonths!), why === "monitoring"],
      );
      // Owners the form added were checked with the rest. From now on they are in the profile, and in the monthly check.
      const known = subject.kind === "organization" ? subject.owners : [];
      const added = ownersOf(file).filter((o) => !known.some((k) => k.id === o.id));
      await insert(tx, "owner", added.map((o) => ({ workspace_id: ws, provider_id: providerId, id: o.id, name: o.name, share: o.share })));
    } else {
      await tx.query(
        "update credentialing.membership set status = 'ended', ended_on = $3::date where workspace_id = $1 and provider_id = $2 and status = 'active'",
        [ws, providerId, today],
      );
    }
    await noteDecision(tx, ws, subject.npi);
    await log("decided", `${approved ? "Approved" : "Declined"} ${subject.name}. ${reason}`, {
      evidenceHash: hash,
      votes: committee ? [input.votesFor, input.votesAgainst] : null,
      noticeDueOn: approved ? null : addDays(today, CLOCK.denialNotice),
    });
    return approved ? "Approved and signed." : `Declined and signed. The written notice is due by ${addDays(today, CLOCK.denialNotice)}.`;
  });

/** Data Bank results are hidden until someone with a reason to see them opens one, and each opening is logged. */
export const openRestricted = async (ctx: Context, caseId: string, lineId: string): Promise<{ result: Result; answer: SourceAnswer | null }> => {
  let answer: SourceAnswer | null = null;
  const result = await onFile(ctx, "open a Data Bank result", caseId, REVIEWERS, async ({ state, log }) => {
    const line = lineOf(state, lineId);
    const { check } = line;
    must(check?.answer, "There is no result to open.");
    must(line.requirement.restricted, "This result is already on the page.");
    answer = check.answer;
    await log("opened_restricted", `Opened the ${SOURCE_NAMES[check.source]} result.`, { check: check.id });
    return "Opened. This was logged.";
  });
  return { result, answer: result.ok ? answer : null };
};

interface Look {
  subject: Subject;
  /** Their files, open and closed. */
  theirs: CaseFile[];
  questions: MonthlyQuestion[];
  people: Person[];
  /** What made us ask, for the log. */
  because: "the monthly check" | "a new roster";
}

/**
 * Asks about a provider between two full reviews. Anything new goes onto the file that is open, or opens one. Whoever
 * calls this holds the desk and its files.
 */
export async function takeIn(tx: Db, ctx: Context, { subject, theirs, questions, people, because }: Look): Promise<MonitoringResult> {
  const ws = ctx.workspaceId;
  const today = dayIn(ctx.now);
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
      checkedBy: ctx.person.id,
    };
  });
  const { fresh, cleared } = readMonth(subject, checks, theirs, today);
  const found = [...new Set(fresh.map((hit) => hit.check))];
  const open = theirs.find((f) => !f.decision);

  // Two files on one day is rare, and possible when the first one is decided at once.
  const taken = theirs.filter((f) => f.record.id.startsWith(`${subject.id}-${today}`)).length;
  const caseId = open?.record.id ?? `${subject.id}-${today}${taken > 0 ? `-${taken + 1}` : ""}`;
  const add = open ? newToFile(found, evaluate(open, today)) : found;
  if (add.length > 0) {
    if (!open) await insert(tx, "credential_case", [rows.caseRow(ws, { id: caseId, reason: "monitoring", receivedOn: today, assignedTo: "nora", subject })]);
    await insert(tx, "source_check", add.map((check) => rows.checkRow(ws, caseId, check)));
    const what = fresh.filter((hit) => add.includes(hit.check)).map(sayHit).join(" ");
    const Because = because[0].toUpperCase() + because.slice(1);
    await insert(tx, "audit_event", [
      rows.auditRow(ws, { at: ctx.now.toISOString(), actor: "system", action: "found", caseId, summary: `${open ? `${Because} added to this file` : `Opened a file because of ${because}`}: ${what}` }),
    ]);
    const told = new Set([open?.record.assignedTo ?? "nora", ...people.filter((p) => ["compliance", "medical_director"].includes(p.role)).map((p) => p.id)]);
    await tell(tx, ws, [...told].map((to) => ({ to, kind: "found", caseId, about: `${caseId} ${today}`, says: `${Because} found something new about ${subject.name}.` })), ctx.now);
  }
  return { providerId: subject.id, asked: checks.length, hits: fresh.map(sayHit), knownHits: cleared.map(sayHit), caseId: fresh.length > 0 ? caseId : null };
}

/**
 * Asks the monthly lists and boards about everyone in the network. Anything new goes onto the provider's open file, or
 * opens one. It holds every open file until it is done, so nobody can sign a file while a suspension is on its way in.
 */
export const runMonthly = (ctx: Context) =>
  attempt(ctx, "run the monthly check", null, async () => {
    if (!["coordinator", "compliance"].includes(ctx.person.role)) throw new NotTheirs("Your role cannot do this.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      const today = dayIn(ctx.now);
      await holdOwner(tx, ws);
      await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ws]);
      await tx.query("select id from credentialing.credential_case where workspace_id = $1 order by id for no key update", [ws]);
      const [subjects, memberships, files, runs, people] = await Promise.all([loadSubjects(tx, ws), loadMemberships(tx, ws), loadFiles(tx, ws), loadRuns(tx, ws), loadPeople(tx, ws)]);
      must(!runs.some((run) => run.ranOn === today), "This already ran today.");

      const results: MonitoringResult[] = [];
      for (const member of memberships.filter((m) => m.status === "active")) {
        const subject = subjects.get(member.providerId)!;
        const theirs = files.filter((f) => f.record.subject.id === subject.id);
        const review = theirs.filter((f) => f.decision?.outcome === "approved" && f.record.reason !== "monitoring").at(-1) ?? null;
        results.push(await takeIn(tx, ctx, { subject, theirs, people, questions: monthlyQuestions(subject, review && evaluate(review, today)), because: "the monthly check" }));
      }

      const questions = results.reduce((sum, r) => sum + r.asked, 0);
      const flagged = results.filter((r) => r.hits.length > 0).length;
      await insert(tx, "monitoring_run", [{ workspace_id: ws, id: randomUUID(), ran_on: today, ran_by: ctx.person.id, providers: results.length, questions, results }]);
      const summary = `Asked ${questions} questions about ${results.length} providers. ${flagged === 0 ? "Nothing new." : `${flagged} ${flagged === 1 ? "needs" : "need"} a look.`}`;
      await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action: "monitored", caseId: null, summary })]);
      return summary;
    });
  });
