// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "./client";

/** When each version was deployed. The release script writes a row, and the docs show them. */

export interface Deployment {
  id: string;
  version: string;
  commit: string | null;
  message: string | null;
  deployedAt: string;
}

export const recordDeployment = (db: Db, d: Omit<Deployment, "deployedAt">) =>
  db.query("insert into credentialing.deployment (id, version, commit, message) values ($1, $2, $3, $4) on conflict (id) do nothing", [d.id, d.version, d.commit, d.message]);

export const listDeployments = (db: Db) =>
  db.query<Deployment>(
    `select id, version, commit, message, to_char(deployed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "deployedAt"
     from credentialing.deployment order by deployed_at desc, id limit 200`,
  );
