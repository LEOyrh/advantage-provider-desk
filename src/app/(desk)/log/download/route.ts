// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadFiles } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { LOOKS_FULL, asCsv, loadLog, looksAreFull, mayReadLooks, noteLook } from "@/server/access";
import { findSession } from "@/server/session";
import { LIMITS } from "@/server/workspace";
import { wantedFrom } from "../wanted";

/** Next.js would run GET for this, and that would write a line about a copy nobody got. */
export const HEAD = () => new Response(null, { status: 405, headers: { Allow: "GET" } });

/** The log as a spreadsheet, for an auditor. The line about the download is written first. Without it there is no copy. */
export async function GET(request: Request) {
  // A link on another site would write a line in the name of whoever opens it.
  if (!["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) return new Response("Open the log and download it there.", { status: 403 });
  const session = await findSession();
  if (!session || !mayReadLooks(session.person.role)) {
    if (session) await noteLook(session, "refused", null, "Tried to download the log, which their role does not allow.");
    return new Response("Nothing was found here.", { status: 404 });
  }
  const { db, workspaceId, people, now } = session;
  const files = new Map((await loadFiles(db, workspaceId)).map((f) => [f.record.id, f.record.subject.name]));
  const wanted = wantedFrom(Object.fromEntries(new URL(request.url).searchParams), people, files);
  const narrowed = Object.values(wanted).some((value) => value !== null);
  await noteLook(session, "downloaded", wanted.file, narrowed ? "Downloaded part of the log." : "Downloaded the log.");
  const lines = await loadLog(session, wanted, LIMITS.changes + LIMITS.looks);
  if (await looksAreFull(session)) lines.unshift({ key: "full", at: now.toISOString(), writtenAt: new Date().toISOString(), actor: "system", role: null, what: "incomplete", caseId: null, summary: LOOKS_FULL });
  return new Response(`\uFEFF${asCsv(lines, people, files)}\r\n`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="log-${dayIn(now)}${narrowed ? "-part" : ""}.csv"`, "Cache-Control": "private, no-store" },
  });
}
