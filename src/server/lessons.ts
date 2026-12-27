// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { insert } from "@/db/rows";
import { label } from "@/domain/fields";
import { wrongWith } from "@/domain/lesson";
import { sameValue } from "@/domain/page";
import { pageVector } from "@/extraction/page-vector";
import { scanOf } from "@/seed/scans";
import type { Context, Result } from "./context";
import { COORDINATOR, must, noSsn, onDesk } from "./unit-of-work";
import { LESSON_LIMITS } from "./recall";
import { newest } from "./scans";

/**
 * People correct the AI, and the AI gets better at pages like that one. Whoever settles a value the first AI got wrong
 * can leave a note. A second person approves it. From then on it goes along whenever that AI reads a page that looks
 * like the one it was learned on. It changes what the AI is told and nothing else: every check still comes after it.
 */

export interface Lesson {
  id: string;
  scan: string;
  /** The page it was learned on. */
  title: string;
  field: string;
  label: string;
  note: string;
  by: { id: string; name: string };
  approvedBy: string | null;
  stoppedBy: string | null;
  /** How many readings it went along with. */
  given: number;
}

export async function loadLessons(db: Db, ws: string): Promise<Lesson[]> {
  const found = await db.query<{ id: string; scan: string; field: string; note: string; byId: string; byName: string; approvedBy: string | null; stoppedBy: string | null; given: number }>(
    `select l.id, l.scan, l.field, l.note, l.written_by as "byId", w.name as "byName",
            (select p.name from credentialing.lesson_step s
               join credentialing.person p on p.workspace_id = s.workspace_id and p.id = s.person_id
             where s.workspace_id = $1 and s.lesson_id = l.id and s.what = 'approved') as "approvedBy",
            (select p.name from credentialing.lesson_step s
               join credentialing.person p on p.workspace_id = s.workspace_id and p.id = s.person_id
             where s.workspace_id = $1 and s.lesson_id = l.id and s.what = 'stopped') as "stoppedBy",
            (select count(*)::int from credentialing.page_answer a where a.workspace_id = $1 and l.id = any(a.notes)) as given
     from credentialing.lesson l join credentialing.person w on w.workspace_id = l.workspace_id and w.id = l.written_by
     where l.workspace_id = $1 order by l.seq desc`,
    [ws],
  );
  return found.map(({ byId, byName, ...lesson }) => ({ ...lesson, title: scanOf(lesson.scan)?.title ?? lesson.scan, label: label(lesson.field), by: { id: byId, name: byName } }));
}

export const teachAI = (ctx: Context, readId: string, field: string, written: string): Promise<Result> =>
  onDesk(ctx, "write a note for the AI", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const page = await newest(tx, ctx.workspaceId, readId);
      const value = page.values.find((v) => v.field === field);
      must(value?.person?.value, "Resolve this value first. Then you can write a note about it.");
      must(!value.first || !sameValue(value.first.value, value.person.value), "The AI read this value correctly, so no note is needed.");
      const note = noSsn(written).replace(/ +/g, " ").trim();
      const answers = page.values.flatMap((v) => [v.first?.value, v.second?.value, v.person?.value]).filter((s) => typeof s === "string");
      const problem = wrongWith(note, answers);
      must(!problem, problem ?? "");
      const all = await loadLessons(tx, ctx.workspaceId);
      must(!all.some((l) => l.scan === page.scan && l.field === field && !l.stoppedBy), "There is already a note about this. Stop using that one first.");
      must(all.length < LESSON_LIMITS.perDesk, `This workspace has reached its limit of ${LESSON_LIMITS.perDesk} notes.`);
      await insert(tx, "lesson", [
        {
          workspace_id: ctx.workspaceId,
          id: randomUUID(),
          read_id: readId,
          scan: page.scan,
          field,
          note,
          page_vector: pageVector(page.scan),
          written_by: ctx.person.id,
          written_at: ctx.now.toISOString(),
        },
      ]);
      await log("note_written", `Wrote a note for the AI about the ${label(field)}, based on "${scanOf(page.scan)!.title}": "${note}"`);
      return "Saved. A second person has to approve it before the AI can use it.";
    }),
  );

const step = (ctx: Context, id: string, what: "approved" | "stopped") =>
  onDesk(ctx, what === "approved" ? "approve a note for the AI" : "stop a note for the AI", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const lesson = (await loadLessons(tx, ctx.workspaceId)).find((l) => l.id === id);
      must(lesson, "This note was not found.");
      must(!lesson.stoppedBy, "This note is no longer in use.");
      if (what === "approved") {
        must(!lesson.approvedBy, "This note is approved already.");
        must(lesson.by.id !== ctx.person.id, "You wrote this note, so someone else has to approve it.");
      }
      await insert(tx, "lesson_step", [{ workspace_id: ctx.workspaceId, lesson_id: id, what, person_id: ctx.person.id, at: ctx.now.toISOString() }]);
      await log(what === "approved" ? "note_approved" : "note_stopped", `${what === "approved" ? "Approved" : lesson.approvedBy ? "Stopped using" : "Rejected"} a note for the AI about the ${lesson.label}: "${lesson.note}"`);
      return "Saved.";
    }),
  );

export const approveNote = (ctx: Context, id: string): Promise<Result> => step(ctx, id, "approved");
export const stopNote = (ctx: Context, id: string): Promise<Result> => step(ctx, id, "stopped");
