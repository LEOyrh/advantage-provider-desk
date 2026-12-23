// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { writeFile } from "node:fs/promises";
import { sha256 } from "../src/domain/hash";
import { textOf } from "../src/domain/page";
import { pageText } from "../src/extraction/page-text";
import { VECTOR_MODEL, VECTOR_SIZE } from "../src/extraction/page-vector";
import { SCANS } from "../src/seed/scans";

/** Turns the words of each page into numbers, so that pages that look alike can be found. Costs far less than a cent. */

const cos = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0) / Math.hypot(...a) / Math.hypot(...b);

async function main() {
  const words = SCANS.map((scan) => textOf(pageText(scan.id)));
  const response = await fetch("https://ai-gateway.vercel.sh/v1/embeddings", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.VERCEL_OIDC_TOKEN}` },
    body: JSON.stringify({ model: VECTOR_MODEL, input: words, providerOptions: { gateway: { zeroDataRetention: true } } }),
  });
  if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 300)}`);
  const { data } = (await response.json()) as { data: { embedding: number[] }[] };
  // The first numbers of a vector carry the most. This model was trained so that the rest can be cut off.
  const pages = SCANS.map((scan, i) => ({ id: scan.id, vector: data[i].embedding.slice(0, VECTOR_SIZE).map((n) => Number(n.toFixed(6))) }));
  for (const { id, vector } of pages) {
    if (vector.length !== VECTOR_SIZE) throw new Error(`${id} came back with ${vector.length} numbers.`);
    const near = pages.filter((p) => p.id !== id).map((p) => ({ id: p.id, like: cos(vector, p.vector) })).sort((a, b) => b.like - a.like);
    console.log(`${id.padEnd(9)} ${near.map((p) => `${p.id} ${p.like.toFixed(2)}`).join("  ")}`);
  }
  await writeFile("src/extraction/vectors.json", `{ "model": ${JSON.stringify(VECTOR_MODEL)}, "words": ${JSON.stringify(sha256(words))}, "pages": {\n${pages.map(({ id, vector }) => `${JSON.stringify(id)}: ${JSON.stringify(vector)}`).join(",\n")}\n} }\n`);
}

void main();

