// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { oneLine, sameName } from "@/domain/application";
import { openRequest } from "@/domain/evaluate/requests";
import { formsOn } from "@/domain/evaluate/signed-form";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import { answersOf, formLine, printReview, reviewProblems, reviewReadings, reviewStatement, waitsForSignature, type Known, type Signing } from "@/domain/review";
import type { CaseDocument, Reading } from "@/domain/types";
import { stillSignedIn, type Account } from "./accounts";
import { keepSignature } from "./applications";
import { startOf } from "./carry";
import type { Context, Result } from "./context";
import { must, onFile, openFile } from "./unit-of-work";


/** A placeholder date, because the hash doesn't cover the answers or the day of signing. */
const NO_DAY = "2000-01-01";
/**
 * A hash of what the provider saw when they signed: the text of the form without their answers, and the earlier "yes"
 * answers that a new "no" would take back. It changes if any of these change.
 */
const markOf = (known: Known, signing: Signing) => sha256([printReview(known, answersOf(known, {}, NO_DAY), NO_DAY, signing), known.saidYes]);
/** `before` is the forms signed so far, newest first. */
export const reviewMark = (known: Known, before: CaseDocument[]) => markOf(known, { again: false, before: before.map((form) => form.body) });
export const againMark = (known: Known, before: CaseDocument[]) => markOf(known, { again: true, before: before.map((form) => form.body) });

export interface SigningReview {
  typed: Record<string, string>;
  typedName: string;
  agreed: boolean;
  shown: string;
}

/**
 * Checks a form for recredentialing or for applying again, and returns the answers. Throws if something is missing or
 * wrong.
 */
export function signedAnswers(known: Known, input: Omit<SigningReview, "shown">, today: string) {
  const answers = answersOf(known, input.typed, today);
  const [wrong] = reviewProblems(known, input.typed, today);
  must(!wrong, wrong?.text ?? "");
  must(input.agreed, "Check the box to agree to sign electronically.");
  const signer = known.subject.kind === "organization" ? answers.officer : known.subject.name;
  must(sameName(input.typedName, signer), `Type your name as it appears on the form: ${signer}.`);
  return { answers, signer, typedName: oneLine(input.typedName) };
}

/** The provider typed these values, so no AI reads them. Each one still has to appear on the form. */
export const typedOn = (body: string, documentId: string, reader: string, said: ReturnType<typeof reviewReadings>): Reading[] =>
  said.map((one) => ({ ...one, id: randomUUID(), documentId, readBy: "person", reader, grounded: isGrounded(body, one) }));

/** `account` is the signed-in account, for a provider who applied on this site. It is null for the sample files. */
export const signReview = (ctx: Context, caseId: string, input: SigningReview, account: { account: Account; addressMark: string | null } | null = null): Promise<Result> =>
  onFile(ctx, "sign a recredentialing form", caseId, ["applicant"], async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    must(waitsForSignature(file, state), "There is nothing to sign right now.");
    const { subject } = file.record;
    const organization = subject.kind === "organization";
    const { known, before } = await startOf(tx, ws, file);
    must(input.shown === reviewMark(known, before), "Your information changed after this page was opened. Please review it again.");
    const { answers, typedName } = signedAnswers(known, input, today);

    const line = formLine(state)!;
    // If the plan takes too long, the form expires and has to be signed again. The earlier form stays on file and is
    // printed under the new one.
    const body = printReview(known, answers, today, { again: false, before: before.map((form) => form.body) });
    const signed = formsOn(file).length;
    const document = {
      id: signed === 0 ? `${caseId}-form` : `${caseId}-form-${signed + 1}`,
      kind: organization ? ("ownership" as const) : ("application" as const),
      title: "Recredentialing form",
      target: null,
      body,
      receivedOn: today,
      requestId: openRequest(file, line.requirement.id, null)?.id ?? null,
    };
    await insert(tx, "document", [rows.documentRow(ws, caseId, document)]);
    await insert(tx, "reading", typedOn(body, document.id, caseId, reviewReadings(answers, today)).map((reading) => rows.readingRow(ws, caseId, reading)));

    const statement = reviewStatement(organization, signed > 0);
    await log("review_signed", "Answered the recredentialing questions and signed.", { document: document.id, statement: statement.version });
    if (account) {
      must(await stillSignedIn(tx, account.account), "You were signed out. Sign in again.");
      const mine = await tx.query(
        `select from credentialing.signed_application s join credentialing.credential_case c on c.workspace_id = s.workspace_id and c.id = s.case_id
         where s.workspace_id = $1 and s.account_id = $2 and c.provider_id = $3`,
        [ws, account.account.id, subject.id],
      );
      must(mine.length > 0, "This is not yours to sign.");
      await keepSignature(tx, ws, caseId, { accountId: account.account.id, typedName, statement, answers, document: body, signedAt: ctx.now.toISOString(), addressMark: account.addressMark });
    }
    return "Signed and sent. We will now check every source again.";
  });
