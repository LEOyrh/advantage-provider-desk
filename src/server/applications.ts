// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import {
  EMPTY, LISTS, SAMPLE_DOCTORS, SAMPLE_ORGANIZATIONS, STEPS, aboutWhom, itemProblems, itemText, oneLine, openStep, printed,
  problemsIn, sameName, sampleAnswers, sampleOrganization, statementFor, stepsFor, tidy, typedReadings, withItems, type Answers,
  type Applicant, type Item, type ListStep, type Problem, type Statement, type StepId,
} from "@/domain/application";
import { dayIn, longDate } from "@/domain/dates";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import { couldBeReal } from "@/domain/npi";
import { isOperator } from "@/domain/policy";
import { tidyItem, type Typed } from "@/domain/typed";
import type { Organization, Practitioner, SourceAnswer, Subject } from "@/domain/types";
import { newKey } from "@/seed/made-up";
import { askRegistry, askRegistryForOrganization } from "@/sources/registry";
import { findAccount, passwordToSign, stillSignedIn, type Account, type Desk } from "./accounts";
import { writeLog } from "./activity-log";
import type { Refusal } from "./context";
import { findByCode, noteProgress, noteSent, takeUp } from "./invitations";
import { notifyAboutChange } from "./notices";
import { coordinatorFor, deskOf } from "./workspace";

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

const refusal = (error: string): Refusal => ({ ok: false, error });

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
    // An invitation is always for a person.
    if (after.answers.applicant === "person") await noteProgress(tx, accountId, after.answers, today);
    return after;
  });
}

/** Who applies. The answers of the other one are kept, in case somebody picked the wrong one. */
export const chooseApplicant = (db: Db, accountId: string, applicant: Applicant, now = new Date()): Promise<Draft> =>
  change(db, accountId, dayIn(now), ({ answers, registry }) => {
    const next = { ...answers, applicant };
    return { answers: next, registry: registry?.npi === aboutWhom(next).npi ? registry : null };
  });

/** The two steps that ask for a number, and whose it has to be. */
const NUMBER = {
  npi: { field: "npi", ask: askRegistry, notTheirs: "This number belongs to an organization. Use your own." },
  number: { field: "orgNpi", ask: askRegistryForOrganization, notTheirs: "This number belongs to a person. Enter the organization's own number." },
} as const;
const asksNumber = (step: StepId): step is keyof typeof NUMBER => Object.hasOwn(NUMBER, step);

const stepOf = (field: keyof Answers): StepId => STEPS.find((step) => (step.fields as readonly string[]).includes(field))!.id;

/**
 * Saves the answers of one step. An answer with a problem is not saved, so a Social Security number typed into the
 * wrong box never reaches the database.
 */
export async function saveStep(db: Db, accountId: string, step: StepId, typed: Typed, now = new Date()): Promise<Saved> {
  const today = dayIn(now);
  const { fields } = STEPS.find((s) => s.id === step)!;
  const lists: string[] = Object.values(LISTS).map((list) => list.field);
  const given = Object.fromEntries(fields.flatMap((field) => (!lists.includes(field) && typeof typed[field as keyof Typed] === "string" ? [[field, typed[field as keyof Typed]]] : [])));
  let registry: RegistryNote | null = null;
  let known: Record<string, string> = {};
  if (asksNumber(step) && problemsIn(step, tidy({ ...EMPTY, ...given }, today), today).length === 0) {
    const { field, ask, notTheirs } = NUMBER[step];
    const npi = tidy({ ...EMPTY, ...given }, today)[field];
    if (await alreadySent(db, accountId, npi)) return { ok: false, problems: [{ field, text: ALREADY_SENT }] };
    // A made-up number is not looked up. A real one is, and only here and nowhere else in this prototype.
    const before = (await loadDraft(db, accountId)).registry;
    const alreadyKnown = before?.npi === npi && before.outcome === "answered";
    const reply = !couldBeReal(npi) || alreadyKnown || !(await mayLookUp(db, accountId)) ? null : await ask(npi);
    if (reply?.outcome === "organization" || reply?.outcome === "person") return { ok: false, problems: [{ field, text: notTheirs }] };
    if (alreadyKnown) registry = before;
    if (reply) registry = { npi, askedOn: today, outcome: reply.outcome, answer: reply.outcome === "answered" ? reply.answer : null };
    if (reply?.outcome === "answered" && reply.facts) known = { ...reply.facts };
  }

  let problems: Problem[] = [];
  const after = await change(db, accountId, today, (draft) => {
    // The number of a doctor is looked up in another way than that of a hospital, and neither may end up with the other.
    if (!(stepsFor(draft.answers) as readonly { id: StepId }[]).some((one) => one.id === step)) {
      problems = [{ field: fields[0], text: "This question is not on your application. Reload the page." }];
      return draft;
    }
    const next = tidy({ ...draft.answers, ...given }, today);
    problems = problemsIn(step, next, today);
    for (const { field } of problems) Object.assign(next, { [field]: draft.answers[field] });
    if (!asksNumber(step)) return { answers: next };
    // What someone typed or corrected themselves stays, unless it was about another number.
    const number = NUMBER[step].field;
    const another = draft.answers[number] !== "" && next[number] !== draft.answers[number];
    for (const [field, value] of Object.entries(known) as ["name", string][]) {
      const good = problemsIn(stepOf(field), { ...next, [field]: value }, today).every((p) => p.field !== field);
      if (value && good && (another || next[field] === "")) next[field] = value;
    }
    return { answers: next, registry: problems.length === 0 ? registry : draft.registry };
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, next: openStep(after.answers, today) };
}

const ALREADY_SENT = "You already sent an application with this NPI number. If it was declined, open its file to apply again.";

const alreadySent = async (db: Db, accountId: string, npi: string) =>
  (await db.query("select 1 from credentialing.provider p join credentialing.workspace w on w.id = p.workspace_id where w.account_id = $1 and p.npi = $2", [accountId, npi])).length > 0;

/** Not when this draft has asked too often. Nobody is asked then, so nothing goes on record. */
async function mayLookUp(db: Db, accountId: string): Promise<boolean> {
  const [{ lookups }] = await db.query<{ lookups: number }>(
    "insert into credentialing.application_draft (account_id, lookups) values ($1, 1) on conflict (account_id) do update set lookups = application_draft.lookups + 1 returning lookups",
    [accountId],
  );
  return lookups <= MOST.lookups;
}

/** Jobs, places and owners are added one at a time. Jobs go newest first, so nobody has to sort them. */
export async function addTo(db: Db, accountId: string, step: ListStep, item: Item, now = new Date()): Promise<Saved> {
  const today = dayIn(now);
  const { field } = LISTS[step];
  const alone = itemProblems(step, tidyItem(step, item, today), today);
  if (alone.length > 0) return { ok: false, problems: alone.map((p) => ({ field, ...p })) };
  let problems: Problem[] = [];
  const after = await change(db, accountId, today, ({ answers }) => {
    const next = withItems(answers, step, [...answers[field], item], today);
    problems = problemsIn(step, next, today).filter((p) => p.field === field);
    return { answers: problems.length > 0 ? answers : next };
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, next: openStep(after.answers, today) };
}

/** By what it says and not by its place in the list, which another tab may have changed. */
export async function removeFrom(db: Db, accountId: string, step: ListStep, text: string, now = new Date()): Promise<void> {
  const today = dayIn(now);
  await change(db, accountId, today, ({ answers }) => {
    const items: Item[] = answers[LISTS[step].field];
    return { answers: withItems(answers, step, items.filter((item) => itemText(step, item) !== text), today) };
  });
}

/** Fills in everything for a doctor or a hospital that does not exist, so a visitor can see the whole path without typing. */
export async function fillInSample(db: Db, accountId: string, now = new Date(), applicant: Applicant = "person"): Promise<void> {
  const today = dayIn(now);
  const samples = applicant === "organization" ? SAMPLE_ORGANIZATIONS.map(sampleOrganization) : SAMPLE_DOCTORS.map((doctor) => sampleAnswers(today, doctor));
  let unused = samples[0];
  for (const sample of samples.toReversed()) if (!(await alreadySent(db, accountId, aboutWhom(sample).npi))) unused = sample;
  await change(db, accountId, today, () => ({ answers: unused, registry: null }));
}

/**
 * Takes up an invitation: ties it to this account and fills in what the plan already knew. A draft somebody has started
 * is theirs, so nothing in it is ever replaced.
 */
export async function startInvited(db: Db, accountId: string, code: string | undefined, now = new Date()): Promise<{ ok: true; next: StepId | null } | Refusal> {
  const today = dayIn(now);
  const no = (error: string) => ({ ok: false as const, error });
  const letter = await findByCode(db, code);
  if (!code || !letter) return no("This link is no longer valid. Ask the person who sent it for a new one.");
  if (await alreadySent(db, accountId, letter.npi)) return no(ALREADY_SENT);
  const { npi } = (await loadDraft(db, accountId)).answers;
  if (npi !== "" && npi !== letter.npi) return no(`You already started an application with a different NPI number, ${npi}. Finish that one first, or change its number to the one on your invitation.`);
  if (!(await takeUp(db, code, accountId, today))) return no("Someone else has used this invitation. Ask the person who sent it for a new link.");
  await chooseApplicant(db, accountId, "person", now);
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
export const shownMark = (answers: Answers) => sha256([statementFor(answers), answers, printed(answers, null)]);

export interface Signing {
  typedName: string;
  password: string;
  agreed: boolean;
  /** The mark of the answers on the page they signed. */
  shown: string;
}

const SIGNED_OUT = refusal("You were signed out. Sign in again. Your answers are still here.");

export async function sign(desk: Desk, input: Signing, now = new Date()): Promise<{ ok: true; caseId: string } | Refusal> {
  const account = await findAccount(desk);
  if (!account) return SIGNED_OUT;
  const today = dayIn(now);
  const typedName = oneLine(input.typedName);
  const refused = (draft: Draft): string | null => {
    if (!draft.started) return "There is nothing to sign here. You may have already sent it.";
    const open = openStep(draft.answers, today);
    if (open) return `One question is still open: ${STEPS.find((s) => s.id === open)!.title}.`;
    if (shownMark(draft.answers) !== input.shown) return "Your answers changed after this page was opened. Please review them again.";
    if (!input.agreed) return "Check the box to agree to sign electronically.";
    const { signer } = aboutWhom(draft.answers);
    if (!sameName(typedName, signer)) return `Type your name as it appears on the application: ${signer}.`;
    return null;
  };
  const before = refused(await loadDraft(desk.db, account.id));
  if (before) return { ok: false, error: before };

  const wrong = await passwordToSign(desk, account, input.password);
  if (wrong) return wrong;

  return desk.db.transaction(async (tx) => {
    if (!(await stillSignedIn(tx, account))) return SIGNED_OUT;
    const [row] = await tx.query<DraftRow>("select answers, registry from credentialing.application_draft where account_id = $1 for update", [account.id]);
    const draft = draftOf(row);
    const problem = refused(draft);
    if (problem) return { ok: false, error: problem };
    if ((await countSent(tx, account.id)) >= MOST.applications) return { ok: false, error: `One account can send ${MOST.applications} applications here, and you have.` };
    const ws = await deskOf(tx, account.id);
    const { npi } = aboutWhom(draft.answers);
    if (await alreadySent(tx, account.id, npi)) return { ok: false, error: ALREADY_SENT };
    const caseId = await receive(tx, ws, account, draft, typedName, desk.addressMark, now);
    await tx.query("delete from credentialing.application_draft where account_id = $1", [account.id]);
    await noteSent(tx, account.id, npi, today);
    return { ok: true, caseId };
  });
}

/** Whom the file is about, from what they answered. */
function subjectOf(key: string, answers: Answers): Subject {
  if (answers.applicant === "organization") {
    const organization: Organization = {
      kind: "organization",
      id: key,
      name: answers.orgName,
      npi: answers.orgNpi,
      facilityType: answers.orgType,
      ...(isOperator(answers.operatedBy) && { operatedBy: answers.operatedBy }),
      locations: answers.sites.map((site, i) => ({ id: `${key}-place-${i + 1}`, name: site.name, city: site.city, state: "OK", tribalProgram: false, employed: false })),
      owners: answers.owners.map((owner, i) => ({ id: `${key}-owner-${i + 1}`, name: owner.name, share: Number(owner.share) })),
      staff: [], // the roster comes later, from the coordinator
    };
    return organization;
  }
  const practitioner: Practitioner = {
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
  return practitioner;
}

/** Puts a signed application on the desk: who it is about, the form, what it says, and what the registry said. */
async function receive(tx: Db, ws: string, account: Account, { answers, registry }: Draft, typedName: string, addressMark: string | null, now: Date): Promise<string> {
  const today = dayIn(now);
  const key = newKey(randomUUID().slice(0, 8));
  const subject = subjectOf(key, answers);
  const organization = subject.kind === "organization";
  const { npi, signer } = aboutWhom(answers);
  await insert(tx, "provider", [rows.providerRow(ws, subject)]);
  await insert(tx, "location", rows.locationRows(ws, subject));
  await insert(tx, "provider_location", rows.providerLocationRows(ws, subject));
  await insert(tx, "owner", rows.ownerRows(ws, subject));
  await insert(tx, "credential_case", [rows.caseRow(ws, { id: key, reason: "initial", receivedOn: today, assignedTo: coordinatorFor(subject.kind), subject })]);
  await insert(tx, "person", [rows.personRow(ws, { id: key, name: signer, role: "applicant", caseId: key })]);

  const form = organization ? { kind: "ownership" as const, title: "Facility application and owners" } : { kind: "application" as const, title: "Application" };
  const document = { id: `${key}-form`, ...form, target: null, body: printed(answers, today), receivedOn: today, requestId: null };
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

  const statement = statementFor(answers);
  const lines: Omit<rows.AuditEntry, "at">[] = [
    {
      actor: key,
      action: "received",
      caseId: key,
      summary: "Signed the application and sent it.",
      detail: { document: document.id, statement: statement.version },
    },
  ];
  if (registry?.npi === npi) {
    const check = {
      id: randomUUID(),
      requirementId: organization ? "facility_identity" : "identity",
      target: null,
      source: "nppes" as const,
      outcome: registry.outcome,
      answer: registry.answer,
      checkedOn: registry.askedOn,
      method: "automatic" as const,
      reference: null,
      checkedBy: null,
    };
    await insert(tx, "source_check", [rows.checkRow(ws, key, check)]);
    lines.push({
      actor: "system",
      action: "checked",
      caseId: key,
      summary: `Looked up this number in the NPI registry on ${longDate(registry.askedOn)}. ${registry.outcome === "down" ? "It did not respond." : "It returned a result."}`,
      detail: { check: check.id },
    });
  }
  await writeLog(tx, ws, now, ...lines);
  await notifyAboutChange(tx, ws, key, null, now);

  await keepSignature(tx, ws, key, { accountId: account.id, typedName, statement, answers, document: document.body, signedAt: now.toISOString(), addressMark });
  return key;
}

interface Signed {
  accountId: string;
  typedName: string;
  statement: Statement;
  answers: Answers;
  document: string;
  signedAt: string;
  addressMark: string | null;
}

/** The applications this account has sent. The plan asks for a full review, so signing one uses up none of them. */
export async function countSent(tx: Db, accountId: string): Promise<number> {
  const [{ sent }] = await tx.query<{ sent: number }>(
    `select count(*)::int as sent from credentialing.signed_application s join credentialing.credential_case c on c.workspace_id = s.workspace_id and c.id = s.case_id
     where s.account_id = $1 and c.reason = 'initial'`,
    [accountId],
  );
  return sent;
}

/** What was signed, by whom, when and how, with a fingerprint of all of it. */
export async function keepSignature(tx: Db, ws: string, caseId: string, { statement, ...rest }: Signed): Promise<void> {
  const signed = { ...rest, statementVersion: statement.version, statement: `${statement.says} ${statement.agrees}` };
  await insert(tx, "signed_application", [
    {
      workspace_id: ws,
      case_id: caseId,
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
}

export interface SignedApplication {
  workspaceId: string;
  caseId: string;
  /** Whom it is about. For a clinician that is the person who signed. */
  about: string;
  organization: boolean;
  /** Can its NPI number belong to somebody real? Then no paper is ever made up for it. */
  real: boolean;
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
    about: aboutWhom({ ...EMPTY, ...signed.answers }).name,
    organization: signed.answers.applicant === "organization",
    real: couldBeReal(aboutWhom({ ...EMPTY, ...signed.answers }).npi),
    typedName: signed.typedName,
    statement: signed.statement,
    document: signed.document,
    signedAt: signed.signedAt,
    intact: sha256(signed) === hash,
  }));
}
