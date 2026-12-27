// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db, Row } from "@/db/client";
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { NOT_ALLOWED } from "@/domain/decide";
import { evaluate } from "@/domain/evaluate";
import type { Evaluation } from "@/domain/evaluate/line";
import { hasSsn } from "@/domain/ssn";
import type { CaseFile, Role } from "@/domain/types";
import { logAccess } from "./access";
import { writeLog } from "./activity-log";
import type { Context, Result } from "./context";
import { syncNetworkChanges } from "./feed";
import { lockFiles, lockOwner } from "./locks";
import { notifyAboutChange } from "./notices";
import { FULL, mayChange } from "./workspace";

/**
 * The steps every command shares. The role is checked first. Then one transaction takes the locks, loads and evaluates
 * the file, makes the change, writes the log entry, creates the notices, and records what the directory and the claims
 * system have to be told. If any step fails, the whole transaction is rolled back, and a refused attempt is then logged
 * separately. `onFile` does this for one file. `onDesk` is for changes to the whole workspace, where the command loads
 * its own data and creates its own notices.
 *
 * Locks are always taken in the same order: the account, the workspace, its files, and last its row in the feed table.
 * A command can skip a lock but must keep the order, because two commands with different orders could deadlock. The
 * account comes first because deleting an account also deletes its workspace and files.
 */

/** A rule doesn't allow the change. The message is shown to the user. */
class Refused extends Error {}
/** The person doesn't have permission for this action. These attempts are logged. */
export class NotAllowed extends Refused {}
export function must<T>(value: T | null | undefined | false, message: string): asserts value is T {
  if (value === null || value === undefined || value === false) throw new Refused(message);
}

/** Throws if a rule refuses the action. A refusal for lack of permission throws `NotAllowed`, which is logged. */
export function throwIfRefused(refusal: string | null): void {
  if (refusal && (Object.values(NOT_ALLOWED) as string[]).includes(refusal)) throw new NotAllowed(refusal);
  must(!refusal, refusal ?? "");
}

export interface Desk {
  tx: Db;
  ws: string;
  today: string;
  file: CaseFile;
  state: Evaluation;
  /** Pass `actor` only for something the app did by itself. */
  log(action: string, summary: string, detail?: Row, actor?: "system"): Promise<void>;
}

/**
 * Runs a command and turns a refusal into a result. The transaction is already rolled back by then, so the refusal is
 * logged separately.
 */
export async function attempt(ctx: Context, tried: string, caseId: string | null, work: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await work() };
  } catch (error) {
    if (error instanceof NotAllowed) await logAccess(ctx, "refused", caseId, `Tried to ${tried} and was refused. Message: "${error.message}"`);
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

/** Opens the transaction. The change and its log entry are saved together or not at all. */
type MakeChange = <T>(write: (desk: Pick<Desk, "tx" | "log">) => Promise<T>) => Promise<T>;

/**
 * For changes to the whole workspace. Slow work, such as waiting for an AI model, happens outside the transaction, and
 * `change` then saves the result.
 */
export function onDesk(ctx: Context, tried: string, roles: Role[], work: (change: MakeChange) => Promise<string>): Promise<Result> {
  return attempt(ctx, tried, null, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotAllowed("Your role does not have permission to do this.");
    // Asked now as well, so nobody pays for an answer that could not be kept.
    must(await mayChange(ctx.db, ctx.workspaceId), FULL);
    return work((write) =>
      ctx.db.transaction(async (tx) => {
        await lockOwner(tx, ctx.workspaceId);
        await tx.query("select id from credentialing.workspace where id = $1 for no key update", [ctx.workspaceId]);
        must(await mayChange(tx, ctx.workspaceId), FULL);
        let logged = 0;
        const result = await write({
          tx,
          log: async (action, summary, detail) => {
            logged += 1;
            await writeLog(tx, ctx.workspaceId, ctx.now, { actor: ctx.person.id, action, caseId: null, summary, detail });
          },
        });
        if (logged === 0) throw new Error("A change was made without a log line.");
        return result;
      }),
    );
  });
}

/**
 * For changes to one file. Pass "all" when the change can affect other files. The files are then locked in the same
 * order as in monthly monitoring, which prevents deadlocks.
 */
export function onFile(
  ctx: Context,
  tried: string,
  caseId: string,
  roles: Role[],
  work: (desk: Desk) => Promise<string>,
  hold: "this file" | "all" = "this file",
): Promise<Result> {
  return attempt(ctx, tried, caseId, async () => {
    if (!roles.includes(ctx.person.role)) throw new NotAllowed("Your role does not have permission to do this.");
    if (ctx.person.role === "applicant" && ctx.person.caseId !== caseId) throw new NotAllowed("You can only open your own file.");
    return ctx.db.transaction(async (tx) => {
      const ws = ctx.workspaceId;
      await lockOwner(tx, ws);
      if (hold === "all") await lockFiles(tx, ws);
      const found = await tx.query("select id from credentialing.credential_case where workspace_id = $1 and id = $2 for no key update", [ws, caseId]);
      must(found.length === 1, "This file does not exist.");
      must(await mayChange(tx, ws), FULL);
      const [file] = await loadFiles(tx, ws, caseId);
      const today = dayIn(ctx.now);
      const state = evaluate(file, today);
      let logged = 0;
      const message = await work({
        tx,
        ws,
        today,
        file,
        state,
        log: async (action, summary, detail, actor) => {
          logged += 1;
          await writeLog(tx, ws, ctx.now, { actor: actor ?? ctx.person.id, action, caseId, summary, detail });
        },
      });
      if (logged === 0) throw new Error("A change was made without a log line.");
      await notifyAboutChange(tx, ws, caseId, { file, state }, ctx.now);
      // Do this after a change to any file. A finding on a hospital's application can affect a doctor who is already in
      // the network.
      await syncNetworkChanges(tx, ws, ctx.now, caseId);
      return message;
    });
  });
}

export const openFile = (file: CaseFile) => must(!file.decision, "This file is closed because a decision has been made.");

/** Rejects text with a Social Security number. Coordinators record only that they compared it. */
export function noSsn(text: string): string {
  const clean = text.trim();
  must(!hasSsn(clean), "Leave out the Social Security number. Record only that you compared it.");
  return clean;
}

export function safeText(text: string, atLeast: number, what: string): string {
  const clean = noSsn(text);
  // Count characters as Postgres does, where an emoji can be one character.
  must([...clean].length >= atLeast, `${what} needs a full sentence.`);
  return clean;
}

export const COORDINATOR: Role[] = ["coordinator"];
