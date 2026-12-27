// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ComponentProps } from "react";
import type { ApplicantView } from "@/components/applicant";
import type { Evaluation } from "@/domain/evaluate/line";
import { dayIn } from "@/domain/dates";
import { reviewStatement, waitsForSignature } from "@/domain/review";
import type { CaseFile } from "@/domain/types";
import { trialPassword } from "@/server/accounts";
import { membershipOf, whyNotAgain, type otherFiles } from "@/server/again";
import { formOn, startOf } from "@/server/carry";
import { currentAccount, getDesk } from "@/server/desk";
import type { Session } from "@/server/session";
import { againMark, reviewMark } from "@/server/sign-review";

/**
 * Loads the data for the applicant's page: their file, what happened after the decision, and the forms they can sign
 * now.
 */
export async function loadApplicantView(
  { db, workspaceId, person, now, owned }: Session,
  file: CaseFile,
  state: Evaluation,
  others: Awaited<ReturnType<typeof otherFiles>>,
): Promise<ComponentProps<typeof ApplicantView>> {
  const { id, subject, dueOn } = file.record;
  const today = dayIn(now);
  const member = await membershipOf(db, workspaceId, subject.id);
  const waits = waitsForSignature(file, state);
  const start = file.decision || waits ? await startOf(db, workspaceId, file) : null;
  const account = owned ? await currentAccount() : null;
  const next = others.find((one) => one.follows === id);
  const password = account ? trialPassword((await getDesk()).secret, account) : ("not asked" as const);
  const { says, agrees } = reviewStatement(subject.kind === "organization", formOn(file) !== null);
  return {
    file,
    state,
    owned,
    since: { endedOn: member?.endedOn ?? null, appliedAgainOn: next?.receivedOn ?? null },
    again:
      start && whyNotAgain(file, start.files, member) === null
        ? { known: start.known, before: start.before, today, signer: person.name, shown: againMark(start.known, start.before), password }
        : null,
    review:
      start && dueOn && waits
        ? { known: start.known, before: start.before, dueOn, today, signer: subject.name, says, agrees, shown: reviewMark(start.known, start.before), password }
        : null,
  };
}
