// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { EMPTY, oneLine, SAMPLE_DOCTORS, STATEMENT, STEPS, couldBeReal, formOf, jobText, openStep, problemsIn, sampleAnswers, sameName, tidy, typedReadings, withJobs, type Answers, type Problem, type StepId } from "@/domain/application";
import { dayIn, longDate } from "@/domain/dates";
import type { Job } from "@/domain/form";
import { printForm } from "@/domain/form";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import type { Practitioner, SourceAnswer } from "@/domain/types";
import { askRegistry } from "@/sources/registry";
import { checkPassword, emailMark, findAccount, stillSignedIn, writeEvent, type Account, type Desk } from "./accounts";
import type { Result } from "./commands";
import { findByCode, noteProgress, noteSent, takeUp } from "./invitations";
import { tellNews } from "./notices";
import { deskOf } from "./workspace";

/**
 * The guided application, from the first answer to the signature. Answers are saved as they come. Signing turns them
 * into a file on the desk, with the signed form as its first document, and from there it is handled like any other.
 */

/** What the registry said about one number. Asked by the server and kept with the draft, so a browser cannot make it up. */
export interface RegistryNote {
  npi: string;
  /** The day it was asked, which can be long before the application is signed. */
  askedOn: string;
  outcome: "answered" | "down";
  answer: SourceAnswer | null;
}

export interface Draft {
  answers: Answers;
  registry: RegistryNote | null;
  started: boolean;
}

/** So that one account cannot keep the registry busy through us, or fill the database. */
export const MOST = { lookups: 20, applications: 5 } as const;

export type Saved = { ok: true; next: StepId | null } | { ok: false; problems: Problem[] };

const refusal = (error: string): Result => ({ ok: false, error });

type DraftRow = { answers: Partial<Answers>; registry: RegistryNote | null };
const draftOf = (row: DraftRow | undefined): Draft => ({ answers: { ...EMPTY, ...row?.answers }, registry: row?.registry ?? null, started: row !== undefined });

export async function loadDraft(db: Db, accountId: string): Promise<Draft> {
  const [row] = await db.query<DraftRow>("select answers, registry from credentialing.application_draft where account_id = $1", [accountId]);
  return draftOf(row);
}

/** One change at a time, so two open tabs cannot undo each other. */
async function change(db: Db, accountId: string, today: string, edit: (draft: Draft) => Pick<Draft, "answers"> & Partial<Draft>): Promise<Draft> {
  return db.transaction(async (tx) => {
    await tx.query("insert into credentialing.application_draft (account_id) values ($1) on conflict do nothing", [accountId]);
    const [row] = await tx.query<DraftRow>("select answers, registry from credentialing.application_draft where account_id = $1 for update", [accountId]);
    const before = draftOf(row);
    const after = { ...before, ...edit(before) };
    await tx.query("update credentialing.application_draft set answers = $2::text::jsonb, registry = $3::text::jsonb, saved_at = now() where account_id = $1", [
      accountId,
      JSON.stringify(after.answers),
      after.registry && JSON.stringify(after.registry),
    ]);
    await noteProgress(tx, accountId, after.answers, today);
    return after;
  });
}

/**
 * Saves the answers of one step. An answer with a problem is not saved, so a Social Security number typed into the
 * wrong box never reaches the database.
 */
export async function saveStep(db: Db, accountId: string, step: StepId, typed: Partial<Record<Exclude<keyof Answers, "jobs">, string>>, now = new Date()): Promise<Saved> {
  const today = dayIn(now);
  const { fields } = STEPS.find((s) => s.id === step)!;
  const given = Object.fromEntries(fields.flatMap((field) => (field !== "jobs" && typeof typed[field] === "string" ? [[field, typed[field]]] : [])));
  let registry: RegistryNote | null = null;
  let known: Record<string, string> = {};
  if (step === "npi" && problemsIn("npi", tidy({ ...EMPTY, ...given }, today), today).length === 0) {
    const npi = tidy({ ...EMPTY, ...given }, today).npi;
    if (await alreadySent(db, accountId, npi)) return { ok: false, problems: [{ field: "npi", text: ALREADY_SENT }] };
    // A made-up number is not looked up. A real one is, and only here and nowhere else in this prototype.
    const before = (await loadDraft(db, accountId)).registry;
    const alreadyKnown = before?.npi === npi && before.outcome === "answered";
    const reply = !couldBeReal(npi) || alreadyKnown ? null : await lookUp(db, accountId, npi);
    if (reply?.outcome === "organization") return { ok: false, problems: [{ field: "npi", text: "This number belongs to an organization. Use your own." }] };
    if (alreadyKnown) registry = before;
    if (reply) registry = { npi, askedOn: today, outcome: reply.outcome, answer: reply.outcome === "answered" ? reply.answer : null };
    if (reply?.outcome === "answered" && reply.facts) known = { ...reply.facts };
  }

  let problems: Problem[] = [];
  const after = await change(db, accountId, today, (draft) => {
    const next = tidy({ ...draft.answers, ...given }, today);
    problems = problemsIn(step, next, today);
    for (const { field } of problems) Object.assign(next, { [field]: draft.answers[field] });
    if (step !== "npi") return { answers: next };
    // What someone typed or corrected themselves stays, unless it was about another number.
    const another = draft.answers.npi !== "" && next.npi !== draft.answers.npi;
    for (const [field, value] of Object.entries(known) as ["name", string][]) {
      const good = [...problemsIn("you", { ...next, [field]: value }, today), ...problemsIn("place", { ...next, [field]: value }, today)].every((p) => p.field !== field);
      if (value && good && (another || next[field] === "")) next[field] = value;
    }
    return { answers: next, registry: problems.length === 0 ? registry : draft.registry };
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, next: openStep(after.answers, today) };
}

const ALREADY_SENT = "You already sent an application with this NPI number.";

const alreadySent = async (db: Db, accountId: string, npi: string) =>
  (await db.query("select 1 from credentialing.provider p join credentialing.workspace w on w.id = p.workspace_id where w.account_id = $1 and p.npi = $2", [accountId, npi])).length > 0;

/** Null when this draft has asked too often. Nobody was asked then, so nothing goes on record. */
async function lookUp(db: Db, accountId: string, npi: string) {
  const [{ lookups }] = await db.query<{ lookups: number }>(
    "insert into credentialing.application_draft (account_id, lookups) values ($1, 1) on conflict (account_id) do update set lookups = application_draft.lookups + 1 returning lookups",
    [accountId],
  );
  return lookups > MOST.lookups ? null : askRegistry(npi);
}

/** Jobs are added one at a time, newest first, so nobody has to sort them. */
export async function addJob(db: Db, accountId: string, job: Job, now = new Date()): Promise<Saved> {
  const today = dayIn(now);
  const alone = problemsIn("work", tidy({ ...EMPTY, jobs: [job] }, today), today).filter((p) => p.field === "jobs");
  if (alone.length > 0) return { ok: false, problems: alone.map((p) => ({ ...p, text: p.text.replace(/^Job 1: /, "") })) };
  let problems: Problem[] = [];
  const after = await change(db, accountId, today, ({ answers }) => {
    const next = withJobs(answers, [...answers.jobs, job], today);
    problems = problemsIn("work", next, today).filter((p) => p.field === "jobs");
    return { answers: problems.length > 0 ? answers : next };
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, next: openStep(after.answers, today) };
}

/** By what it says and not by its place in the list, which another tab may have changed. */
export async function removeJob(db: Db, accountId: string, text: string, now = new Date()): Promise<void> {
  const today = dayIn(now);
  await change(db, accountId, today, ({ answers }) => ({ answers: withJobs(answers, answers.jobs.filter((job) => jobText(job) !== text), today) }));
}

/** Fills in everything for someone who does not exist, so a visitor can see the whole path without typing. */
export async function fillInSample(db: Db, accountId: string, now = new Date()): Promise<void> {
  let unused = SAMPLE_DOCTORS[0];
  for (const doctor of [...SAMPLE_DOCTORS].reverse()) if (!(await alreadySent(db, accountId, doctor.npi))) unused = doctor;
  const today = dayIn(now);
  await change(db, accountId, today, () => ({ answers: sampleAnswers(today, unused), registry: null }));
}

/**
 * Takes up an invitation: ties it to this account and fills in what the plan already knew. A draft somebody has started
 * is theirs, so nothing in it is ever replaced.
 */
export async function startInvited(db: Db, accountId: string, code: string | undefined, now = new Date()): Promise<{ ok: true; next: StepId | null } | Extract<Result, { ok: false }>> {
  const today = dayIn(now);
  const no = (error: string) => ({ ok: false as const, error });
  const letter = await findByCode(db, code);
  if (!code || !letter) return no("This link does not work any more. Ask the person who sent it for a new one.");
  if (await alreadySent(db, accountId, letter.npi)) return no(ALREADY_SENT);
  const { npi } = (await loadDraft(db, accountId)).answers;
  if (npi !== "" && npi !== letter.npi) return no(`You have started an application with another NPI number, ${npi}. Send that one first, or change its number to the one on your invitation.`);
  if (!(await takeUp(db, code, accountId, today))) return no("Someone else has used this invitation. Ask the person who sent it for a new link.");
  const saved = await saveStep(db, accountId, "npi", { npi: letter.npi }, now);
  if (!saved.ok) return no(saved.problems[0].text);
  const { answers } = await change(db, accountId, today, (draft) => {
    const next = { ...draft.answers };
    for (const field of ["name", "profession", "specialty", "city"] as const) if (next[field] === "") next[field] = letter[field];
    return { answers: tidy(next, today) };
  });
  return { ok: true, next: openStep(answers, today) };
}

/** A mark of what the applicant has in front of them. If an answer or the wording changes in the meantime, it no longer fits. */
export const shownMark = (answers: Answers) => sha256([STATEMENT, answers, printForm(formOf(answers, null))]);

export interface Signing {
  typedName: string;
  password: string;
  agreed: boolean;
  /** The mark of the answers on the page they signed. */
  shown: string;
}

const SIGNED_OUT = refusal("You were signed out. Sign in again. Your answers are still here.");

export async function sign(desk: Desk, input: Signing, now = new Date()): Promise<{ ok: true; caseId: string } | Extract<Result, { ok: false }>> {
  const account = await findAccount(desk);
  if (!account) return SIGNED_OUT as { ok: false; error: string };
  const today = dayIn(now);
  const typedName = oneLine(input.typedName);
  const refused = (draft: Draft): string | null => {
    if (!draft.started) return "There is nothing here to sign. You may have sent it already.";
    const open = openStep(draft.answers, today);
    if (open) return `One question is still open: ${STEPS.find((s) => s.id === open)!.title}.`;
    if (shownMark(draft.answers) !== input.shown) return "Your answers changed after this page was opened. Look them over again.";
    if (!input.agreed) return "Tick the box first. It says that you agree to sign here.";
    if (!sameName(typedName, draft.answers.name)) return `Type your name as it is on the application: ${draft.answers.name}.`;
    return null;
  };
  const before = refused(await loadDraft(desk.db, account.id));
  if (before) return { ok: false, error: before };

  const entered = await checkPassword(desk, account, input.password);
  if (entered.stop) return entered.stop as { ok: false; error: string };
  await writeEvent(desk.db, "password_confirmed", { account: account.id, mark: emailMark(desk.secret, account.email), address: desk.addressMark, about: entered.tried });

  return desk.db.transaction(async (tx) => {
    if (!(await stillSignedIn(tx, account))) return SIGNED_OUT as { ok: false; error: string };
    const [row] = await tx.query<DraftRow>("select answers, registry from credentialing.application_draft where account_id = $1 for update", [account.id]);
    const draft = draftOf(row);
    const problem = refused(draft);
    if (problem) return { ok: false, error: problem };
    const [{ sent }] = await tx.query<{ sent: number }>("select count(*)::int as sent from credentialing.signed_application where account_id = $1", [account.id]);
    if (sent >= MOST.applications) return { ok: false, error: `One account can send ${MOST.applications} applications here, and you have.` };
    const ws = await deskOf(tx, account.id);
    if (await alreadySent(tx, account.id, draft.answers.npi)) return { ok: false, error: ALREADY_SENT };
    const caseId = await receive(tx, ws, account, draft, typedName, desk.addressMark, now);
    await tx.query("delete from credentialing.application_draft where account_id = $1", [account.id]);
    await noteSent(tx, account.id, draft.answers.npi, today);
    return { ok: true, caseId };
  });
}

/** Puts a signed application on the desk: who it is about, the form, what it says, and what the registry said. */
async function receive(tx: Db, ws: string, account: Account, { answers, registry }: Draft, typedName: string, addressMark: string | null, now: Date): Promise<string> {
  const today = dayIn(now);
  const key = `application-${randomUUID().slice(0, 8)}`;
  const subject: Practitioner = {
    kind: "practitioner",
    id: key,
    name: answers.name,
    formerNames: answers.otherName ? [answers.otherName] : [],
    birthDate: answers.birthDate,
    npi: answers.npi,
    profession: answers.profession as Practitioner["profession"],
    specialty: answers.specialty,
    locations: [{ id: `${key}-place`, name: answers.clinic, city: answers.city, state: "OK", tribalProgram: answers.tribal === "yes", employed: answers.employed === "yes" }],
  };
  await insert(tx, "provider", [rows.providerRow(ws, subject)]);
  await insert(tx, "location", rows.locationRows(ws, subject));
  await insert(tx, "provider_location", rows.providerLocationRows(ws, subject));
  await insert(tx, "credential_case", [rows.caseRow(ws, { id: key, reason: "initial", receivedOn: today, assignedTo: "nora", subject })]);
  await insert(tx, "person", [rows.personRow(ws, { id: key, name: answers.name, role: "applicant", caseId: key })]);

  const document = { id: `${key}-form`, kind: "application" as const, title: "Application", target: null, body: printForm(formOf(answers, today)), receivedOn: today, requestId: null };
  await insert(tx, "document", [rows.documentRow(ws, key, document)]);
  // They typed it, so no AI has to read it. It still has to be on the page, like any other reading.
  const readings = typedReadings(answers, today).map((reading, i) => ({
    ...reading,
    id: `${document.id}-r${i + 1}`,
    documentId: document.id,
    readBy: "person" as const,
    reader: key,
    grounded: isGrounded(document.body, reading),
  }));
  await insert(tx, "reading", readings.map((reading) => rows.readingRow(ws, key, reading)));

  const at = now.toISOString();
  const events: rows.AuditEntry[] = [{ at, actor: key, action: "received", caseId: key, summary: "Signed the application and sent it.", detail: { document: document.id, statement: STATEMENT.version } }];
  if (registry?.npi === answers.npi) {
    const check = { id: randomUUID(), requirementId: "identity", target: null, source: "nppes" as const, outcome: registry.outcome, answer: registry.answer, checkedOn: registry.askedOn, method: "automatic" as const, reference: null, checkedBy: null };
    await insert(tx, "source_check", [rows.checkRow(ws, key, check)]);
    events.push({ at, actor: "system", action: "checked", caseId: key, summary: `Asked the NPI registry about this number on ${longDate(registry.askedOn)}. ${registry.outcome === "down" ? "No answer." : "It answered."}`, detail: { check: check.id } });
  }
  await insert(tx, "audit_event", events.map((event) => rows.auditRow(ws, event)));
  await tellNews(tx, ws, key, null, now);

  const signed = { accountId: account.id, typedName, statementVersion: STATEMENT.version, statement: `${STATEMENT.says} ${STATEMENT.agrees}`, answers, document: document.body, signedAt: at, addressMark };
  await insert(tx, "signed_application", [
    {
      workspace_id: ws,
      case_id: key,
      account_id: signed.accountId,
      typed_name: signed.typedName,
      statement_version: signed.statementVersion,
      statement: signed.statement,
      answers: signed.answers,
      document: signed.document,
      signed_at: signed.signedAt,
      address_mark: signed.addressMark,
      hash: sha256(signed),
    },
  ]);
  return key;
}

export interface SignedApplication {
  workspaceId: string;
  caseId: string;
  typedName: string;
  statement: string;
  document: string;
  /** To the millisecond, as it went into the hash. */
  signedAt: string;
  hash: string;
  /** Is every part still what was signed? */
  intact: boolean;
}

/** What this account has signed, newest first. */
export async function loadSigned(db: Db, accountId: string): Promise<SignedApplication[]> {
  const found = await db.query<SignedApplication & { accountId: string; statementVersion: string; answers: Answers; addressMark: string | null }>(
    `select workspace_id as "workspaceId", case_id as "caseId", account_id as "accountId", typed_name as "typedName", statement_version as "statementVersion", statement,
            answers, document, to_char(signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "signedAt", address_mark as "addressMark", hash
     from credentialing.signed_application where account_id = $1 order by signed_at desc`,
    [accountId],
  );
  return found.map(({ workspaceId, caseId, hash, ...signed }) => ({
    workspaceId,
    caseId,
    hash,
    typedName: signed.typedName,
    statement: signed.statement,
    document: signed.document,
    signedAt: signed.signedAt,
    intact: sha256(signed) === hash,
  }));
}
