import { randomUUID } from "node:crypto";
import type { Db, Row } from "@/db/client";
import { loadFiles, loadMemberships, loadRuns, loadSubjects, type MonitoringResult } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { addDays, addMonths } from "@/domain/dates";
import { refuseDecision, type DecisionInput } from "@/domain/decide";
import { evaluate, label, peopleWhoWorkedOn, wantedFields, type Evaluation, type Line } from "@/domain/evaluate";
import { isGrounded } from "@/domain/ground";
import { monthlyQuestions, readHits, sameHit } from "@/domain/monitor";
import { CLOCK, SOURCE_NAMES } from "@/domain/policy";
import type { CaseFile, Outcome, Person, Role, SourceAnswer, SourceCheck } from "@/domain/types";
import { askSource, canAsk, readPaper, toDocument } from "@/seed/build";
import { CASES } from "@/seed/world";
import { ask } from "@/sources";

/**
 * Everything a person can do. Each command checks the role, locks the file, evaluates it fresh, makes the change and
 * writes the log line, all in one transaction. If any part fails, none of it happened.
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
function must<T>(value: T | null | undefined | false, message: string): asserts value is T {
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

const dateOf = (now: Date) => now.toISOString().slice(0, 10);

async function attempt(work: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await work() };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

function onFile(ctx: Context, caseId: string, roles: Role[], work: (desk: Desk) => Promise<string>): Promise<Result> {
  return attempt(async () => {
    must(roles.includes(ctx.person.role), "Your role cannot do this.");
    must(ctx.person.role !== "applicant" || ctx.person.caseId === caseId, "You can only open your own file.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      const found = await tx.query("select id from credentialing.credential_case where workspace_id = $1 and id = $2 for update", [ws, caseId]);
      must(found.length === 1, "This file does not exist.");
      const [file] = await loadFiles(tx, ws, caseId);
      const today = dateOf(ctx.now);
      let logged = 0;
      const message = await work({
        tx,
        ws,
        today,
        file,
        state: evaluate(file, today),
        log: async (action, summary, detail) => {
          logged += 1;
          await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action, caseId, summary, detail })]);
        },
      });
      if (logged === 0) throw new Error("A change was made without a log line.");
      return message;
    });
  });
}

const openFile = (file: CaseFile) => must(!file.decision, "This file is decided and closed.");

function lineOf(state: Evaluation, lineId: string): Line {
  const line = state.lines.find((l) => l.id === lineId);
  must(line, "This line is not part of the file.");
  return line;
}

const nameOf = (line: Line) => (line.targetName ? `${line.requirement.title}, ${line.targetName}` : line.requirement.title);

/** Free text never holds a Social Security number. People record that they compared it, not the number itself. */
function safeText(text: string, atLeast: number, what: string): string {
  const clean = text.trim();
  must(clean.length >= atLeast, `${what} needs a full sentence.`);
  must(!/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/.test(clean), "Leave out the Social Security number. Say that you compared it, not what it is.");
  return clean;
}

const COORDINATOR: Role[] = ["coordinator"];

export const runChecks = (ctx: Context, caseId: string, lineId: string | null) =>
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const lines = state.lines.filter((line) => canAsk(line) && (lineId === null || line.id === lineId));
    must(lines.length > 0, "There is nothing to ask right now.");
    const checks = lines.map((line) => askSource(file, line, today, randomUUID()));
    await insert(tx, "source_check", checks.map((check) => rows.checkRow(ws, caseId, check)));
    const down = checks.filter((check) => check.outcome === "down").map((check) => SOURCE_NAMES[check.source]);
    const summary =
      checks.length === 1
        ? `Asked the ${SOURCE_NAMES[checks[0].source]} about ${nameOf(lines[0]).toLowerCase()}. ${down.length ? "No answer." : "It answered."}`
        : `Asked ${checks.length} sources.${down.length ? ` No answer from: ${down.join(", ")}.` : " All answered."}`;
    await log("checked", summary, { checks: checks.map((check) => ({ id: check.id, source: check.source, outcome: check.outcome })) });
    return down.length ? `${down.join(", ")} did not answer. Try again, or check by hand.` : checks.length === 1 ? "The source answered." : `${checks.length} sources answered.`;
  });

export interface HandCheck {
  number: string;
  status: string;
  expires: string;
  reference: string;
}

/** A person phoned or looked it up themselves. It counts the same, with their name and how they did it. */
export const checkByHand = (ctx: Context, caseId: string, lineId: string, input: HandCheck) =>
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    const { source } = line;
    must(source, "This line has no source to check.");
    must(canAsk(line), "This line is not waiting for a source.");
    must(line.requirement.shape === "credential", "This source has to be asked directly.");
    const answer: SourceAnswer = {
      found: true,
      name: file.record.subject.name,
      number: input.number.trim() || undefined,
      status: input.status.trim(),
      expires: input.expires || undefined,
    };
    must(answer.status, "Say what status the source gave.");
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
    await log("checked_by_hand", `Checked ${nameOf(line).toLowerCase()} with the ${SOURCE_NAMES[source]} by hand: ${check.reference}`, { check: check.id });
    return "Recorded, with your name on it.";
  });

/** A person reads a value the AI missed or got wrong. The first reading stays on file. */
export const readByHand = (ctx: Context, caseId: string, input: { documentId: string; field: string; value: string; quote: string }) =>
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, file, state, log }) => {
    openFile(file);
    const document = file.documents.find((d) => d.id === input.documentId);
    must(document, "That document is not in this file.");
    const line = state.lines.find((l) => l.documents.some((d) => d.id === document.id) && wantedFields(l.requirement, document).includes(input.field));
    must(line, "That value does not belong to this document.");
    must(input.field !== "job" && input.field !== "owner", "Lists are corrected by asking for a new document.");
    const reading = { value: input.value.trim(), quote: input.quote.trim() };
    must(isGrounded(document.body, reading), "Those words are not in the document, or they do not show this value. Copy them exactly.");
    const before = file.readings.filter((r) => r.documentId === document.id && r.field === input.field).at(-1);
    await insert(tx, "reading", [
      rows.readingRow(ws, caseId, { id: randomUUID(), documentId: document.id, field: input.field, ...reading, readBy: "person", reader: ctx.person.id, grounded: true }),
    ]);
    await log("corrected", `Read the ${label(input.field)} on "${document.title}" by hand: ${reading.value}`, { before: before?.value ?? null, after: reading.value });
    return "Saved. The AI's reading stays on file next to yours.";
  });

export const reviewLine = (ctx: Context, caseId: string, lineId: string, fingerprint: string) =>
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const line = lineOf(state, lineId);
    must(line.fingerprint === fingerprint, "The evidence changed while you were looking. Read it again.");
    must(line.state === "review", "This line is not ready for review.");
    await insert(tx, "line_review", [rows.reviewRow(ws, caseId, { id: randomUUID(), lineId, fingerprint, reviewedBy: ctx.person.id, reviewedOn: today })]);
    await log("reviewed", `Reviewed ${nameOf(line).toLowerCase()}.`, { line: lineId, fingerprint });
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
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const finding = state.findings.find((f) => f.id === input.findingId);
    must(finding, "This problem is no longer on the file.");
    must(finding.fingerprint === input.fingerprint, "The evidence changed while you were looking. Read it again.");
    must(!finding.resolution, "Someone already settled this.");
    must(finding.settledBy.includes(input.outcome), "This problem cannot be settled that way.");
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
    await log("settled", `"${finding.title}": ${SETTLED_AS[input.outcome]}. ${reason}`, { finding: finding.id, outcome: input.outcome, evidence: finding.detail, identityCheck });
    return "Settled, with your name and reason on it.";
  });

export const askApplicant = (ctx: Context, caseId: string, lineIds: string[], message: string) =>
  onFile(ctx, caseId, COORDINATOR, async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    const lines = [...new Set(lineIds)].map((id) => lineOf(state, id));
    must(lines.length > 0, "Choose what to ask for.");
    must(lines.every((line) => canRequest(line, file)), "One of these was already asked for, or is not something the applicant can send.");
    const text = safeText(message, 15, "The message");
    const dueOn = addDays(today, 14);
    await insert(
      tx,
      "applicant_request",
      lines.map((line) => rows.requestRow(ws, caseId, { id: randomUUID(), requirementId: line.requirement.id, target: line.target, message: text, sentOn: today, dueOn })),
    );
    await log("asked_applicant", `Asked the applicant for: ${lines.map((line) => nameOf(line).toLowerCase()).join("; ")}.`, { message: text, dueOn });
    return "Sent. The applicant can see it now.";
  });

export const hasRequest = (file: CaseFile, line: Line) =>
  file.requests.some((r) => r.requirementId === line.requirement.id && r.target === line.target);

/** Missing papers, and problems the applicant can explain. Never a Data Bank result, which stays with the reviewers. */
export const canRequest = (line: Line, file: CaseFile) =>
  !line.requirement.restricted &&
  !hasRequest(file, line) &&
  (line.state === "ask_applicant" || (line.state === "settle" && line.letters.length === 0 && line.findings.some((f) => ["gap", "not_disclosed", "mismatch"].includes(f.kind))));

/** The applicant answers a request. In the demo the document is one of the samples kept back for this. */
export const sendDocument = (ctx: Context, caseId: string, requirementId: string, target: string | null) =>
  onFile(ctx, caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    openFile(file);
    must(file.requests.some((r) => r.requirementId === requirementId && r.target === target), "Nobody asked for this.");
    const held = CASES.find((c) => c.id === caseId)?.held.find((h) => h.requirementId === requirementId && h.target === target);
    must(held, "There is no sample document for this one.");
    const document = { ...toDocument(held.paper), receivedOn: today };
    must(!file.documents.some((d) => d.id === document.id), "You already sent this.");
    const readings = readPaper(held.paper);
    await insert(tx, "document", [rows.documentRow(ws, caseId, document)]);
    await insert(tx, "reading", readings.map((reading) => rows.readingRow(ws, caseId, reading)));
    await log("sent", `Sent "${document.title}".${readings.length ? ` The AI read ${readings.length} values from it.` : ""}`, { document: document.id });
    return "Sent. The credentialing team can see it now.";
  });

export const decide = (ctx: Context, caseId: string, input: DecisionInput) =>
  onFile(ctx, caseId, ["medical_director", "committee_chair"], async ({ tx, ws, today, file, state, log }) => {
    const refusal = refuseDecision(state, input, ctx.person, peopleWhoWorkedOn(file));
    must(!refusal, refusal ?? "");
    const reason = safeText(input.reason, 15, "The reason");
    const approved = input.outcome === "approved";
    const committee = state.route === "committee";
    await insert(tx, "decision", [
      {
        workspace_id: ws,
        case_id: caseId,
        outcome: input.outcome,
        route: committee || !approved ? "committee" : "medical_director",
        decided_by: ctx.person.id,
        decided_on: today,
        reason,
        grounds: approved ? null : input.grounds,
        review_in_months: approved ? input.reviewInMonths : null,
        votes_for: committee ? input.votesFor : null,
        votes_against: committee ? input.votesAgainst : null,
        no_conflicts: input.noConflicts,
        fairness_reviewer: approved ? null : input.fairnessReviewer,
        evidence_hash: state.evidenceHash,
        evidence: snapshot(file, state),
      },
    ]);
    const providerId = file.record.subject.id;
    if (approved) {
      await tx.query(
        `insert into credentialing.membership (workspace_id, provider_id, status, since, next_review_on) values ($1, $2, 'active', $3::date, $4::date)
         on conflict (workspace_id, provider_id) do update set next_review_on = excluded.next_review_on`,
        [ws, providerId, today, addMonths(today, input.reviewInMonths!)],
      );
    } else {
      await tx.query(
        "update credentialing.membership set status = 'ended', ended_on = $3::date where workspace_id = $1 and provider_id = $2 and status = 'active'",
        [ws, providerId, today],
      );
    }
    await log("decided", `${approved ? "Approved" : "Declined"} ${file.record.subject.name}. ${reason}`, {
      evidenceHash: state.evidenceHash,
      votes: committee ? [input.votesFor, input.votesAgainst] : null,
      noticeDueOn: approved ? null : addDays(today, CLOCK.denialNotice),
    });
    return approved ? "Approved and signed." : `Declined and signed. The written notice is due by ${addDays(today, CLOCK.denialNotice)}.`;
  });

const snapshot = (file: CaseFile, state: Evaluation) => ({
  subject: file.record.subject,
  route: state.route,
  routeReasons: state.routeReasons,
  lines: state.lines.map((line) => ({
    id: line.id,
    documents: line.documents.map((d) => d.id),
    readings: line.readings.map(({ field, value, quote, reader }) => ({ field, value, quote, reader })),
    check: line.check,
    findings: line.findings.map(({ title, detail, resolution }) => ({ title, detail, resolution })),
    review: line.review,
  })),
});

/** Data Bank results are hidden until someone with a reason to see them opens one, and each opening is logged. */
export const openRestricted = async (ctx: Context, caseId: string, lineId: string): Promise<{ result: Result; answer: SourceAnswer | null }> => {
  let answer: SourceAnswer | null = null;
  const result = await onFile(ctx, caseId, ["coordinator", "medical_director", "committee_chair"], async ({ state, log }) => {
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

/** Asks the monthly lists and boards about everyone in the network, and opens a file for anything new. */
export const runMonthly = (ctx: Context) =>
  attempt(async () => {
    must(["coordinator", "compliance"].includes(ctx.person.role), "Your role cannot do this.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      const today = dateOf(ctx.now);
      await tx.query("select id from credentialing.workspace where id = $1 for update", [ws]);
      const [subjects, memberships, files, runs] = await Promise.all([loadSubjects(tx, ws), loadMemberships(tx, ws), loadFiles(tx, ws), loadRuns(tx, ws)]);
      must(!runs.some((run) => run.ranOn === today), "This already ran today.");

      const results: MonitoringResult[] = [];
      for (const member of memberships.filter((m) => m.status === "active")) {
        const subject = subjects.get(member.providerId)!;
        const theirs = files.filter((f) => f.record.subject.id === subject.id);
        const approved = theirs.filter((f) => f.decision?.outcome === "approved").at(-1) ?? null;
        const since = approved?.decision?.decidedOn ?? member.since;
        const checks = monthlyQuestions(subject, approved && evaluate(approved, today)).map((q): SourceCheck => {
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
            checkedBy: null,
          };
        });
        const cleared = theirs.flatMap((f) => evaluate(f, today).lines.filter((l) => l.findings.some((x) => x.resolution?.outcome === "not_the_same_person")).map((l) => l.check!.answer!));
        const hits = checks.filter((check) => readHits(check, since).length > 0);
        const known = hits.filter((check) => cleared.some((answer) => sameHit(answer, check.answer!)));
        const fresh = hits.filter((check) => !known.includes(check));
        const open = theirs.find((f) => !f.decision);

        let caseId = open?.record.id ?? null;
        if (fresh.length > 0 && !open) {
          caseId = `${subject.id}-${today}`;
          await insert(tx, "credential_case", [rows.caseRow(ws, { id: caseId, reason: "monitoring", receivedOn: today, assignedTo: "nora", subject })]);
          await insert(tx, "source_check", fresh.map((check) => rows.checkRow(ws, caseId!, check)));
          await insert(tx, "audit_event", [
            rows.auditRow(ws, { at: ctx.now.toISOString(), actor: "system", action: "opened", caseId, summary: `Opened a file because of the monthly check: ${fresh.flatMap((c) => readHits(c, since)).join(" ")}` }),
          ]);
        }
        results.push({
          providerId: subject.id,
          asked: checks.length,
          hits: fresh.flatMap((check) => readHits(check, since)),
          knownHits: known.flatMap((check) => readHits(check, since)),
          caseId: fresh.length > 0 ? caseId : null,
        });
      }

      const questions = results.reduce((sum, r) => sum + r.asked, 0);
      const flagged = results.filter((r) => r.hits.length > 0).length;
      await insert(tx, "monitoring_run", [{ workspace_id: ws, id: randomUUID(), ran_on: today, ran_by: ctx.person.id, providers: results.length, questions, results }]);
      const summary = `Asked ${questions} questions about ${results.length} providers. ${flagged === 0 ? "Nothing new." : `${flagged} ${flagged === 1 ? "needs" : "need"} a look.`}`;
      await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action: "monitored", caseId: null, summary })]);
      return summary;
    });
  });
