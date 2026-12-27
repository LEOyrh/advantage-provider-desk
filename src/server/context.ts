// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import type { Person } from "@/domain/types";

/** What every command is given, and what it gives back. This file imports nothing from the server, so any other one can use it. */

export interface Context {
  db: Db;
  workspaceId: string;
  person: Person;
  /** Demo time. */
  now: Date;
}

export type Refusal = { ok: false; error: string };
export type Result = { ok: true; message: string } | Refusal;
