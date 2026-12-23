// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadMemberships, type Membership } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { againStatement, sameName, type Answers } from "@/domain/application";
import { evaluate, type Evaluation } from "@/domain/evaluate";
import { dateLine } from "@/domain/form";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import type { CaseDocument, CaseFile, CaseReason, Reading } from "@/domain/types";
import { checkPassword, emailMark, findAccount, stillSignedIn, writeEvent, type Account, type Desk as AccountDesk } from "./accounts";
import { MOST, keepSignature } from "./applications";
import { takeAlong } from "./carry";
import { must, onFile, safeText, type Context, type Result } from "./commands";
import { tellNews } from "./notices";

/**
 * Applying again, after a no or after a place in the network has ended. The papers come along and nothing else does:
 * every source is asked again, and somebody reviews every line again. The applicant signs the application again,
 * because a signature is about one day.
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

const NOTHING = "Nothing.";

/** What they saw when they signed. If it changes in the meantime, the mark no longer fits. */
export const againMark = (form: CaseDocument) => sha256([form.id, form.body]);

export interface SigningAgain {
  typedName: string;
  agreed: boolean;
  /** What has changed since the last time, in their words. It becomes part of what they sign. */
  changed: string;
  shown: string;
}

type Opened = { ok: true; caseId: string } | Extract<Result, { ok: false }>;

/** `account` is whoever is signed in, for a file somebody signed on this site. The sample files have none. */
export async function applyAgain(ctx: Context, caseId: string, input: SigningAgain, account: { account: Account; addressMark: string | null } | null = null): Promise<Opened> {
  const id = `file-${randomUUID().slice(0, 8)}`;
  const result = await onFile(ctx, "apply again", caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    // The way it was decided. A paper that was good that day is the one to take along.
    const then = file.decision ? evaluate(file, file.decision.decidedOn) : null;
    const form = then && formOn(then);
    const refusal = whyNotAgain(file, form, await otherFiles(tx, ws, file.record), await membershipOf(tx, ws, file.record.subject.id));
    must(!refusal, refusal ?? "");
    must(input.shown === againMark(form!), "The application changed after this page was opened. Read it again.");
    must(input.agreed, "Tick the box first. It says that you agree to sign here.");
    const { name } = ctx.person;
    must(sameName(input.typedName, name), `Type your name as it is on the application: ${name}.`);
    const changed = input.changed.trim() ? safeText(input.changed, 5, "What has changed") : NOTHING;
    const changedLine = `What has changed since then: ${changed}`;

    const { subject, assignedTo } = file.record;
    const statement = againStatement(subject.kind === "organization");
    const body = [form!.body.trimEnd(), "", "SIGNED AGAIN", changedLine, `${statement.says} ${statement.agrees}`, `Signed: ${name}`, dateLine(today)].join("\n");
    await insert(tx, "credential_case", [rows.caseRow(ws, { id, reason: "initial", receivedOn: today, assignedTo, subject, follows: caseId })]);
    await insert(tx, "person", [rows.personRow(ws, { id, name, role: "applicant", caseId: id })]);

    const papers = [...new Set(then!.lines.flatMap((line) => line.documents))];
    const along = takeAlong(file, papers, id);
    const signed = along.copyOf.get(form!.id)!;
    await insert(tx, "document", along.documents.map((document) => rows.documentRow(ws, id, document.id === signed ? { ...document, body, receivedOn: today } : document)));
    // The day of the signature is today, and what has changed is what they say today.
    const readings = along.readings.filter((r) => !(r.documentId === signed && ["attestation_date", "changes"].includes(r.field)));
    const said = [{ field: "attestation_date", value: today, quote: dateLine(today) }, ...(changed === NOTHING ? [] : [{ field: "changes", value: changed, quote: changedLine }])];
    readings.push(...said.map((one): Reading => ({ ...one, id: randomUUID(), documentId: signed, readBy: "person", reader: id, grounded: isGrounded(body, one) })));
    await insert(tx, "reading", readings.map((r) => rows.readingRow(ws, id, r)));

    const at = ctx.now.toISOString();
    await insert(tx, "audit_event", [
      rows.auditRow(ws, { at, actor: id, action: "received", caseId: id, summary: `Applied again. ${papers.length === 1 ? "The application comes" : `The application and ${papers.length - 1} other papers come`} from the file before.`, detail: { follows: caseId, statement: statement.version } }),
    ]);
    await log("applied_again", "Applied again. It is a new file.", { file: id });
    if (account) {
      must(await stillSignedIn(tx, account.account), "You were signed out. Sign in again.");
      const mine = await tx.query<{ caseId: string; answers: Answers }>(`select case_id as "caseId", answers from credentialing.signed_application where account_id = $1`, [account.account.id]);
      const before = mine.find((one) => one.caseId === caseId);
      must(before, "This is not your application.");
      must(mine.length < MOST.applications, `One account can send ${MOST.applications} applications here, and you have.`);
      await keepSignature(tx, ws, id, { accountId: account.account.id, typedName: name, statement, answers: before.answers, document: body, signedAt: at, addressMark: account.addressMark });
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
