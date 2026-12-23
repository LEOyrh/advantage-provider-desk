// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadFiles, loadMemberships, type Membership } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import type { Answers } from "@/domain/application";
import { evaluate, type Evaluation } from "@/domain/evaluate";
import { sha256 } from "@/domain/hash";
import { SAID_ANEW, againStatement, askedNow, printReview, profileOf, reviewReadings, type Known } from "@/domain/review";
import type { CaseDocument, CaseFile, CaseReason } from "@/domain/types";
import { checkPassword, emailMark, findAccount, stillSignedIn, writeEvent, type Account, type Desk as AccountDesk } from "./accounts";
import { MOST, keepSignature } from "./applications";
import { stillWrong, takeAlong } from "./carry";
import { must, onFile, type Context, type Result } from "./commands";
import { tellNews } from "./notices";
import { knownOn, signedAnswers, typedOn, type SigningReview } from "./sign-review";

/**
 * Applying again, after a no or after a place in the network has ended. The papers come along, and so does what was
 * wrong: a suspension on the file before is still something to weigh. Everything else starts over. The applicant answers
 * the questions again and signs, every source is asked again, and somebody reviews every line again.
 */

export interface OtherFile {
  id: string;
  reason: CaseReason;
  receivedOn: string;
  follows: string | null;
  outcome: "approved" | "declined" | null;
  decidedOn: string | null;
}

/** The other files about the same provider, oldest first. */
export const otherFiles = (db: Db, ws: string, { id, subject }: CaseFile["record"]): Promise<OtherFile[]> =>
  db.query<OtherFile>(
    `select c.id, c.reason, c.received_on::text as "receivedOn", c.follows, d.outcome, d.decided_on::text as "decidedOn"
     from credentialing.credential_case c left join credentialing.decision d on d.workspace_id = c.workspace_id and d.case_id = c.id
     where c.workspace_id = $1 and c.provider_id = $2 and c.id <> $3 order by c.received_on, d.decided_on nulls last, c.id`,
    [ws, subject.id, id],
  );

export const membershipOf = async (db: Db, ws: string, providerId: string) => (await loadMemberships(db, ws)).find((m) => m.providerId === providerId) ?? null;

/** The signed form on a file. */
export const formOn = (state: Evaluation): CaseDocument | null => state.lines.find(({ requirement: { id } }) => id === "application" || id === "facility_application")?.documents.at(-1) ?? null;

/** Why they cannot apply again with this file, or null when they can. */
export function whyNotAgain(file: CaseFile, form: CaseDocument | null, others: OtherFile[], member: Pick<Membership, "status"> | null): string | null {
  if (!file.decision) return "This file is still open.";
  if (!form) return "There is no application on this file.";
  if (file.record.subject.kind === "practitioner" && !file.readings.some((r) => r.documentId === form.id && r.field === "job")) return "A full review does not ask about earlier jobs, so it cannot stand in for an application.";
  if (others.some((one) => one.follows === file.record.id)) return "There is a newer application already.";
  if (member?.status === "active") return "They are in the network.";
  if (others.some((one) => one.outcome === null)) return "Another file about them is still open.";
  return null;
}

/** What they saw when they signed. If it changes in the meantime, the mark no longer fits. */
export const againMark = (known: Known, form: CaseDocument) => sha256([profileOf(known), form.id, form.body, againStatement(known.subject.kind === "organization")]);

type Opened = { ok: true; caseId: string } | Extract<Result, { ok: false }>;

/** `account` is whoever is signed in, for a file somebody signed on this site. The sample files have none. */
export async function applyAgain(ctx: Context, caseId: string, input: SigningReview, account: { account: Account; addressMark: string | null } | null = null): Promise<Opened> {
  const id = `file-${randomUUID().slice(0, 8)}`;
  const result = await onFile(ctx, "apply again", caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    // The way it was decided. A paper that was good that day is the one to take along.
    const then = file.decision ? evaluate(file, file.decision.decidedOn) : null;
    const form = then && formOn(then);
    const others = await otherFiles(tx, ws, file.record);
    const refusal = whyNotAgain(file, form, others, await membershipOf(tx, ws, file.record.subject.id));
    must(!refusal, refusal ?? "");
    const known = knownOn(file);
    must(input.shown === againMark(known, form!), "The application changed after this page was opened. Read it again.");
    const { answers, signer: name } = signedAnswers(known, input, today);

    const { subject, assignedTo } = file.record;
    const statement = againStatement(subject.kind === "organization");
    const body = printReview(known, answers, today, form!.body);
    await insert(tx, "credential_case", [rows.caseRow(ws, { id, reason: "initial", receivedOn: today, assignedTo, subject, follows: caseId })]);
    await insert(tx, "person", [rows.personRow(ws, { id, name, role: "applicant", caseId: id })]);

    // A letter that the plan has asked for is a paper as well.
    const papers = [...new Set(then!.lines.flatMap((line) => [...line.documents, ...line.letters]))];
    const along = takeAlong(file, papers, id);
    const signed = along.copyOf.get(form!.id)!;
    await insert(tx, "document", along.documents.map((document) => rows.documentRow(ws, id, document.id === signed ? { ...document, body, receivedOn: today } : document)));
    // What they say today takes the place of what they said then. Only the jobs and the like are not asked again.
    const said = typedOn(body, signed, id, reviewReadings(answers, today));
    const anew = new Set([...SAID_ANEW, ...said.map((r) => r.field)]);
    const readings = [...along.readings.filter((r) => r.documentId !== signed || !anew.has(r.field)), ...said];
    await insert(tx, "reading", readings.map((r) => rows.readingRow(ws, id, r)));

    const files = [file];
    for (const one of others) files.push(...(await loadFiles(tx, ws, one.id)));
    const wrong = stillWrong(files, id);
    await insert(tx, "source_check", wrong.map((check) => rows.checkRow(ws, id, check)));

    const at = ctx.now.toISOString();
    await insert(tx, "audit_event", [
      rows.auditRow(ws, { at, actor: id, action: "received", caseId: id, summary: `Applied again. ${papers.length === 1 ? "The application comes" : `The application and ${papers.length - 1} other papers come`} from the file before.${wrong.length > 0 ? ` So ${wrong.length === 1 ? "does an answer that was" : `do ${wrong.length} answers that were`} a problem there.` : ""}`, detail: { follows: caseId, statement: statement.version, earlier: wrong.map((check) => check.copyOf) } }),
    ]);
    await log("applied_again", "Applied again. It is a new file.", { file: id });
    if (account) {
      must(await stillSignedIn(tx, account.account), "You were signed out. Sign in again.");
      const mine = await tx.query<{ caseId: string; answers: Answers }>(`select case_id as "caseId", answers from credentialing.signed_application where account_id = $1`, [account.account.id]);
      const before = mine.find((one) => one.caseId === caseId);
      must(before, "This is not your application.");
      must(mine.length < MOST.applications, `One account can send ${MOST.applications} applications here, and you have.`);
      await keepSignature(tx, ws, id, { accountId: account.account.id, typedName: name, statement, answers: { ...before.answers, ...askedNow(subject.kind, answers) }, document: body, signedAt: at, addressMark: account.addressMark });
    }
    await tellNews(tx, ws, id, null, ctx.now);
    return "Signed and sent.";
  });
  return result.ok ? { ok: true, caseId: id } : result;
}

/** Whoever signs on their own desk types the password again, so that nobody else can sign for them. */
export async function confirmPassword(desk: AccountDesk, password: string): Promise<{ ok: true; account: Account; addressMark: string | null } | Extract<Result, { ok: false }>> {
  const account = await findAccount(desk);
  if (!account) return { ok: false, error: "You were signed out. Sign in again." };
  const entered = await checkPassword(desk, account, password);
  if (entered.stop) return entered.stop as Extract<Result, { ok: false }>;
  await writeEvent(desk.db, "password_confirmed", { account: account.id, mark: emailMark(desk.secret, account.email), address: desk.addressMark, about: entered.tried });
  return { ok: true, account, addressMark: desk.addressMark };
}
