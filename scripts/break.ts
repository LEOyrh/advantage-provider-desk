// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/**
 * Passing tests only mean something if they can fail. This plants one mistake at a time from the lists in safeguards/,
 * runs the tests, and expects one to fail. A safeguard whose loss nobody notices is listed at the end, and the script exits 1.
 *
 *   npm run break            every safeguard
 *   npm run break -- ground  only the ones whose file or description contains "ground"
 *
 * It works on copies of the project in .break, a few at a time, so your own files are never touched. The tests most
 * likely to notice go first. The others run only when those saw nothing, so a break is missed only if every test misses it.
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { database } from "./safeguards/database";
import { pages } from "./safeguards/pages";
import { project } from "./safeguards/project";
import { rules } from "./safeguards/rules";
import { sampleData } from "./safeguards/sample-data";
import { server } from "./safeguards/server";

const BREAKS = [...rules, ...database, ...server, ...sampleData, ...pages, ...project];

const ROOT = path.resolve(import.meta.dirname, "..");
const HOME = path.join(ROOT, ".break");
const only = new RegExp(process.argv[2] ?? "", "i");
/** "2/16" is the second of sixteen shares, so that sixteen machines can do it at the same time. */
const [share, shares] = (process.argv[3] ?? "1/1").split("/").map(Number);
const chosen = BREAKS.filter((b) => only.test(`${b.file} ${b.what}`)).filter((_, i) => i % shares === share - 1);

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
// All of them, whichever were asked for. A list that no longer fits the code has to come to light at once.
const lost = BREAKS.filter(({ file, find }) => read(path.join(ROOT, file)).split(find).length !== 2);
if (lost.length > 0) {
  console.error(`The code moved on. Each of these has to match exactly one place:\n${lost.map((b) => `  ${b.what}: "${b.find}" in ${b.file}`).join("\n")}`);
  process.exit(1);
}
// A later file can replace a function of the database. Changing the old one does nothing, and it would look as if no test had noticed.
const migrations = readdirSync(path.join(ROOT, "db/migrations")).sort();
const replaced = BREAKS.filter(({ file, find }) => {
  if (!file.startsWith("db/migrations/")) return false;
  const before = read(path.join(ROOT, file)).split(find)[0];
  const last = [...before.matchAll(/create (?:or replace )?function (\w+)/g)].at(-1);
  // Between the first and the second pair of dollar signs is the function itself.
  if (!last || before.slice(last.index).split("$$").length !== 2) return false;
  return migrations.filter((one) => one > path.basename(file)).some((one) => read(path.join(ROOT, "db/migrations", one)).includes(`create or replace function ${last[1]}(`));
});
if (replaced.length > 0) {
  console.error(`A later migration replaces the function that these change. Move them there:\n${replaced.map((b) => `  ${b.what}, in ${b.file}`).join("\n")}`);
  process.exit(1);
}
if (chosen.length === 0) throw new Error("There is nothing to break.");

/** The project as it is now, without anything git ignores. Packages are found one folder up. */
function copyProject(to: string) {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean);
  for (const file of files.filter((f) => existsSync(path.join(ROOT, f)))) cpSync(path.join(ROOT, file), path.join(to, file));
  // Text recognition looks for what it needs to know about English in the project's own folder, and nowhere else.
  const language = "node_modules/@tesseract.js-data/eng/4.0.0_best_int";
  cpSync(path.join(ROOT, language), path.join(to, language), { recursive: true });
}

interface Report {
  numTotalTests: number;
  testResults: { assertionResults: { status: string; title: string }[] }[];
}

const FEED = ["feed", "claims", "prc"];
const HISTORIES = ["histories"];
const STORIES = ["stories", "signatures"];
const WALKS = ["walks"];
const ROSTERS = ["roster", "rosters"];
const RULES = ["application", "names", "typed", "cost", "evaluate", "answers", "extraction", "invitation"];
const REMEDY = ["remedy", "problem-pages", "missing-answers", "follow"];
const DATABASE = ["hosted-connection", "load", "actions", "commands", "monthly", "reviews"];
const DECLINES = ["second-review"];
const ACCOUNTS = ["accounts", "account-limits", "account-actions", "account-pages", "trial"];
const APPLYING = ["applications", "signing", "facility-apply", "papers", "again", "apply", "form-checks", "review-form", "tribal"];
const INVITING = ["invitations", "invite"];
const NOTICES = ["notices", "outbox", "tray"];
const LOG = ["access", "log-pages"];
const DOCS = ["docs"];
const GUIDE = ["overview", "guide"];
const LOOK = ["look"];
const SCANS = ["page", "scans", "text-recognition", "lessons"];
const PARTS = [GUIDE, LOOK, SCANS, REMEDY, ROSTERS, FEED, RULES, DATABASE, DECLINES, INVITING, APPLYING, ACCOUNTS, NOTICES, LOG, DOCS, STORIES, WALKS, HISTORIES];
/** What probably notices when the most likely ones do not. The histories take over a minute, so nobody else waits for them. */
const second = (file: string): string[][] => {
  if (/(domain\/evaluate\/.+|review|carry|again|describe|labels|016_review)\.(ts|sql)$/.test(file)) return [STORIES, FEED];
  if (/(feed|claims-comparison|stops|monitor)\.ts$/.test(file)) return [FEED, HISTORIES];
  return [];
};
/** The tests to run first for a file. The first pattern that fits its path counts. */
const FIRST: [path: RegExp, tests: string[]][] = [
  [/globals\.css|motion\//, LOOK],
  [/second.review|declines|lapses|proposed|signed\.tsx|queue\//, DECLINES],
  [/geo\/|guide\/|overview\.ts/, GUIDE],
  [/presence/, HISTORIES],
  [/roster|colleagues/, ROSTERS],
  [/feed|claims|directory|taxonomy|stops|prc/, FEED],
  [/scan|readers|domain\/page|text-recognition|lesson|recall/, SCANS],
  [/remedy|escalation|components\/evidence|problems|follow/, REMEDY],
  [/access|\/log\/|alerts/, LOG],
  [/notice|tell|outbox|sweep/, NOTICES],
  [/^src\/domain(?!.*dates)/, RULES],
  [/docs|deployment|LICENSE/, DOCS],
  [/invit/, INVITING],
  [/^(?!src\/components).*review/, DATABASE],
  [/appl|papers|made-up|again|carry|registry|session|dates|use-checked|components\/answers|review-form/, APPLYING],
  [/account|auth|desk|email/, ACCOUNTS],
];
const first = (file: string) => FIRST.find(([path]) => path.test(file))?.[1] ?? DATABASE;
const covered = readdirSync(path.join(ROOT, "tests")).filter((file) => file.endsWith(".test.ts")).map((file) => file.replace(".test.ts", ""));
if (covered.sort().join() !== PARTS.flat().sort().join()) throw new Error("Every file in tests has to be in one of the PARTS.");

/**
 * The test file that noticed a slow one the last time, from the log of a whole run on GitHub. It is only where to look
 * first. If nobody notices there, all the others still get their turn, so an old line in it costs time and nothing else.
 */
const SEEN = JSON.parse(read(path.join(ROOT, "scripts/break-seen.json"))) as Record<string, string>;
const alone = new Map([...new Set(Object.values(SEEN))].map((name) => [name, [name]]));

/** One red test is enough, so a run stops there. */
async function runTests(cwd: string, only: string[]) {
  const report = path.join(cwd, ".vitest/json/output.json");
  rmSync(report, { force: true }); // an old report must never stand in for a run that crashed
  await new Promise((done, fail) => {
    const run = spawn(process.execPath, [path.join(ROOT, "node_modules/vitest/vitest.mjs"), "run", ...only.map((name) => `tests/${name}.test.ts`), "--reporter=json", "--maxWorkers=2", "--bail=1"], { cwd, stdio: "ignore" });
    run.on("exit", done).on("error", fail);
  });
  const { numTotalTests, testResults } = JSON.parse(readFileSync(report, "utf8")) as Report;
  return { total: numTotalTests, failed: testResults.flatMap((file) => file.assertionResults.filter((t) => t.status === "failed").map((t) => t.title)) };
}

async function main() {
  rmSync(HOME, { recursive: true, force: true });
  const lanes = Array.from({ length: Math.min(chosen.length, Math.max(1, Math.floor(availableParallelism() / 3))) }, (_, i) => path.join(HOME, String(i)));
  const clean = path.join(HOME, "clean");
  [clean, ...lanes].forEach(copyProject);

  // The tests have to pass before anything is broken on purpose. Each group of them is tried on a clean copy, once,
  // before the first result that rests on it.
  const whole = new Map<string[], Promise<number>>();
  let last: Promise<unknown> = Promise.resolve();
  const passing = (part: string[]): Promise<number> => {
    const known = whole.get(part);
    if (known) return known;
    const now = last.then(async () => {
      const { total, failed } = await runTests(clean, part);
      if (total === 0 || failed.length > 0) throw new Error(`The tests have to pass before anything is broken on purpose. Failing: ${failed.join(" / ") || part.join(", ")}`);
      console.log(`${total} tests pass with everything in place: ${part.join(", ")}`);
      return total;
    });
    whole.set(part, now);
    last = now;
    return now;
  };

  const queue = [...chosen];
  const unnoticed: string[] = [];
  await Promise.all(
    lanes.map(async (lane) => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { what, file, find, put } = next;
        const target = path.join(lane, file);
        const original = read(target);
        writeFileSync(target, original.replace(find, () => put));
        let failed: string[] = [];
        let note = "";
        for (const part of new Set([...(SEEN[what] ? [alone.get(SEEN[what])!] : []), first(file), ...second(file), ...PARTS])) {
          if (failed.length > 0) break;
          const total = await passing(part);
          const result = await runTests(lane, part);
          failed = result.failed;
          // A file that no longer loads would also go red, and that would prove nothing. It has no failing test of its own.
          if (failed.length === 0 && result.total !== total) {
            note = ", because it stops the tests from loading, and that proves nothing";
            break;
          }
        }
        writeFileSync(target, original);
        if (failed.length === 0) unnoticed.push(`${what} (${file})${note}`);
        console.log(failed.length === 0 ? `MISSED  ${what}${note}` : `caught  ${what}\n        by: ${failed[0]}`);
      }
    }),
  );

  console.log(`\n${chosen.length - unnoticed.length} of ${chosen.length} caught.`);
  if (unnoticed.length > 0) {
    console.log(`Nobody noticed:\n${unnoticed.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
