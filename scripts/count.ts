// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { z } from "zod";
import { OKLAHOMA } from "../src/domain/cost";

/**
 * Counts who is enrolled in Medicare from Oklahoma, from the list CMS publishes every quarter.
 * The costs page starts from these two numbers, so anyone can check them.
 */

const RELEASE = { date: "October 1, 2026", id: "2457ea29-fc82-48b0-86ec-3b0755de7515" };
const SIZE = 5000;
const AT_ONCE = 6;
/** The kinds of facility a plan has to review, from the Medicare Managed Care Manual, chapter 6, section 70. */
const FACILITY = /^PART A PROVIDER|AMBULATORY SURGICAL|INDEPENDENT CLINICAL LAB|PORTABLE X-RAY/;

const Rows = z.array(z.object({ NPI: z.string(), STATE_CD: z.literal("OK"), LAST_NAME: z.string(), PROVIDER_TYPE_DESC: z.string() }));

async function page(number: number) {
  const url = `https://data.cms.gov/data-api/v1/dataset/${RELEASE.id}/data?filter[STATE_CD]=OK&size=${SIZE}&offset=${number * SIZE}`;
  const answer = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!answer.ok) throw new Error(`CMS answered ${answer.status}`);
  return Rows.parse(await answer.json());
}

async function main() {
  const rows: z.infer<typeof Rows> = [];
  for (let start = 0, more = true; more; start += AT_ONCE) {
    const pages = await Promise.all(Array.from({ length: AT_ONCE }, (_, i) => page(start + i)));
    rows.push(...pages.flat());
    more = pages.at(-1)!.length === SIZE;
  }
  // Someone enrolled twice has one number, so count numbers and not rows.
  const different = (list: typeof rows) => new Set(list.map((row) => row.NPI)).size;
  const isPerson = (row: (typeof rows)[number]) => row.LAST_NAME.trim() !== "";
  const clinicians = different(rows.filter(isPerson));
  const facilities = different(rows.filter((row) => !isPerson(row) && FACILITY.test(row.PROVIDER_TYPE_DESC)));

  console.log(`Medicare enrollment in Oklahoma, released ${RELEASE.date}`);
  console.log(`${clinicians.toLocaleString("en-US")} people, ${facilities.toLocaleString("en-US")} facilities a plan has to review`);
  if (clinicians !== OKLAHOMA.clinicians || facilities !== OKLAHOMA.facilities) {
    console.error("The costs page uses other numbers. Update src/domain/cost.ts.");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
