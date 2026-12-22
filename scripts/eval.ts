// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import recorded from "../src/extraction/recorded.json";
import { score, type Miss } from "../src/extraction/score";
import { ALL_PAPERS } from "../src/seed/world";

/** Prints how well the recorded readings match the documents. Run with `npm run eval`. */

const result = score(ALL_PAPERS, recorded.readings);
const list = (title: string, misses: Miss[]) => {
  console.log(`${title}: ${misses.length}`);
  for (const m of misses) console.log(`  ${m.paper} ${m.field}: document says "${m.expected}", model said ${m.got === null ? "nothing" : `"${m.got}"`}`);
};

console.log(`Model ${recorded.model}, prompts ${[...new Set(Object.values(recorded.prompts))].sort().join(" and ")}, last run on ${recorded.ranOn}`);
console.log(`${result.documents} documents, ${result.values} values, ${result.correct} right and backed by a quote`);
list("Left out", result.missed);
list("Wrong, stopped by the quote check", result.caught);
list("Wrong, got past the quote check", result.slipped);
list("Right, refused by the quote check", result.refused);
