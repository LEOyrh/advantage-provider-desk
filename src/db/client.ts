// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/**
 * One interface over two Postgres drivers: a hosted database when DATABASE_URL is set, and otherwise a real Postgres
 * inside the process (PGlite) for tests and local work. Both run the same SQL and triggers.
 */

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Like `query`, but also returns the number of changed rows. */
  execute(sql: string, params?: unknown[]): Promise<{ rows: Row[]; changed: number }>;
  /** Runs the work in a transaction, so all of it is saved or none of it. */
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
  /** Runs several statements at once, without parameters. For migrations only. */
  script(sql: string): Promise<void>;
}

const HOSTED_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;

/**
 * Seconds until an idle connection is closed. A paused server can't close it in time, so the check is repeated on the
 * next query.
 */
const IDLE = 20;

/**
 * Opens the hosted database. Vercel pauses the server between visitors, and a connection can break in the meantime
 * without an error. A query on a broken connection would wait for many minutes.
 *
 * To avoid that, the first query after a break uses new connections, and a query without a response fails after
 * `patience` seconds. The user then sees an error and can try again. The retry also uses new connections, because the
 * others have usually broken too.
 */
export async function openHosted(url: string, patience = 10): Promise<Db> {
  const { default: postgres } = await import("postgres");
  // The connection pooler can use a different session for each query, so prepared statements are turned off.
  const connect = () => postgres(url, { prepare: false, max: 5, idle_timeout: IDLE, connect_timeout: patience, query_timeout: patience, cancel_timeout: 3, onnotice: () => {} });
  let pool = connect();
  let running = 0;
  let lastUsed = Date.now();
  type Pool = typeof pool;
  async function use<T>(work: (sql: Pool) => Promise<T>): Promise<T> {
    if (running === 0 && Date.now() - lastUsed > IDLE * 1000) {
      pool.end({ timeout: 0 }).catch(() => {});
      pool = connect();
    }
    running++;
    const mine = pool;
    try {
      return await work(mine);
    } catch (error) {
      if (pool === mine && /^(QUERY_TIMEOUT|CONNECTION_|CONNECT_TIMEOUT)/.test(String((error as { code?: unknown } | null)?.code))) {
        pool = connect();
        mine.end({ timeout: 60 }).catch(() => {}); // queries still running on the old connections have this long to finish
      }
      throw error;
    } finally {
      running--;
      lastUsed = Date.now();
    }
  }

  type Runner = Pick<Pool, "unsafe">;
  const wrap = (on: <T>(work: (run: Runner) => Promise<T>) => Promise<T>, transaction: Db["transaction"]): Db => ({
    query: <T>(text: string, params: unknown[] = []) => on(async (run) => (await run.unsafe(text, params as never[])) as unknown as T[]),
    execute: (text, params = []) =>
      on(async (run) => {
        const rows = await run.unsafe(text, params as never[]);
        return { rows: [...rows], changed: rows.count };
      }),
    script: (text) =>
      on(async (run) => {
        await run.unsafe(text);
      }),
    transaction,
  });
  return wrap(use, (work) =>
    use(async (sql) =>
      (await sql.begin((tx) => {
        const inside: Db = wrap((step) => step(tx), (nested) => nested(inside));
        return work(inside);
      })) as never,
    ),
  );
}

export async function openEmbedded(folder?: string): Promise<Db> {
  const [{ PGlite }, { vector }] = await Promise.all([import("@electric-sql/pglite"), import("@electric-sql/pglite-pgvector")]);
  const lite = await PGlite.create({ dataDir: folder, extensions: { vector } });
  type Runner = Pick<typeof lite, "query" | "exec">;
  const wrap = (run: Runner, transaction: Db["transaction"]): Db => ({
    query: async <T>(text: string, params: unknown[] = []) => (await run.query<T>(text, params)).rows,
    execute: async (text, params = []) => {
      const { rows, affectedRows } = await run.query<Row>(text, params);
      return { rows, changed: affectedRows ?? 0 };
    },
    script: async (text) => {
      await run.exec(text);
    },
    transaction,
  });
  return wrap(lite, (work) =>
    lite.transaction((tx) => {
      const inside: Db = wrap(tx as unknown as Runner, (nested) => nested(inside));
      return work(inside);
    }),
  );
}

export async function migrate(db: Db, folder = path.join(/* turbopackIgnore: true */ process.cwd(), "db", "migrations")): Promise<string[]> {
  // The table keeps the project's original name. With a new name, the hosted database would run every migration again.
  await db.script("create table if not exists public.countersign_migration (name text primary key, ran_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from public.countersign_migration")).map((row) => row.name));
  const pending = (await readdir(/* turbopackIgnore: true */ folder)).filter((name) => name.endsWith(".sql") && !done.has(name)).sort();
  for (const name of pending) {
    const text = await readFile(path.join(/* turbopackIgnore: true */ folder, name), "utf8");
    await db.transaction(async (tx) => {
      await tx.script(text);
      await tx.query("insert into public.countersign_migration (name) values ($1)", [name]);
    });
  }
  return pending;
}

// Next.js reloads modules during development, so the open database is kept on the global object.
const shared = globalThis as unknown as { deskDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!HOSTED_URL && process.env.VERCEL) throw new Error("DATABASE_URL is not set. The in-process database is for tests and local work only.");
  shared.deskDb ??= HOSTED_URL
    ? openHosted(HOSTED_URL)
    : openEmbedded().then(async (db) => {
        await migrate(db);
        return db;
      });
  return shared.deskDb;
}
