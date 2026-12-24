// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFiles } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import { DEMO_DATE } from "@/seed/world";

/** The step between a form in the browser and a command. The framework is stood in for, and nothing else is. */

const browser = vi.hoisted(() => ({ cookies: new Map<string, string>(), address: "203.0.113.7" as string | null, db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.address ? { "x-forwarded-for": browser.address } : {}),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const actions = await import("@/app/actions");
const { LIMITS, addressMark } = await import("@/server/workspace");

let db: Db;
beforeAll(async () => {
  browser.db = db = await openEmbedded();
  await migrate(db);
});
beforeEach(() => browser.cookies.clear());

const copies = () => db.query<{ id: string; from: string | null }>(`select id, opened_from as "from" from credentialing.workspace order by created_at`);
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

it("starting over still counts toward the visitor's address", async () => {
  await expect(actions.openDemo()).rejects.toThrow("went to /overview");
  const [first] = await copies();
  expect(first.from).toBe(addressMark("203.0.113.7"));
  await expect(actions.startOver()).rejects.toThrow("went to /overview");
  const after = await copies();
  expect(after).toHaveLength(1);
  expect(after[0].id).not.toBe(first.id);
  expect(after[0].from).toBe(first.from);
  // Forty times in a day is the most. The desk that is there stays as it is.
  await db.query("update credentialing.workspace set opened_at = array_fill(now(), array[$1::int])", [LIMITS.fromOneAddressADay]);
  await expect(actions.startOver()).rejects.toThrow("went to /?busy=today");
  expect(await copies()).toEqual(after);
  await db.query("update credentialing.workspace set opened_at = array[now()]");
});

it("a signature carries what was on the page", async () => {
  await expect(actions.openDemo()).rejects.toThrow("went to /overview");
  browser.cookies.set("desk_person", "brandt");
  const [file] = await loadFiles(db, browser.cookies.get("desk_workspace")!, "fenwick");
  const signed = { caseId: "fenwick", outcome: "approved", reason: "Everything was checked and nothing is open.", reviewInMonths: "36" };
  expect(await actions.decide(null, form(signed))).toMatchObject({ ok: false });
  expect(await actions.decide(null, form({ ...signed, fingerprint: "an older page" }))).toMatchObject({ ok: false, error: expect.stringContaining("evidence changed") });
  expect(await actions.decide(null, form({ ...signed, fingerprint: evidenceHash(evidenceRecord(file, evaluate(file, DEMO_DATE))) }))).toMatchObject({ ok: true });
});
