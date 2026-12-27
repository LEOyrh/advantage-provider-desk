// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { getDb } from "@/db/client";
import type { DirectoryRecord } from "@/domain/directory";
import { sha256 } from "@/domain/hash";
import { findDirectory } from "@/server/directory";

/**
 * Serves one directory file with the headers Medicare's crawler expects. If the crawler already has the current copy,
 * the response has no body. Content-Length is missing, because Next.js removes that header.
 */
export async function serve(request: Request, id: string, content: (records: DirectoryRecord[]) => unknown): Promise<Response> {
  const found = await findDirectory(await getDb(), id);
  if (!found) return new Response("There is no directory at this address.", { status: 404 });
  const text = JSON.stringify(content(found.records));
  const tag = `"${sha256(text)}"`;
  // Changes made together are dated one second apart, so the last one can be slightly in the future. Last-Modified must
  // not be (RFC 9110, section 8.8.2.1).
  const changedAt = new Date(Math.min(found.changedAt.getTime(), Date.now()));
  const about = { ETag: tag, "Last-Modified": changedAt.toUTCString(), "Cache-Control": "public, max-age=0, must-revalidate" };
  if (hasIt(request.headers, tag, found.changedAt)) return new Response(null, { status: 304, headers: about });
  return new Response(request.method === "HEAD" ? null : text, { headers: { ...about, "Content-Type": "application/json; charset=utf-8" } });
}

/** If-None-Match takes priority, and If-Modified-Since is used only without it (RFC 9110, section 13.2.2). */
function hasIt(headers: Headers, tag: string, changedAt: Date): boolean {
  const tags = headers.get("if-none-match");
  // A proxy that compresses the file may mark the tag as weak.
  if (tags !== null) return tags.split(",").some((one) => ["*", tag].includes(one.trim().replace(/^W\//, "")));
  const since = Date.parse(headers.get("if-modified-since") ?? "");
  // A date in the future says nothing about the crawler's copy, so ignore it.
  return since <= Date.now() && changedAt.getTime() <= since;
}
