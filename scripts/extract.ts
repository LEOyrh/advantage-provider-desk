// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { z } from "zod";
import recorded from "../src/extraction/recorded.json";
import { ReadingsSchema, SYSTEM_PROMPT, fieldsFor, promptVersion, userPrompt } from "../src/extraction/extract";
import { ALL_PAPERS } from "../src/seed/world";

/**
 * Reads the sample documents with the real model and saves exactly what it said to src/extraction/recorded.json.
 * The app replays that file, so the demo needs no key and costs nothing to run. Without a name it reads those whose
 * prompt has changed. With a kind, such as `application`, or `all`, it reads those again. Then run `npm run eval`.
 *
 * It uses the Claude command line tool with every tool switched off, so the model can only answer.
 */

const MODEL = "claude-haiku-5-5";
const AT_ONCE = 4;
const run = promisify(execFile);
const schema = JSON.stringify(z.toJSONSchema(ReadingsSchema, { target: "draft-7" }));

async function read(paper: (typeof ALL_PAPERS)[number]) {
  const asked = run(
    "claude",
    [
      "-p",
      userPrompt(paper.kind, paper.body),
      "--model", MODEL,
      "--system-prompt", SYSTEM_PROMPT,
      "--json-schema", schema,
      "--output-format", "json",
      "--tools", "",
      "--safe-mode",
      "--setting-sources", "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ],
    { maxBuffer: 10_000_000, timeout: 180_000 },
  );
  asked.child.stdin?.end();
  const result = JSON.parse((await asked).stdout);
  return ReadingsSchema.parse(result.structured_output).readings;
}

async function main() {
  const which = process.argv[2];
  const before: Record<string, string> = recorded.prompts;
  const readable = ALL_PAPERS.filter((paper) => fieldsFor(paper.kind).length > 0);
  const papers = readable.filter((paper) => (which ? which === "all" || which === paper.kind : before[paper.key] !== promptVersion(paper.kind)));
  const readings: Record<string, z.infer<typeof ReadingsSchema>["readings"]> = {};
  const queue = [...papers];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let paper = queue.shift(); paper; paper = queue.shift()) {
        readings[paper.key] = await read(paper);
        console.log(`${Object.keys(readings).length}/${papers.length} ${paper.key}`);
      }
    }),
  );
  if (papers.length === 0) return console.log("Every reading is up to date.");
  const all: typeof readings = { ...recorded.readings, ...readings };
  const result = {
    model: MODEL,
    ranOn: new Date().toISOString().slice(0, 10),
    prompts: Object.fromEntries(readable.map((paper) => [paper.key, readings[paper.key] ? promptVersion(paper.kind) : before[paper.key]])),
    readings: Object.fromEntries(readable.map((paper) => [paper.key, all[paper.key]])),
  };
  await writeFile("src/extraction/recorded.json", `${JSON.stringify(result, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
