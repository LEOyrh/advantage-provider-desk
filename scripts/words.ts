// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFile, writeFile } from "node:fs/promises";
import { recognizeText } from "../src/extraction/text-recognition";
import { SCANS } from "../src/seed/scans";

/**
 * Saves the words that text recognition finds on each sample page. The site runs text recognition live and uses these
 * words only if that isn't possible. Run this again after changing a page.
 */

async function main() {
  const pages = await Promise.all(
    SCANS.map(async (scan) => {
      const lines = await recognizeText(await readFile(`public/scans/${scan.id}.jpg`), scan);
      console.log(`${scan.id}: ${lines.flat().length} words`);
      return [scan.id, lines] as const;
    }),
  );
  await writeFile("src/extraction/words.json", `{\n${pages.map(([id, lines]) => `${JSON.stringify(id)}: [\n${lines.map((line) => JSON.stringify(line)).join(",\n")}\n]`).join(",\n")}\n}\n`);
}

void main();
