// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFile, writeFile } from "node:fs/promises";
import { sameValue, standing, type PageText, type Said } from "../src/domain/page";
import { readersFor, type Step } from "../src/extraction/readers";
import { SCAN_PROMPT_VERSION, costOf, type Answer } from "../src/extraction/scan";
import words from "../src/extraction/words.json";
import { SCANS } from "../src/seed/scans";

/**
 * Has both AI readers read every page and keeps what they said. The site shows these answers when it cannot ask live,
 * and says so. It also scores both readers against what the pages really say. Costs about a cent.
 */

async function main() {
  const readers = readersFor();
  for (const reader of Object.values(readers)) if (!reader.ready()) throw new Error(`There is no way in for ${reader.name}.`);

  const pages = await Promise.all(
    SCANS.map(async (scan) => {
      const jpeg = (await readFile(`public/scans/${scan.id}.jpg`)).toString("base64");
      const ask = async (step: Step): Promise<Answer & { model: string; prompt: string }> => {
        try {
          return { model: readers[step].model, prompt: SCAN_PROMPT_VERSION, ...(await readers[step].read({ jpeg, ...scan })) };
        } catch (error) {
          if (!String(error).startsWith("Error: 429")) throw error;
          console.log(`${readers[step].name} takes only a few pages a minute. Waiting to ask about "${scan.title}".`);
          await new Promise((done) => setTimeout(done, 20_000));
          return ask(step);
        }
      };
      const [first, second] = await Promise.all([ask("first"), ask("second")]);
      return { scan, first, second };
    }),
  );

  const lines: string[] = [];
  for (const { scan, first, second } of pages) {
    const page = (words as unknown as Record<string, PageText>)[scan.id];
    for (const field of Object.keys(scan.fields)) {
      const [a, b] = [first, second].map((answer): Said | undefined => answer.said.find((s) => s.field === field));
      const truth = scan.truth[field];
      const mark = (said: Said | undefined) => (said ? `${said.value}${truth !== undefined && sameValue(said.value, truth) ? "" : " (WRONG)"}` : truth === undefined ? "nothing, which is right" : "nothing (MISSED)");
      lines.push(`${scan.id.padEnd(9)}${field.padEnd(22)}${standing(page, a, b).padEnd(8)}${mark(a)} | ${mark(b)}`);
    }
    const cost = (step: Step, answer: Answer) => `$${costOf(readers[step], answer).toFixed(5)} in ${(answer.ms / 1000).toFixed(1)} s`;
    lines.push(`${scan.id.padEnd(9)}first ${cost("first", first)}, second ${cost("second", second)}\n`);
  }
  console.log(lines.join("\n"));
  await writeFile("src/extraction/scans.json", `${JSON.stringify(Object.fromEntries(pages.map(({ scan, first, second }) => [scan.id, { first, second }])), null, 1)}\n`);
}

void main();
