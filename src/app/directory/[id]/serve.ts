// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { getDb } from "@/db/client";
import type { DirectoryRecord } from "@/domain/directory";
import { sha256 } from "@/domain/hash";
import { findDirectory } from "@/server/directory";

/**
 * Sends one file of the directory the way Medicare's crawler expects it: with its type and when it changed, and without
 * a body for a copy the crawler has already. Its length is missing, because Next.js takes that header away.
 */
export async function serve(request: Request, id: string, content: (records: DirectoryRecord[]) => unknown): Promise<Response> {
  const found = await findDirectory(await getDb(), id);
  if (!found) return new Response("There is no directory at this address.", { status: 404 });
  const text = JSON.stringify(content(found.records));
  const tag = `"${sha256(text)}"`;
  // Several changes at once are a second apart, so the last one can be dated a little ahead. This header may not be (RFC 9110, section 8.8.2.1).
  const changedAt = new Date(Math.min(found.changedAt.getTime(), Date.now()));
  const about = { ETag: tag, "Last-Modified": changedAt.toUTCString(), "Cache-Control": "public, max-age=0, must-revalidate" };
  if (hasIt(request.headers, tag, found.changedAt)) return new Response(null, { status: 304, headers: about });
  return new Response(request.method === "HEAD" ? null : text, { headers: { ...about, "Content-Type": "application/json; charset=utf-8" } });
}

/** The tag decides if there is one, and the date only if there is none (RFC 9110, section 13.2.2). */
function hasIt(headers: Headers, tag: string, changedAt: Date): boolean {
  const tags = headers.get("if-none-match");
  // A server in between may mark a tag as weak when it packs the file.
  if (tags !== null) return tags.split(",").some((one) => ["*", tag].includes(one.trim().replace(/^W\//, "")));
  const since = Date.parse(headers.get("if-modified-since") ?? "");
  // A date that is still to come says nothing about what the crawler has.
  return since <= Date.now() && changedAt.getTime() <= since;
}
