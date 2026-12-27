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
 * What every command has in common. The role is checked first. Everything after that is one transaction: take the locks,
 * read the file and evaluate it, make the change, write the log line, notify the people it concerns, and write down what
 * the directory and the claims system have to be told. If any part fails, all of it is undone. A refusal is logged after
 * that, on its own. `onFile` does all of this for one file. `onDesk` is for the workspace as a whole, so the command
 * itself reads what it needs and tells whoever has to know.
 *
 * Locks are always taken in the same order: the account, the workspace, its files, and last its row in the feed table. A
 * command that needs fewer of them leaves some out and keeps the order. If two commands took the same locks in a
 * different order, each could wait for the other, and the database would have to stop one of them. The account comes
 * first because deleting an account deletes its workspace, and the files with it.
 */

/** A rule said no. The message is for the person using the app. */
class Refused extends Error {}
/** Not theirs to do, whatever they typed. This one goes into the log. */
export class NotAllowed extends Refused {}
export function must<T>(value: T | null | undefined | false, message: string): asserts value is T {
  if (value === null || value === undefined || value === false) throw new Refused(message);
}

/** Stops when a rule says no. Whoever tried something that is not theirs to do is also written down in the log. */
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
  /** `actor` is only for what the app did by itself. */
  log(action: string, summary: string, detail?: Row, actor?: "system"): Promise<void>;
}

/** By now the change is undone, so the line about a refusal is written on its own. */
export async function attempt(ctx: Context, tried: string, caseId: string | null, work: () => Promise<string>): Promise<Result> {
  try {
    return { ok: true, message: await work() };
  } catch (error) {
    if (error instanceof NotAllowed) await logAccess(ctx, "refused", caseId, `Tried to ${tried} and was refused. Message: "${error.message}"`);
    if (error instanceof Refused) return { ok: false, error: error.message };
    throw error;
  }
}

/** Opens the transaction. Whatever `write` does in it is saved together with its log line, or not at all. */
type MakeChange = <T>(write: (desk: Pick<Desk, "tx" | "log">) => Promise<T>) => Promise<T>;

/**
 * For work on the workspace as a whole. Some of it has to wait for something slow first, such as an answer from the AI.
 * That happens outside the transaction, and the result is saved through `change`.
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
 * For work on one file. Hold `all` files for a change that can reach other files. They are locked in the same order as
 * in the monthly check, so that the two never wait for each other.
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
      // On every file. One about a hospital that is still applying can say something about a doctor who is in the network.
      await syncNetworkChanges(tx, ws, ctx.now, caseId);
      return message;
    });
  });
}

export const openFile = (file: CaseFile) => must(!file.decision, "This file is closed because a decision has been made.");

/** They record that they compared a Social Security number, not the number itself. */
export function noSsn(text: string): string {
  const clean = text.trim();
  must(!hasSsn(clean), "Leave out the Social Security number. Record only that you compared it.");
  return clean;
}

export function safeText(text: string, atLeast: number, what: string): string {
  const clean = noSsn(text);
  // Counted the way the database counts, where one emoji is one character.
  must([...clean].length >= atLeast, `${what} needs a full sentence.`);
  return clean;
}

export const COORDINATOR: Role[] = ["coordinator"];
