// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { placeOf } from "@/domain/page";
import type { CaseDocument, Reading } from "@/domain/types";
import { pageText } from "@/extraction/page-text";
import { scanIn } from "@/seed/scans";
import { ScanPicture } from "./scan-picture";

/**
 * A document as received, with the quoted text of each reading highlighted. `typed` means it was filled in on this
 * site.
 */
export function Paper({ document, readings, typed }: { document: CaseDocument; readings: Reading[]; typed: boolean }) {
  const scan = scanIn(document.id);
  if (scan)
    return (
      <ScanPicture
        scan={scan}
        spots={readings.flatMap(({ field, quote }) => {
          const box = placeOf(pageText(scan.id), quote);
          return box ? [{ field, box, look: "found" as const }] : [];
        })}
      />
    );
  return (
    <div className="overflow-x-auto rounded-[3px] border border-line bg-[#fbfcfd] p-4 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap">
      <p className="mb-3 border-b border-line pb-2 font-sans text-soft">{typed ? "Filled in and signed on this site." : "Sample document created for this demo."}</p>
      {highlight(document.body, readings.map((r) => r.quote)).map((part, i) =>
        part.quoted ? (
          <mark key={i} className="quoted">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </div>
  );
}

/**
 * Splits text into quoted and plain parts. White space in a quote may differ from the document, but the words have to
 * match.
 */
export function highlight(body: string, quotes: string[]): { text: string; quoted: boolean }[] {
  const spans = quotes
    .map((quote) => {
      const pattern = quote.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
      const match = pattern ? new RegExp(pattern, "i").exec(body) : null;
      return match ? { from: match.index, to: match.index + match[0].length } : null;
    })
    .filter((span) => span !== null)
    .sort((a, b) => a.from - b.from);
  const parts: { text: string; quoted: boolean }[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.to <= at) continue;
    const from = Math.max(span.from, at);
    if (from > at) parts.push({ text: body.slice(at, from), quoted: false });
    parts.push({ text: body.slice(from, span.to), quoted: true });
    at = span.to;
  }
  if (at < body.length) parts.push({ text: body.slice(at), quoted: false });
  return parts;
}
