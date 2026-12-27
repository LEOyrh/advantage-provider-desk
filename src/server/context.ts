// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import type { Person } from "@/domain/types";

/**
 * The input and the result of every command. This file imports nothing from the server folder, so any server file can
 * import it.
 */

export interface Context {
  db: Db;
  workspaceId: string;
  person: Person;
  /** The current time in the demo. */
  now: Date;
}

export type Refusal = { ok: false; error: string };
export type Result = { ok: true; message: string } | Refusal;
