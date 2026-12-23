// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import type { PageText, Word } from "../src/domain/page";
import { SCANS } from "../src/seed/scans";

/**
 * Lists every word a separate text reader (Tesseract) can make out on each scan, and where it stands. The pages never
 * change, so this runs once, here, and the site only looks the words up. Run it again after changing a page.
 */

const data = path.join(path.dirname(createRequire(import.meta.url).resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");

async function wordsOn(scan: (typeof SCANS)[number]): Promise<PageText> {
  const worker = await createWorker("eng", 1, { langPath: data, cacheMethod: "none", gzip: true });
  // Evening out light and shadow first is what makes half of the phone photo readable.
  const even = await sharp(`public/scans/${scan.id}.jpg`).greyscale().clahe({ width: 90, height: 90, maxSlope: 4 }).png().toBuffer();
  const { data: seen } = await worker.recognize(even, { rotateAuto: true }, { blocks: true });
  await worker.terminate();
  // It straightens a slanted page before reading. The boxes are turned back, so they fit the picture people see.
  const turn = -(seen.rotateRadians ?? 0);
  const [cx, cy] = [scan.width / 2, scan.height / 2];
  const back = (x: number, y: number) => [cx + (x - cx) * Math.cos(turn) - (y - cy) * Math.sin(turn), cy + (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn)];
  const word = ({ text, bbox: b }: { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }): Word => {
    const [x, y] = back((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    const [w, h] = [(b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2];
    return [text, ...([x - w, y - h, x + w, y + h].map(Math.round) as [number, number, number, number])];
  };
  const lines = (seen.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((p) => p.lines.map((line) => line.words.map(word))));
  console.log(`${scan.id}: ${lines.flat().length} words, turned ${((turn * 180) / Math.PI).toFixed(1)} degrees`);
  return lines;
}

async function main() {
  const pages = await Promise.all(SCANS.map(async (scan) => [scan.id, await wordsOn(scan)] as const));
  await writeFile("src/extraction/words.json", `{\n${pages.map(([id, lines]) => `${JSON.stringify(id)}: [\n${lines.map((line) => JSON.stringify(line)).join(",\n")}\n]`).join(",\n")}\n}\n`);
}

void main();
