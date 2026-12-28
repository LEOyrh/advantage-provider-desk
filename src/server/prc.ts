// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadFiles, loadLastChanges, loadRoster, loadRuns, loadSubjects } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { momentOf } from "@/domain/feed";
import { PRC_COLUMNS, prcRecords, prcRows, type PrcRecord } from "@/domain/prc";
import type { Role } from "@/domain/types";
import { cell } from "./access";
import type { Context } from "./context";
import { COORDINATOR } from "./unit-of-work";

/** What the plan can tell a tribal Purchased/Referred Care (PRC) program about its providers. */

export const maySendToPrc = (role: Role) => COORDINATOR.includes(role);

/** Sorted by provider and location. */
export async function loadPrcRecords({ db, workspaceId, now }: Pick<Context, "db" | "workspaceId" | "now">): Promise<PrcRecord[]> {
  const today = dayIn(now);
  const [last, subjects, files, roster, runs] = await Promise.all([loadLastChanges(db, workspaceId), loadSubjects(db, workspaceId), loadFiles(db, workspaceId), loadRoster(db, workspaceId), loadRuns(db, workspaceId)]);
  const records = prcRecords(last.map(({ entry }) => entry), { today, subjects, moments: files.map((file) => momentOf(file, today)), roster, runs });
  return records.sort((a, b) => a.name.localeCompare(b.name) || a.place.name.localeCompare(b.place.name));
}

export const prcFile = (records: PrcRecord[], today: string) => [PRC_COLUMNS, ...prcRows(records, today)].map((row) => row.map(cell).join(",")).join("\r\n");
