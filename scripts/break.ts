/**
 * Passing tests only mean something if they can fail. This breaks one safeguard at a time, runs the tests, and
 * expects them to go red. A safeguard whose loss nobody notices is listed at the end, and the script exits 1.
 *
 *   npm run break            every safeguard
 *   npm run break -- ground  only the ones whose file or description contains "ground"
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

interface Break {
  what: string;
  file: string;
  find: string;
  put: string;
}

const inFile = (file: string, breaks: [what: string, find: string, put: string][]): Break[] => breaks.map(([what, find, put]) => ({ what, file, find, put }));

const BREAKS: Break[] = [
  ...inFile("src/domain/ground.ts", [
    ["accept a quote that is not in the document", "!squash(document).includes(quote)", "false"],
    ["ignore short numbers, the bug from the first AI run", "said.has(word) || JOINERS", "word.length < 3 || said.has(word) || JOINERS"],
    ["accept a date the quote does not show", "every((date) => stated.has(date))", "every(() => true)"],
    ["accept yes when the quote says no", "return words(quote).includes(reading.value.toLowerCase())", "return true"],
  ]),
  ...inFile("src/domain/evaluate.ts", [
    ["let a source that is down pass", 'add("source_down",', 'if (Date.now() < 0) add("source_down",'],
    ["let Inactive pass as active", "const ACTIVE = /^active$/i", "const ACTIVE = /active/i"],
    ["let a facility in without a license", 'new Set(["license", "facility_license", "medicare_agreement"])', 'new Set(["license"])'],
    ["skip the human review", 'return line.review || settledByPerson ? "done" : "review"', 'return "done"'],
    ["keep a review after the evidence changed", "r.lineId === id && r.fingerprint === fingerprint", "r.lineId === id"],
    ["keep a settlement after the evidence changed", "r.findingId === findingId && r.fingerprint === fingerprint", "r.findingId === findingId"],
    ["accept checks of any age", "age > requirement.maxAgeDays)", "age > 99999)"],
    ["stretch the tribal exemption to people it does not employ", "location.tribalProgram && location.employed", "location.tribalProgram"],
    ["check only the first owner", "subject.owners.map(", "subject.owners.slice(0, 1).map("],
    ["judge an old decision by today's date", "file.decision?.decidedOn ?? asOf", "asOf"],
    ["put Data Bank content in a finding", "Open the result to read it.`", "${report.text}`"],
    ["ignore a different name at the source", "!known.includes(plain(name))", "Date.now() < 0"],
  ]),
  ...inFile("src/domain/decide.ts", [
    ["let people decide files they worked on", "if (workedOn.has(person.id))", "if (Date.now() < 0)"],
    ["let the medical director sign a committee file", 'evaluation.route === "committee" && person.role !== "committee_chair"', "Date.now() < 0"],
    ["decide while lines are open", 'if (evaluation.stage !== "ready")', "if (Date.now() < 0)"],
    ["approve a file that is ruled out", "if (evaluation.barred.length > 0)", "if (Date.now() < 0)"],
    ["decline on board certification alone", 'if (input.grounds === "board_certification_only")', "if (Date.now() < 0)"],
  ]),
  ...inFile("src/domain/monitor.ts", [["flag old discipline again every month", ".filter((a) => a.on > since).map(", ".map("]]),
  ...inFile("src/server/commands.ts", [
    ["let any role run any command", "must(roles.includes(ctx.person.role)", "must(true"],
    ["let an applicant into someone else's file", 'ctx.person.role !== "applicant" || ctx.person.caseId === caseId', "true"],
    ["review evidence nobody looked at", "must(line.fingerprint === fingerprint", "must(true"],
    ["take a person's reading without a quote", "must(isGrounded(document.body, reading)", "must(true"],
    ["store a Social Security number", "must(!/\\b\\d{3}[- ]?\\d{2}[- ]?\\d{4}\\b/.test(clean)", "must(true"],
    ["open a Data Bank result to compliance", '["coordinator", "medical_director", "committee_chair"], async ({ state, log })', '["coordinator", "medical_director", "committee_chair", "compliance"], async ({ state, log })'],
  ]),
  ...inFile("db/migrations/001_init.sql", [
    ["allow evidence to be edited", "raise exception '% rows cannot be changed or removed', tg_table_name using errcode = 'restrict_violation';", "return new;"],
    ["take a signature from any role", "if signer is distinct from", "if false and signer is distinct from"],
    ["take a signature from someone who worked on the file", "if exists (\n    select 1 from (", "if false and exists (\n    select 1 from ("],
    ["add evidence to a decided file", "if exists (select 1 from decision where", "if false and exists (select 1 from decision where"],
    ["accept a committee of one", "coalesce(votes_for + votes_against, 0) >= 3", "coalesce(votes_for + votes_against, 0) >= 1"],
    ["accept the signer as their own second reviewer", "check (fairness_reviewer is distinct from decided_by)", "check (true)"],
    ["take a check by hand without a name", "(checked_by is not null and coalesce(length(trim(reference)), 0) >= 10)", "true"],
    ["settle a name match without an identity check", "check ((outcome in ('not_the_same_person', 'same_person')) = (identity_check is not null))", "check (true)"],
    ["wave a name match through as explained", "finding_id not like '%/possible_match' or outcome", "true or outcome"],
  ]),
];

const only = process.argv[2]?.toLowerCase();
const chosen = BREAKS.filter((b) => !only || `${b.file} ${b.what}`.toLowerCase().includes(only));
const files = [...new Set(chosen.map((b) => b.file))];
if (execFileSync("git", ["status", "--porcelain", "--", ...files]).toString().trim()) {
  console.error("Commit your changes first. This script edits files and puts them back.");
  process.exit(1);
}

const REPORT = ".vitest/json/output.json";
const tests = () => {
  rmSync(REPORT, { force: true }); // an old report must never stand in for a run that crashed
  spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--reporter=json"]);
  const report = JSON.parse(readFileSync(REPORT, "utf8")) as { numTotalTests: number; testResults: { message?: string; assertionResults: { status: string; title: string }[] }[] };
  const failed = report.testResults.flatMap((file) => file.assertionResults.filter((t) => t.status === "failed").map((t) => t.title));
  return { total: report.numTotalTests, failed };
};

const whole = tests();
if (whole.failed.length > 0) throw new Error("The tests have to pass before anything is broken on purpose.");
console.log(`${whole.total} tests pass with everything in place.\n`);

const unnoticed: string[] = [];
for (const { what, file, find, put } of chosen) {
  const original = readFileSync(file, "utf8");
  const text = original.replace(/\r\n/g, "\n");
  if (text.split(find).length !== 2) throw new Error(`"${find}" should appear exactly once in ${file}.`);
  let result;
  try {
    writeFileSync(file, text.replace(find, () => put));
    result = tests();
  } finally {
    writeFileSync(file, original);
  }
  // A file that no longer loads would also go red, and that would prove nothing.
  if (result.total !== whole.total) throw new Error(`"${what}" stopped the tests from loading.`);
  if (result.failed.length === 0) unnoticed.push(`${what} (${file})`);
  console.log(`${result.failed.length > 0 ? "caught " : "MISSED "} ${what}${result.failed.length > 0 ? `\n         by: ${result.failed.slice(0, 2).join(" / ")}${result.failed.length > 2 ? ` and ${result.failed.length - 2} more` : ""}` : ""}`);
}

console.log(`\n${chosen.length - unnoticed.length} of ${chosen.length} caught.`);
if (unnoticed.length > 0) {
  console.log(`Nobody noticed:\n${unnoticed.map((u) => `  ${u}`).join("\n")}`);
  process.exit(1);
}
