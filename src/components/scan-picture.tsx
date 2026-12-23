// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Image from "next/image";
import type { Box } from "@/domain/page";

export interface Spot {
  field: string;
  box: Box;
  /** Found by the text reader, still open, or settled by a person. */
  look: "found" | "open" | "person";
  strong?: boolean;
}

/** A page as a picture, with the places the values came from marked on it. The light runs only while an AI is reading. */
export function ScanPicture({ scan, spots, reading = false }: { scan: { id: string; title: string; width: number; height: number }; spots: Spot[]; reading?: boolean }) {
  return (
    <div className="relative overflow-hidden border border-line bg-paper">
      <Image src={`/scans/${scan.id}.jpg`} alt={`The page: ${scan.title}`} width={scan.width} height={scan.height} unoptimized loading="eager" className="block h-auto w-full" />
      {spots.map(({ field, box: [left, top, right, bottom], look, strong }) => (
        <span
          key={`${field} ${look}`}
          aria-hidden
          className={`scan-spot scan-${look} ${strong ? "scan-strong" : ""}`}
          style={{ left: `${(left / scan.width) * 100}%`, top: `${(top / scan.height) * 100}%`, width: `${((right - left) / scan.width) * 100}%`, height: `${((bottom - top) / scan.height) * 100}%` }}
        />
      ))}
      {reading && (
        <span aria-hidden className="scan-dim">
          <span className="scan-light" />
        </span>
      )}
    </div>
  );
}
