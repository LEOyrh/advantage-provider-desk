// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db, Row } from "@/db/client";
import { loadFiles, loadMemberships, loadPeople, loadRuns, loadSubjects, type MonitoringResult } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { addDays, addMonths, dayIn, isDate } from "@/domain/dates";
import { NOT_THEIRS, needsVote, refuseDecision, type DecisionInput } from "@/domain/decide";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { fits, hint, isList, label } from "@/domain/fields";
import { waitingDecline } from "@/domain/second-review";
import {
  REVIEWERS, canAsk, canAskAgain, canAskColleague, canBeAsked, canRequest, hasPage, hasToStayOut, questionOn, takesLetter,
} from "@/domain/remedy";
import { isGrounded } from "@/domain/ground";
import { lastReview, monthlyQuestions } from "@/domain/monitor";
import { CLOCK, NO_RECORD, SOURCE_NAMES, requirementOf } from "@/domain/policy";
import { couldBeReal } from "@/domain/application";
import { targetNameOf } from "@/domain/evaluate/evaluate-line";
import type { Evaluation, Line } from "@/domain/evaluate/line";
import { wantedFields } from "@/domain/evaluate/readings";
import { openRequest, problemOf, requestFor } from "@/domain/evaluate/requests";
import { ownership } from "@/domain/evaluate/signed-form";
import { hasSsn } from "@/domain/ssn";
import type { CaseFile, Escalation, Grounds, Organization, Outcome, Owner, Person, ProposedDecline, Role, SourceAnswer, SourceCheck } from "@/domain/types";
import { readPaper, toDocument } from "@/seed/build";
import { CASES } from "@/seed/world";
import { askSource } from "@/sources/ask-source";
import { askRegistry, askRegistryForOrganization, type OrganizationReply, type RegistryReply } from "@/sources/registry";
import { noteLook } from "./access";
import { bringUpToDate } from "./feed";
import { noteDecision } from "./invitations";
import { endLapsed } from "./lapses";
import { tellNews } from "./notices";
import { holdFiles, holdOwner } from "./outbox";
import { openReviews } from "./reviews";
import { screenWhereTheyWork, takeIn } from "./screening";
import { FULL, LIMITS, mayAskRegistry, mayChange } from "./workspace";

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

/** Stops when a rule says no. Whoever tried something that is not theirs to do is also written down in the log. */
export function mustBeTheirs(refusal: string | null): void {
  if (refusal && (Object.values(NOT_THEIRS) as string[]).includes(refusal)) throw new NotTheirs(refusal);
  must(!refusal, refusal ?? "");
}

export interface Desk {
  tx: Db;
  ws: string;
  today: string;
  file: CaseFile;
  state: Evaluation;
  /** `actor` is only for what the app did by itself. */
  log(action: string, summary: string, detail?: Row, actor?: "system"): Promise<void>;
}

/** By now the change is undone, so the line about a refusal is written on its own. */
async function attempt(ctx: Context, tried: string, caseId: string | null, work: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await work() };
  } catch (error) {
    if (error instanceof NotTheirs) await noteLook(ctx, "refused", caseId, `Tried to ${tried} and was refused. Message: "${error.message}"`);
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

type Change = Pick<Desk, "tx" | "log">;

/**
 * For work that is about the desk and not yet about a file, and has to wait for something slow. The waiting happens
 * outside the transaction. What it leads to, and its log line, go in together through `change`.
 */
export function onDesk(ctx: Context, tried: string, roles: Role[], work: (change: (write: (desk: Change) => Promise<string>) => Promise<string>) => Promise<string>): Promise<Result> {
  return attempt(ctx, tried, null, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role does not have permission to do this.");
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

/** `all` is for a change that can reach other files. It takes them in the same order as the monthly check, so that the two never wait for each other. */
export function onFile(ctx: Context, tried: string, caseId: string, roles: Role[], work: (desk: Desk) => Promise<string>, hold: "this file" | "all" = "this file"): Promise<Result> {
  return attempt(ctx, tried, caseId, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role does not have permission to do this.");
    if (ctx.person.role === "applicant" && ctx.person.caseId !== caseId) throw new NotTheirs("You can only open your own file.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      await holdOwner(tx, ws);
      if (hold === "all") await holdFiles(tx, ws);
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
        log: async (action, summary, detail, actor) => {
          logged += 1;
          await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: actor ?? ctx.person.id, action, caseId, summary, detail })]);
        },
      });
      if (logged === 0) throw new Error("A change was made without a log line.");
      await tellNews(tx, ws, caseId, { file, state }, ctx.now);
      // On every file. One about a hospital that is still applying can say something about a doctor who is in the network.
      await bringUpToDate(tx, ws, ctx.now, caseId);
      return message;
    });
  });
}

export const openFile = (file: CaseFile) => must(!file.decision, "This file is closed because a decision has been made.");

function lineOf(state: Evaluation, lineId: string): Line {
  const line = state.lines.find((l) => l.id === lineId);
  must(line, "This item is not part of the file.");
  return line;
}

/** What a question is about. A newer form may have taken the item off the file since, and the question still has to be closed. */
type Asked = Pick<Line, "requirement" | "targetName">;
const askedAbout = (file: CaseFile, state: Evaluation, { lineId }: Escalation): Asked =>
  state.lines.find((line) => line.id === lineId) ?? { requirement: requirementOf(lineId), targetName: targetNameOf(file, lineId) };

const nameOf = (line: Asked) => (line.targetName ? `${line.requirement.title}, ${line.targetName}` : line.requirement.title);

/** They record that they compared a Social Security number, not the number itself. */
export function noSsn(text: string): string {
  const clean = text.trim();
  must(!hasSsn(clean), "Leave out the Social Security number. Record only that you compared it.");
  return clean;
}

export function safeText(text: string, atLeast: number, what: string): string {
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
async function askForReal(ctx: Context, caseId: string, lineId: string | null): Promise<RegistryReply | OrganizationReply | "too often" | null> {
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
  if (!(await mayAskRegistry(ctx.db, ctx.workspaceId))) return "too often";
  return file.record.subject.kind === "organization" ? askRegistryForOrganization(row.npi) : askRegistry(row.npi);
}

/** What the registry said, for the file. A number that belongs to the other kind of applicant is not a record of this one. */
function answerOf(reply: RegistryReply | OrganizationReply): SourceAnswer | null {
  if (reply.outcome === "answered") return reply.answer;
  return reply.outcome === "down" ? null : { found: false, detail: `The registry has this number for ${reply.outcome === "person" ? "a person" : "an organization"}.` };
}

export const runChecks = async (ctx: Context, caseId: string, lineId: string | null) => {
  const registry = await askForReal(ctx, caseId, lineId);
  return onFile(ctx, "check the sources", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const real = couldBeReal(file.record.subject.npi);
    const asked = lineId === null ? state.lines.filter(canAsk) : state.lines.filter((line) => line.id === lineId && (canAsk(line) || canAskAgain(line)));
    must(asked.length > 0, "There are no sources to check right now.");
    const lines = real ? asked.filter((line) => line.source === "nppes") : asked;
    must(lines.length > 0, "This NPI number can belong to a real person. The other sources in this demo are simulated, so real people are not checked against them.");
    must(registry !== "too often", `This workspace has reached its limit of ${LIMITS.lookups} registry lookups.`);
    must(!real || registry, "The file changed a moment ago, so no sources were checked. Try again.");
    const checks = lines.map((line): SourceCheck => {
      if (!real) return askSource(file, line, today, randomUUID(), ctx.person.id);
      const answered = registry && registry !== "too often" ? answerOf(registry) : null;
      return { id: randomUUID(), requirementId: line.requirement.id, target: line.target, source: "nppes", outcome: answered ? "answered" : "down", answer: answered, checkedOn: today, method: "automatic", reference: null, checkedBy: ctx.person.id };
    });
    await insert(tx, "source_check", checks.map((check) => rows.checkRow(ws, caseId, check)));
    const down = checks.filter((check) => check.outcome === "down").map((check) => SOURCE_NAMES[check.source]);
    const summary =
      checks.length === 1
        ? `Checked "${nameOf(lines[0])}". Source: ${SOURCE_NAMES[checks[0].source]}. ${down.length ? "No response." : "It returned a result."}`
        : `Checked ${checks.length} sources.${down.length ? ` No response from: ${down.join(", ")}.` : " All responded."}`;
    await log("checked", summary, { checks: checks.map((check) => ({ id: check.id, source: check.source, outcome: check.outcome })) });
    return down.length ? `${down.join(", ")} did not respond. Try again, or verify it manually.` : checks.length === 1 ? "The source returned a result." : `${checks.length} sources returned results.`;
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
  onFile(ctx, "verify an item manually", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    const { source } = line;
    must(source, "This item has no source to check.");
    must(canAsk(line) || line.state === "confirm", "This item does not need a source check right now.");
    must(line.state !== "confirm" || line.repeat || line.check!.checkedBy !== ctx.person.id, "You did the first check, so someone else has to repeat it.");
    must(line.requirement.shape === "credential", "This source has to be checked directly.");
    const noRecord = input.status === NO_RECORD;
    must(!noRecord || line.byLetter, "This item cannot be completed without a record at the source. Enter what the source shows, or request a new document.");
    must(!noRecord || !(input.name.trim() || input.number.trim() || input.expires), `You entered details of a record. Choose the status it shows, or choose "${NO_RECORD}" and leave the other boxes empty.`);
    const answer: SourceAnswer = noRecord
      ? { found: false }
      : {
          found: true,
          name: noSsn(input.name),
          number: noSsn(input.number) || undefined,
          status: noSsn(input.status),
          expires: input.expires || undefined,
        };
    must(noRecord || answer.name, "Enter the name shown on the record.");
    must(noRecord || answer.status, "Choose the status shown by the source.");
    must(!answer.expires || isDate(answer.expires), "Enter the end date in this format: 2027-06-30.");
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
    await log("checked_by_hand", `Verified "${nameOf(line)}" manually. Source: ${SOURCE_NAMES[source]}. ${after.hidden ? "The method is hidden until a second person has done the same check." : `How: ${check.reference}`}`, { check: check.id });
    if (after.state !== "confirm") return "Recorded. Both checks match.";
    return after.repeat ? "Recorded. The two checks do not match." : "Recorded under your name. A second person now has to do the same check.";
  });

/** A person reads a value the AI missed or got wrong. The first reading stays on file. */
export const readByHand = (ctx: Context, caseId: string, input: { documentId: string; field: string; value: string; quote: string }) =>
  onFile(ctx, "correct a reading", caseId, COORDINATOR, async ({ tx, ws, file, state, log }) => {
    openFile(file);
    const document = file.documents.find((d) => d.id === input.documentId);
    must(document, "That document is not in this file.");
    const line = state.lines.find((l) => l.documents.some((d) => d.id === document.id) && wantedFields(l.requirement, document).includes(input.field));
    must(line, "That value does not belong to this document.");
    must(!isList(input.field), "To correct a list, request a new document.");
    must(!file.readings.some((r) => r.documentId === document.id && r.reader === caseId), "The applicant typed and signed this, so it cannot be changed here.");
    const reading = { value: noSsn(input.value), quote: noSsn(input.quote) };
    must(fits(input.field, reading), `That does not look like the ${label(input.field)}. ${hint(input.field)}`);
    must(isGrounded(document.body, reading), "That text is not in the document or does not contain this value. Copy it exactly.");
    const before = file.readings.filter((r) => r.documentId === document.id && r.field === input.field).at(-1);
    await insert(tx, "reading", [
      rows.readingRow(ws, caseId, { id: randomUUID(), documentId: document.id, field: input.field, ...reading, readBy: "person", reader: ctx.person.id, grounded: true }),
    ]);
    await log("corrected", `Read the ${label(input.field)} on "${document.title}" manually: ${reading.value}`, { document: document.id, before: before?.value ?? null, after: reading.value });
    return "Saved. The AI's reading is kept on file with yours.";
  });

export const reviewLine = (ctx: Context, caseId: string, lineId: string, fingerprint: string) =>
  onFile(ctx, "review an item", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    must(line.fingerprint === fingerprint, "The evidence changed while this page was open. Please review it again.");
    must(line.state === "review", "This item is not ready for review.");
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
  for_committee: "referred to the committee",
};

export const settleFinding = (ctx: Context, caseId: string, input: Settlement) =>
  onFile(ctx, "resolve an issue", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const finding = state.findings.find((f) => f.id === input.findingId);
    must(finding, "This issue is no longer on the file.");
    must(finding.fingerprint === input.fingerprint, "The evidence changed while this page was open. Please review it again.");
    must(!finding.resolution, "Someone has already resolved this issue.");
    must(finding.settledBy.includes(input.outcome), "This issue cannot be resolved that way.");
    const line = lineOf(state, finding.lineId);
    must(!line.escalation, "A question to a colleague about this item is open. Wait for the answer or withdraw the question.");
    // What was compared up to that day does not count any more, so nobody should do it for nothing.
    must(!(input.outcome === "not_the_same_person" && line.elsewhere && today <= line.elsewhere.on), "This match was confirmed on another file today. Check the list again tomorrow and compare the new result.");
    const reason = safeText(input.reason, 15, "The reason");
    const identityCheck = finding.kind === "possible_match" ? safeText(input.identityCheck, 10, "How you compared the number") : null;
    await insert(tx, "resolution", [
      rows.resolutionRow(ws, caseId, {
        id: randomUUID(),
        findingId: finding.id,
        fingerprint: finding.fingerprint,
        sameAs: finding.sameAs,
        outcome: input.outcome,
        reason,
        identityCheck,
        resolvedBy: ctx.person.id,
        resolvedOn: today,
      }),
    ]);
    await log("settled", `"${finding.title}": ${SETTLED_AS[input.outcome]}.${line.requirement.restricted ? "" : ` ${reason}`}`, { finding: finding.id, outcome: input.outcome, evidence: finding.detail, identityCheck });
    const them = file.record.subject.kind === "practitioner" ? file.record.subject.npi : line.requirement.per === "staff" && line.target;
    if (input.outcome === "same_person" && them) await screenWhereTheyWork(tx, ctx, them);
    return "Resolved. Your name and reason were saved.";
  }, "all");

export const askApplicant = (ctx: Context, caseId: string, lineIds: string[], message: string) =>
  onFile(ctx, "ask the applicant for something", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const lines = [...new Set(lineIds)].map((id) => lineOf(state, id));
    must(hasPage(file), "The provider cannot see this file online. Contact them by phone or mail.");
    must(lines.length > 0, "Choose what to request.");
    must(lines.every((line) => canRequest(line, file)), "One of these was already requested, or the applicant cannot send it.");
    const text = safeText(message, 15, "The message");
    const dueOn = addDays(today, 14);
    await insert(
      tx,
      "applicant_request",
      lines.map((line) => rows.requestRow(ws, caseId, { id: randomUUID(), requirementId: line.requirement.id, target: line.target, message: text, sentBy: ctx.person.id, sentOn: today, dueOn, about: questionOn(file, line).map(problemOf) })),
    );
    await log("asked_applicant", `Sent the applicant a request about ${lines.map((line) => `"${nameOf(line)}"`).join(", ")}.`, { lines: lines.map((line) => line.id), message: text, dueOn });
    return "Sent. The applicant can see it now.";
  });

/** Compliance reads the log, and may not see what the Data Bank says. */
const inTheLog = (line: Asked, words: string) => (line.requirement.restricted ? "." : `: ${words}`);

/** The usual steps did not help, or it takes someone who knows more. One named person gets the question, and a day to answer by. */
export const askColleague = (ctx: Context, caseId: string, lineId: string, input: { to: string; question: string }) =>
  onFile(ctx, "ask a colleague", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    must(!line.escalation, "A colleague was already asked about this item.");
    must(canAskColleague(line), "This item is complete, so no question is needed.");
    const people = await loadPeople(tx, ws);
    const to = people.find((p) => p.id === input.to);
    must(to, "Choose someone from the list.");
    must(canBeAsked(to, ctx.person, line), "This person cannot be asked about this item.");
    must(!hasToStayOut(to, file, people), "One medical director has to stay independent of this file so they can review a possible decline. Ask someone else.");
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
    const line = askedAbout(file, state, asked);
    await log("colleague_answered", `Answered the question about "${nameOf(line)}"${inTheLog(line, says)}`, { line: asked.lineId, escalation: asked.id });
    return "Sent. The coordinator can now see your answer.";
  });

export const takeBackQuestion = (ctx: Context, caseId: string, escalationId: string) =>
  onFile(ctx, "withdraw a question", caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const asked = openQuestion(file, escalationId);
    await insert(tx, "escalation_reply", [rows.replyRow(ws, caseId, asked.id, { kind: "taken_back", says: null, by: ctx.person.id, on: today })]);
    await log("question_taken_back", `Withdrew the question about "${nameOf(askedAbout(file, state, asked))}".`, { line: asked.lineId, escalation: asked.id });
    return "Question withdrawn.";
  });

/** The applicant answers a request. In the demo the document is one of the samples kept back for this. */
export const sendDocument = (ctx: Context, caseId: string, requirementId: string, target: string | null) =>
  onFile(ctx, "send a document", caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    openFile(file);
    const request = requestFor(file, requirementId, target);
    must(request, "This document was not requested.");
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
    must(request || !requestFor(file, requirementId, target), "This question is closed, so a letter is no longer needed.");
    must(request, "This document was not requested.");
    const line = state.lines.find((l) => l.requirement.id === requirementId && l.target === target);
    must(line, "This item is not part of the file.");
    must(takesLetter(request, line), "A letter cannot replace this document.");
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
  /** How many earlier declines of this file the page showed. Without it, none. */
  declines?: number;
}

async function keepOwners(tx: Db, ws: string, { id, owners }: Organization, now: Owner[]) {
  const before = new Map(owners.map((o) => [o.id, o]));
  const stays = new Set(now.map((o) => o.id));
  for (const o of owners) if (!stays.has(o.id)) await tx.query("delete from credentialing.owner where workspace_id = $1 and provider_id = $2 and id = $3", [ws, id, o.id]);
  for (const o of now) if (before.has(o.id) && before.get(o.id)!.share !== o.share) await tx.query("update credentialing.owner set share = $4 where workspace_id = $1 and provider_id = $2 and id = $3", [ws, id, o.id, o.share]);
  await insert(tx, "owner", now.filter((o) => !before.has(o.id)).map((o) => ({ workspace_id: ws, provider_id: id, id: o.id, name: o.name, share: o.share })));
}

/**
 * Signs an approval, which counts at once, or a decline. That one waits until the second reviewer has confirmed it, and
 * until then it changes nothing outside of this file. See declines.ts.
 */
export const decide = (ctx: Context, caseId: string, input: Signature) =>
  onFile(ctx, "approve or decline the provider", caseId, ["medical_director", "committee_chair"], async ({ tx, ws, today, file, state, log }) => {
    const people = await loadPeople(tx, ws);
    mustBeTheirs(refuseDecision(state, input, ctx.person, peopleWhoWorkedOn(file), people, waitingDecline(file, state)));
    const reason = safeText(input.reason, 15, "The reason");
    const { subject, reason: why } = file.record;
    const committee = needsVote(state, input.outcome);
    const evidence = evidenceRecord(file, state);
    const hash = evidenceHash(evidence);
    must(input.fingerprint === hash, "The evidence changed while this page was open. Reload the page and review it again.");
    // Why a decline came back is not evidence, so the hash is the same on a page from before.
    must((input.declines ?? 0) === file.proposedDeclines.length, "Someone signed a decision to decline this provider after you opened this page. Reload the page to see what happened to it.");
    // One that waits and no longer fits its evidence is over, and the database has to know that before it takes another.
    await endLapsed(tx, ws, ctx.now);
    if (input.outcome === "declined") {
      const reviewer = people.find((p) => p.id === input.fairnessReviewer)!;
      const proposed: ProposedDecline = {
        id: randomUUID(), by: ctx.person.id, on: today, reason, grounds: input.grounds as Grounds, votesFor: input.votesFor!, votesAgainst: input.votesAgainst!, reviewer: reviewer.id, evidenceHash: hash, end: null,
      };
      await insert(tx, "proposed_decline", [rows.proposedRow(ws, caseId, proposed)]);
      await log("proposed", `Signed a decision to decline ${subject.name}. It is final when ${reviewer.name} has reviewed it for discrimination and confirmed it. ${reason}`, {
        proposal: proposed.id,
        evidenceHash: hash,
        votes: [input.votesFor, input.votesAgainst],
        reviewer: reviewer.id,
      });
      return `Signed. The decline becomes final when ${reviewer.name} has confirmed it.`;
    }
    // From now on the profile has the owners and the shares of the signed form, and the monthly check asks about them.
    // Everybody who comes in was checked with the rest. This comes first, because the database looks at it when it takes the decision.
    if (subject.kind === "organization") await keepOwners(tx, ws, subject, ownership(file));
    await insert(tx, "decision", [
      {
        workspace_id: ws,
        case_id: caseId,
        outcome: "approved",
        route: committee ? "committee" : "medical_director",
        decided_by: ctx.person.id,
        decided_on: today,
        reason,
        grounds: null,
        review_in_months: input.reviewInMonths,
        votes_for: committee ? input.votesFor : null,
        votes_against: committee ? input.votesAgainst : null,
        no_conflicts: input.noConflicts,
        fairness_reviewer: null,
        evidence_hash: hash,
        evidence,
      },
    ]);
    // A file the monthly check opened looks at one finding. It can bring the full review forward, never push it back.
    await tx.query(
      `insert into credentialing.membership as m (workspace_id, provider_id, status, since, next_review_on) values ($1, $2, 'active', $3::date, $4::date)
       on conflict (workspace_id, provider_id) do update
         set status = 'active', ended_on = null, since = case when m.status = 'ended' then excluded.since else m.since end, next_review_on = case when $5::boolean then least(m.next_review_on, excluded.next_review_on) else excluded.next_review_on end`,
      [ws, subject.id, today, addMonths(today, input.reviewInMonths!), why === "monitoring"],
    );
    await noteDecision(tx, ws, subject.npi);
    await log("decided", `Approved ${subject.name}. ${reason}`, { evidenceHash: hash, votes: committee ? [input.votesFor, input.votesAgainst] : null });
    return "Approved and signed.";
  }, "all");

/** Data Bank results are hidden until someone with a reason to see them opens one, and each opening is logged. */
export const openRestricted = async (ctx: Context, caseId: string, lineId: string): Promise<{ result: Result; answer: SourceAnswer | null }> => {
  let answer: SourceAnswer | null = null;
  const result = await onFile(ctx, "open a Data Bank result", caseId, REVIEWERS, async ({ state, log }) => {
    const line = lineOf(state, lineId);
    const { check, said } = line;
    must(check, "There is no result to open.");
    must(said, "There is no result to open.");
    must(line.requirement.restricted, "This result is already on the page.");
    answer = said;
    await log("opened_restricted", `Opened the ${SOURCE_NAMES[check.source]} result.`, { check: check.id });
    return "Opened. This access was recorded in the log.";
  });
  return { result, answer: result.ok ? answer : null };
};

/**
 * Asks the monthly lists and boards about everyone in the network. Anything new goes onto the provider's open file, or
 * opens one. It holds every open file until it is done, so nobody can sign a file while a suspension is on its way in.
 */
export const runMonthly = (ctx: Context) =>
  attempt(ctx, "run monthly monitoring", null, async () => {
    if (!["coordinator", "compliance"].includes(ctx.person.role)) throw new NotTheirs("Your role does not have permission to do this.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      const today = dayIn(ctx.now);
      await holdOwner(tx, ws);
      await holdFiles(tx, ws);
      must(await mayChange(tx, ws), FULL);
      const [subjects, memberships, files, runs, people] = await Promise.all([loadSubjects(tx, ws), loadMemberships(tx, ws), loadFiles(tx, ws), loadRuns(tx, ws), loadPeople(tx, ws)]);
      must(!runs.some((run) => run.ranOn === today), "Monthly monitoring already ran today.");

      const results: MonitoringResult[] = [];
      for (const member of memberships.filter((m) => m.status === "active")) {
        const subject = subjects.get(member.providerId)!;
        const theirs = files.filter((f) => f.record.subject.id === subject.id);
        const review = lastReview(theirs);
        results.push(await takeIn(tx, ctx, { subject, files, people, questions: monthlyQuestions(subject, review && evaluate(review, today)), because: "monthly monitoring" }));
      }

      const reviews = await openReviews(tx, ctx);
      for (const result of results) if (reviews.has(result.providerId)) result.reviewId = reviews.get(result.providerId);

      const questions = results.reduce((sum, r) => sum + r.asked, 0);
      const flagged = results.filter((r) => r.hits.length > 0).length;
      await insert(tx, "monitoring_run", [{ workspace_id: ws, id: randomUUID(), ran_on: today, ran_by: ctx.person.id, providers: results.length, questions, results }]);
      const summary = `Ran ${questions} checks on ${results.length} providers. ${flagged === 0 ? "No new findings." : `${flagged} ${flagged === 1 ? "needs" : "need"} review.`}${reviews.size === 0 ? "" : ` Opened recredentialing for ${reviews.size} ${reviews.size === 1 ? "provider" : "providers"}.`}`;
      await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action: "monitored", caseId: null, summary })]);
      await bringUpToDate(tx, ws, ctx.now);
      return summary;
    });
  });
