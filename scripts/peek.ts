// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { evaluate } from "../src/domain/evaluate";
import { buildCases } from "../src/seed/build";
import { DEMO_DATE } from "../src/seed/world";

/** Prints where every sample file stands and what is still open. Handy after changing a rule. */

for (const { file } of buildCases()) {
  const result = evaluate(file, DEMO_DATE);
  const { stage, progress, route, clock, goodUntil } = result;
  console.log(`\n${file.record.subject.name} (${file.record.reason}): ${stage}, ${progress.done} of ${progress.total} lines done, goes to ${route}`);
  if (clock) console.log(`  clock: ${clock.label} by ${clock.dueOn} (${clock.daysLeft} days)`);
  if (goodUntil) console.log(`  good until ${goodUntil.on}, when "${goodUntil.line}" gets too old`);
  for (const line of result.lines.filter((l) => l.state !== "done")) {
    console.log(`  ${line.id}: ${line.state}`);
    for (const finding of line.findings) console.log(`    ${finding.title}. ${finding.detail}`);
  }
}
