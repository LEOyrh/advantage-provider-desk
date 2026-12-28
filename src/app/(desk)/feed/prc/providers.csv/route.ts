// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { dayIn } from "@/domain/dates";
import { logAccess } from "@/server/access";
import { loadPrcRecords, maySendToPrc, prcFile } from "@/server/prc";
import { findSession } from "@/server/session";

/** Without this, Next.js would answer HEAD by running GET, which would log a download that didn't happen. */
export const HEAD = () => new Response(null, { status: 405, headers: { Allow: "GET" } });

/** The provider file for a PRC program. The download is logged first, and if that fails, no file is sent. */
export async function GET(request: Request) {
  // Only accept requests from this site. A link elsewhere could otherwise log a download in the visitor's name.
  if (!["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) return new Response("Open the PRC claims page and download the file there.", { status: 403 });
  const session = await findSession();
  if (!session || !maySendToPrc(session.person.role)) {
    if (session) await logAccess(session, "refused", null, "Tried to download the provider file for PRC, which their role does not allow.");
    return new Response("Nothing was found here.", { status: 404 });
  }
  const records = await loadPrcRecords(session);
  await logAccess(session, "downloaded", null, "Downloaded the provider file for PRC.");
  const today = dayIn(session.now);
  return new Response(`\uFEFF${prcFile(records, today)}\r\n`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="prc-providers-${today}.csv"`, "Cache-Control": "private, no-store" },
  });
}
