// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { pageVector } from "@/extraction/page-vector";
import type { Note } from "@/extraction/scan";

/** Finds approved notes from pages similar to the one the AI is about to read. */

export const LESSON_LIMITS = {
  perDesk: 40,
  /** More notes would distract the model from the question. */
  perPage: 4,
  /**
   * The minimum similarity, from 0 to 1. The 1945 license and its blurred copy score 0.79. The next pair, two pages of
   * the same nurse, scores 0.70, and all other pairs are below 0.55.
   */
  alike: 0.6,
} as const;

/** The approved notes in use for these fields, from pages similar to this one. The most similar come first. */
export const notesFor = (db: Db, ws: string, scan: string, fields: string[]) =>
  db.query<Note>(
    `select id, field, note from credentialing.lesson l
     where workspace_id = $1 and field = any($3::text[]) and 1 - (page_vector <=> $2::vector) >= $4::float
       and exists (select from credentialing.lesson_step s where s.workspace_id = l.workspace_id and s.lesson_id = l.id and s.what = 'approved')
       and not exists (select from credentialing.lesson_step s where s.workspace_id = l.workspace_id and s.lesson_id = l.id and s.what = 'stopped')
     order by page_vector <=> $2::vector, seq desc limit $5::int`,
    [ws, pageVector(scan), fields, LESSON_LIMITS.alike, LESSON_LIMITS.perPage],
  );
