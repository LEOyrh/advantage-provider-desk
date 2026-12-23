// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { asCsv, loadLog, mayReadLooks, noteLook } from "@/server/access";
import { findSession } from "@/server/session";
import { LIMITS } from "@/server/workspace";
import { wantedFrom } from "../wanted";

/** The log as a spreadsheet, for an auditor. The line about the download is written first, so it is in the copy too. */
export async function GET(request: Request) {
  const session = await findSession();
  if (!session || !mayReadLooks(session.person.role)) {
    if (session) await noteLook(session, "refused", null, "Tried to download the log. Their role cannot.");
    return new Response("There is nothing here.", { status: 404 });
  }
  const { db, workspaceId, people, now } = session;
  const files = new Map((await loadFiles(db, workspaceId)).map((f) => [f.record.id, f.record.subject.name]));
  const wanted = wantedFrom(Object.fromEntries(new URL(request.url).searchParams), people, files);
  await noteLook(session, "downloaded", wanted.file, "Downloaded the log.");
  const lines = await loadLog(session, wanted, LIMITS.changes + LIMITS.looks);
  const text = asCsv(lines, (id) => (id === "system" ? "The system" : (people.find((p) => p.id === id)?.name ?? id)), (id) => files.get(id) ?? id);
  return new Response(`\uFEFF${text}\r\n`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="log-${dayIn(now)}.csv"`, "Cache-Control": "private, no-store" },
  });
}
