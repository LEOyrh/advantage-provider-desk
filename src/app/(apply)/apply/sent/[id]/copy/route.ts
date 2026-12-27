// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { getDb } from "@/db/client";
import { dayIn } from "@/domain/dates";
import { loadSigned } from "@/server/applications";
import { currentAccount } from "@/server/desk";

/**
 * Lets the signer download the signed application. Under Oklahoma law, a record the signer can't store or print isn't
 * enforceable against them (12A O.S. 15-108).
 */
export async function GET(_: Request, { params }: RouteContext<"/apply/sent/[id]/copy">) {
  const account = await currentAccount();
  const { id } = await params;
  const signed = account && (await loadSigned(await getDb(), account.id)).find((s) => s.caseId === id);
  if (!signed) return new Response("Nothing was found here.", { status: 404 });
  const text = [signed.document, "", "HOW IT WAS SIGNED", `Name typed: ${signed.typedName}`, "Password entered again: yes", `Time: ${signed.signedAt} (UTC)`, `Fingerprint (SHA-256): ${signed.hash}`, ""].join("\n");
  return new Response(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="application-${dayIn(new Date(signed.signedAt))}.txt"`,
      "Cache-Control": "private, no-store",
    },
  });
}
