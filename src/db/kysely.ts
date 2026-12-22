// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type DatabaseConnection, type Dialect } from "kysely";
import type { Db } from "./client";

/**
 * Lets the sign-in library use the same connection as everything else, hosted or in-process. It writes its queries
 * with Kysely, so this hands each finished query to our own Db.
 */
export function dialectFor(db: Db): Dialect {
  const connection: DatabaseConnection = {
    async executeQuery<R>({ sql, parameters }: { sql: string; parameters: readonly unknown[] }) {
      const { rows, changed } = await db.execute(sql, [...parameters]);
      return { rows: rows as R[], numAffectedRows: BigInt(changed) };
    },
    streamQuery() {
      throw new Error("Streaming is not used here.");
    },
  };
  // The library runs without transactions unless it is told it has them, and it is not.
  const none = async () => {
    throw new Error("Transactions go through Db, not through Kysely.");
  };
  return {
    createAdapter: () => new PostgresAdapter(),
    createQueryCompiler: () => new PostgresQueryCompiler(),
    createIntrospector: (kysely) => new PostgresIntrospector(kysely),
    createDriver: () => ({
      init: async () => {},
      acquireConnection: async () => connection,
      releaseConnection: async () => {},
      beginTransaction: none,
      commitTransaction: none,
      rollbackTransaction: none,
      destroy: async () => {},
    }),
  };
}
