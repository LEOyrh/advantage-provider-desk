// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadPeople } from "@/db/load";
import { proposedEndRow, insert } from "@/db/rows";
import { addDays, longDate } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { evidenceRecord } from "@/domain/evidence";
import { CLOCK } from "@/domain/policy";
import { cannotAnswer, cannotWithdraw, openDecline } from "@/domain/second-review";
import type { Person, ProposedDecline, Role } from "@/domain/types";
import type { Context } from "./context";
import { mustBeTheirs, onFile, safeText, type Desk } from "./unit-of-work";
import { noteDecision } from "./invitations";
import { screenWhereTheyWork } from "./screening";

/**
 * What can happen to a decline after the committee chair has signed it. Signing it is `decide`, in commands.ts. All of
 * them hold every file, as `decide` and the monthly check do, so one of two people who act at once always sees what the
 * other one did.
 */

const REVIEWERS: Role[] = ["medical_director", "committee_chair"];

const end = ({ tx, ws, file, today }: Desk, proposed: ProposedDecline, kind: "confirmed" | "sent_back" | "withdrawn", by: Person, reason: string | null = null) =>
  insert(tx, "proposed_decline_end", [proposedEndRow(ws, file.record.id, proposed.id, { kind, reason, by: by.id, on: today })]);

/** The second reviewer signs too, and from now on it is a decision. `proposalId` is the decline that was on their page. */
export const confirmDecline = (ctx: Context, caseId: string, proposalId: string) =>
  onFile(ctx, "confirm the decline", caseId, REVIEWERS, async (desk) => {
    const { tx, ws, today, file, state, log } = desk;
    const people = await loadPeople(tx, ws);
    mustBeTheirs(cannotAnswer(file, state, proposalId, ctx.person, people));
    const proposed = openDecline(file)!;
    const { subject } = file.record;
    await end(desk, proposed, "confirmed", ctx.person);
    await insert(tx, "decision", [
      {
        workspace_id: ws,
        case_id: caseId,
        outcome: "declined",
        route: "committee",
        decided_by: proposed.by,
        decided_on: today,
        reason: proposed.reason,
        grounds: proposed.grounds,
        review_in_months: null,
        votes_for: proposed.votesFor,
        votes_against: proposed.votesAgainst,
        no_conflicts: true,
        fairness_reviewer: proposed.reviewer,
        evidence_hash: proposed.evidenceHash,
        // As the chair saw it. It has not changed since, or this could not be confirmed.
        evidence: evidenceRecord(file, evaluate(file, proposed.on)),
      },
    ]);
    await tx.query("update credentialing.membership set status = 'ended', ended_on = $3::date where workspace_id = $1 and provider_id = $2 and status = 'active'", [ws, subject.id, today]);
    if (subject.kind === "practitioner") await screenWhereTheyWork(tx, ctx, subject.npi);
    await noteDecision(tx, ws, subject.npi);
    const noticeDueOn = addDays(today, CLOCK.denialNotice);
    const chair = people.find((p) => p.id === proposed.by)!.name;
    await log("decided", `Reviewed the decision to decline ${subject.name} for discrimination and confirmed it, so it is final. ${chair} gave this reason: ${proposed.reason}`, {
      proposal: proposed.id,
      evidenceHash: proposed.evidenceHash,
      votes: [proposed.votesFor, proposed.votesAgainst],
      noticeDueOn,
    });
    return `Confirmed. The decline is final. The written notice is due by ${longDate(noticeDueOn)}.`;
  }, "all");

/** The second reviewer does not confirm it, and says why. The chair decides again. */
export const sendBackDecline = (ctx: Context, caseId: string, proposalId: string, reason: string) =>
  onFile(ctx, "send the decline back", caseId, REVIEWERS, async (desk) => {
    const { tx, ws, file, state, log } = desk;
    const people = await loadPeople(tx, ws);
    mustBeTheirs(cannotAnswer(file, state, proposalId, ctx.person, people));
    const proposed = openDecline(file)!;
    const says = safeText(reason, 15, "The reason");
    await end(desk, proposed, "sent_back", ctx.person, says);
    const chair = people.find((p) => p.id === proposed.by)!.name;
    await log("sent_back", `Sent the decline back to ${chair}. ${says}`, { proposal: proposed.id });
    return `Sent back to ${chair}.`;
  }, "all");

/** The chair takes it back before the second reviewer has answered. */
export const withdrawDecline = (ctx: Context, caseId: string, proposalId: string) =>
  onFile(ctx, "withdraw the decline", caseId, ["committee_chair"], async (desk) => {
    const { file, log } = desk;
    mustBeTheirs(cannotWithdraw(file, proposalId, ctx.person));
    const proposed = openDecline(file)!;
    await end(desk, proposed, "withdrawn", ctx.person);
    await log("withdrew", "Withdrew the decline before the second review.", { proposal: proposed.id });
    return "Withdrawn. The file is waiting for a decision again.";
  }, "all");
