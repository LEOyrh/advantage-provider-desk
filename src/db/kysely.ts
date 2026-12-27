// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type DatabaseConnection, type Dialect } from "kysely";
import type { Db } from "./client";

/**
 * Lets the sign-in library use the app's own database connection, hosted or in-process. The library builds its queries
 * with Kysely, and this passes each finished query to `Db`.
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
  // The library uses transactions only if it is configured to, and here it isn't.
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
