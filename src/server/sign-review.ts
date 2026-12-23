// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { sameName } from "@/domain/application";
import { openRequest } from "@/domain/evaluate";
import { isGrounded } from "@/domain/ground";
import { sha256 } from "@/domain/hash";
import { answersOf, formLine, printReview, profileOf, reviewProblems, reviewReadings, reviewStatement, waitsForSignature } from "@/domain/review";
import type { Subject } from "@/domain/types";
import type { Account } from "./accounts";
import { keepSignature } from "./applications";
import { must, onFile, openFile, type Context, type Result } from "./commands";

/** The provider signs the full review that the monthly check has opened. */

/** What they saw when they signed. If it changes in the meantime, the mark no longer fits. */
export const reviewMark = (subject: Subject) => sha256([profileOf(subject), reviewStatement(subject.kind === "organization")]);

export interface SigningReview {
  /** Every box of the form, by name. */
  typed: Record<string, string>;
  typedName: string;
  agreed: boolean;
  shown: string;
}

/** `account` is whoever is signed in, for a provider who applied on this site. The sample files have none. */
export const signReview = (ctx: Context, caseId: string, input: SigningReview, account: { account: Account; addressMark: string | null } | null = null): Promise<Result> =>
  onFile(ctx, "sign a full review", caseId, ["applicant"], async ({ tx, ws, today, file, state, log }) => {
    openFile(file);
    must(waitsForSignature(file, state), "There is nothing to sign here.");
    const { subject } = file.record;
    const organization = subject.kind === "organization";
    must(input.shown === reviewMark(subject), "What we have about you changed after this page was opened. Read it again.");
    const answers = answersOf(subject, input.typed, today);
    const [wrong] = reviewProblems(subject.kind, answers, today);
    must(!wrong, wrong?.text ?? "");
    must(input.agreed, "Tick the box first. It says that you agree to sign here.");
    const signer = organization ? answers.officer : subject.name;
    must(sameName(input.typedName, signer), `Type your name as it is on the form: ${signer}.`);

    const line = formLine(state)!;
    const body = printReview(subject, answers, today);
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
    // They typed it, so no AI has to read it. It still has to be on the page, like any other reading.
    const readings = reviewReadings(answers, today).map((reading) => ({ ...reading, id: randomUUID(), documentId: document.id, readBy: "person" as const, reader: caseId, grounded: isGrounded(body, reading) }));
    await insert(tx, "reading", readings.map((reading) => rows.readingRow(ws, caseId, reading)));

    const statement = reviewStatement(organization);
    await log("review_signed", "Answered the questions of the full review and signed.", { document: document.id, statement: statement.version });
    if (account) {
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
