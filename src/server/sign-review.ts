// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { sameName } from "@/domain/application";
import { openRequest, ownership, saidYes } from "@/domain/evaluate";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import { answersOf, formLine, printReview, profileOf, reviewProblems, reviewReadings, reviewStatement, waitsForSignature, type Known } from "@/domain/review";
import type { CaseFile, Reading } from "@/domain/types";
import { stillSignedIn, type Account } from "./accounts";
import { keepSignature } from "./applications";
import { must, onFile, openFile, type Context, type Result } from "./commands";

/** The provider signs the full review that the monthly check has opened. */

/** What the plan knows about them, from the profile and from the form on this file, if there is one. */
export const knownOn = (file: CaseFile): Known => ({
  subject: file.record.subject,
  owners: ownership(file).map(({ name, share }) => ({ name, share: String(share) })),
  saidYes: saidYes(file),
});

/** What they saw when they signed. If it changes in the meantime, the mark no longer fits. */
export const reviewMark = (known: Known) => sha256([profileOf(known), reviewStatement(known.subject.kind === "organization")]);

export interface SigningReview {
  /** Every box of the form, by name. */
  typed: Record<string, string>;
  typedName: string;
  agreed: boolean;
  shown: string;
}

/** Everything a person has to do before the form counts, for a full review and for applying again. Gives back what they answered. */
export function signedAnswers(known: Known, input: Omit<SigningReview, "shown">, today: string) {
  const answers = answersOf(known, input.typed, today);
  const [wrong] = reviewProblems(known, input.typed, today);
  must(!wrong, wrong?.text ?? "");
  must(input.agreed, "Tick the box first. It says that you agree to sign here.");
  const signer = known.subject.kind === "organization" ? answers.officer : known.subject.name;
  must(sameName(input.typedName, signer), `Type your name as it is on the form: ${signer}.`);
  return { answers, signer };
}

/** They typed it, so no AI has to read it. It still has to be on the page, like any other reading. */
export const typedOn = (body: string, documentId: string, reader: string, said: ReturnType<typeof reviewReadings>): Reading[] =>
  said.map((one) => ({ ...one, id: randomUUID(), documentId, readBy: "person", reader, grounded: isGrounded(body, one) }));

/** `account` is whoever is signed in, for a provider who applied on this site. The sample files have none. */
export const signReview = (ctx: Context, caseId: string, input: SigningReview, account: { account: Account; addressMark: string | null } | null = null): Promise<Result> =>
  onFile(ctx, "sign a full review", caseId, ["applicant"], async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    must(waitsForSignature(file, state), "There is nothing to sign here.");
    const { subject } = file.record;
    const organization = subject.kind === "organization";
    const known = knownOn(file);
    must(input.shown === reviewMark(known), "What we have about you changed after this page was opened. Read it again.");
    const { answers } = signedAnswers(known, input, today);

    const line = formLine(state)!;
    const body = printReview(known, answers, today);
    const document = {
      id: `${caseId}-form`,
      kind: organization ? ("ownership" as const) : ("application" as const),
      title: "Full review",
      target: null,
      body,
      receivedOn: today,
      requestId: openRequest(file, line.requirement.id, null)?.id ?? null,
    };
    await insert(tx, "document", [rows.documentRow(ws, caseId, document)]);
    await insert(tx, "reading", typedOn(body, document.id, caseId, reviewReadings(answers, today)).map((reading) => rows.readingRow(ws, caseId, reading)));

    const statement = reviewStatement(organization);
    await log("review_signed", "Answered the questions of the full review and signed.", { document: document.id, statement: statement.version });
    if (account) {
      must(await stillSignedIn(tx, account.account), "You were signed out. Sign in again.");
      const mine = await tx.query(
        `select from credentialing.signed_application s join credentialing.credential_case c on c.workspace_id = s.workspace_id and c.id = s.case_id
         where s.workspace_id = $1 and s.account_id = $2 and c.provider_id = $3`,
        [ws, account.account.id, subject.id],
      );
      must(mine.length > 0, "This is not yours to sign.");
      await keepSignature(tx, ws, caseId, { accountId: account.account.id, typedName: input.typedName, statement, answers, document: body, signedAt: ctx.now.toISOString(), addressMark: account.addressMark });
    }
    return "Signed and sent. We ask every source again now.";
  });
