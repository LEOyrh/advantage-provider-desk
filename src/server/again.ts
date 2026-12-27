// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { loadMemberships } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import type { Answers } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { SAID_ANEW, againStatement, askedNow, printReview, reviewReadings } from "@/domain/review";
import type { CaseFile, CaseReason, Membership } from "@/domain/types";
import { findAccount, passwordToSign, stillSignedIn, type Account, type Desk as AccountDesk } from "./accounts";
import { writeLog } from "./activity-log";
import { MOST, countSent, keepSignature } from "./applications";
import { formOn, isNewer, startOf, stillWrong, takeAlong } from "./carry";
import type { Context, Refusal } from "./context";
import { must, onFile } from "./unit-of-work";
import { notifyAboutChange } from "./notices";
import { againMark, signedAnswers, typedOn, type SigningReview } from "./sign-review";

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

/** The form on it says everything that nobody asks for twice. The full review of a person leaves out their jobs. */
const isWhole = (file: CaseFile): boolean => {
  const form = formOn(file);
  return form !== null && (file.record.subject.kind === "organization" || file.readings.some((r) => r.documentId === form.id && r.field === "job"));
};

/** Why they cannot apply again with this file, or null when they can. `files` is every file about them. */
export function whyNotAgain(file: CaseFile, files: CaseFile[], member: Pick<Membership, "status"> | null): string | null {
  if (!file.decision) return "This file is still open.";
  if (!formOn(file)) return "This file has no application.";
  if (!isWhole(file)) return "Recredentialing does not ask about work history, so it cannot replace an application.";
  // An older form does not know who has bought a part of a hospital since, and what was wrong with them would be lost.
  if (files.some((one) => isNewer(one, file) && isWhole(one))) return "There is already a newer application.";
  if (member?.status === "active") return "This provider is already in the network.";
  if (files.some((one) => !one.decision)) return "Another file for this provider is still open.";
  // Each form has all the ones before it under it, so without an end they would grow and grow.
  if (files.filter((one) => one.record.reason === "initial").length >= MOST.applications) return `This provider has applied ${MOST.applications} times, which is the limit in this demo.`;
  return null;
}

type Opened = { ok: true; caseId: string } | Refusal;

/** `account` is whoever is signed in, for a file somebody signed on this site. The sample files have none. */
export async function applyAgain(ctx: Context, caseId: string, input: SigningReview, account: { account: Account; addressMark: string | null } | null = null): Promise<Opened> {
  const id = `file-${randomUUID().slice(0, 8)}`;
  const result = await onFile(ctx, "apply again", caseId, ["applicant"], async ({ tx, ws, today, file, log }) => {
    if (account) must((await countSent(tx, account.account.id)) < MOST.applications, `You have reached the limit of ${MOST.applications} applications for one account.`);
    // The way it was decided. A paper that was good that day is the one to take along.
    const { files, known, before: signedBefore } = await startOf(tx, ws, file);
    const refusal = whyNotAgain(file, files, await membershipOf(tx, ws, file.record.subject.id));
    must(!refusal, refusal ?? "");
    const then = evaluate(file, file.decision!.decidedOn);
    const form = formOn(file)!;
    must(input.shown === againMark(known, signedBefore), "The application changed after this page was opened. Please review it again.");
    const { answers, signer: name, typedName } = signedAnswers(known, input, today);

    const { subject, assignedTo } = file.record;
    const statement = againStatement(subject.kind === "organization");
    const body = printReview(known, answers, today, { again: true, before: signedBefore.map((one) => one.body) });
    await insert(tx, "credential_case", [rows.caseRow(ws, { id, reason: "initial", receivedOn: today, assignedTo, subject, follows: caseId })]);
    await insert(tx, "person", [rows.personRow(ws, { id, name, role: "applicant", caseId: id })]);

    // A letter that the plan has asked for is a paper as well.
    const papers = [...new Set(then.lines.flatMap((line) => [...line.documents, ...line.letters]))];
    const along = takeAlong(file, papers, id);
    const signed = along.copyOf.get(form.id)!;
    await insert(tx, "document", along.documents.map((document) => rows.documentRow(ws, id, document.id === signed ? { ...document, body, receivedOn: today } : document)));
    // What they say today takes the place of what they said then. Only the jobs and the like are not asked again.
    const said = typedOn(body, signed, id, reviewReadings(answers, today));
    const anew = new Set([...SAID_ANEW, ...said.map((r) => r.field)]);
    const readings = [...along.readings.filter((r) => r.documentId !== signed || !anew.has(r.field)), ...said];
    await insert(tx, "reading", readings.map((r) => rows.readingRow(ws, id, r)));

    const wrong = stillWrong(files, id);
    await insert(tx, "source_check", wrong.map((check) => rows.checkRow(ws, id, check)));

    const copied = papers.length === 1 ? "The application was" : `The application and ${papers.length - 1} other documents were`;
    const issues =
      wrong.length === 1 ? "One source result that raised an issue on that file was" : `${wrong.length} source results that raised an issue on that file were`;
    await writeLog(tx, ws, ctx.now, {
      actor: id,
      action: "received",
      caseId: id,
      summary: `Applied again. ${copied} copied from the earlier file.${wrong.length > 0 ? ` ${issues} copied too.` : ""}`,
      detail: { follows: caseId, statement: statement.version, earlier: wrong.map((check) => check.copyOf) },
    });
    await log("applied_again", "Applied again. A new file was opened.", { file: id });
    if (account) {
      must(await stillSignedIn(tx, account.account), "You were signed out. Sign in again.");
      const [before] = await tx.query<{ answers: Answers }>(
        `select answers from credentialing.signed_application where account_id = $1 and workspace_id = $2 and case_id = $3
         order by signed_at desc limit 1`,
        [account.account.id, ws, caseId],
      );
      must(before, "This is not your application.");
      await keepSignature(tx, ws, id, {
        accountId: account.account.id,
        typedName,
        statement,
        answers: { ...before.answers, ...askedNow(subject.kind, answers) },
        document: body,
        signedAt: ctx.now.toISOString(),
        addressMark: account.addressMark,
      });
    }
    await notifyAboutChange(tx, ws, id, null, ctx.now);
    return "Signed and sent.";
  });
  return result.ok ? { ok: true, caseId: id } : result;
}

/** The password of whoever signs on their own desk. */
export async function confirmPassword(desk: AccountDesk, password: string): Promise<{ ok: true; account: Account; addressMark: string | null } | Refusal> {
  const account = await findAccount(desk);
  if (!account) return { ok: false, error: "You were signed out. Sign in again." };
  const wrong = await passwordToSign(desk, account, password);
  return wrong ?? { ok: true, account, addressMark: desk.addressMark };
}
