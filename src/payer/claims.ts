// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import type { ClaimsRecord } from "@/domain/claims-comparison";
import type { Status } from "@/domain/feed";

/**
 * A stand-in for the claims system of a health plan, which pays the bills and belongs to another team or another
 * company. It is here so that the hard parts can be seen: it can be down, refuse a message, hear one twice, or hear two in
 * the wrong order. A real one takes a file or an API call of its own format, and only this file would change.
 */

/** Only what claims needs. The reason for a hold is nobody's business there. */
export interface ToClaims {
  /** The same message sent twice has the same id. */
  id: string;
  /** Later messages have higher numbers. */
  version: number;
  npi: string;
  name: string;
  place: { id: string; name: string; street: string; city: string; state: string; zip: string };
  status: Status;
  since: string;
}

export type ClaimsReply = { taken: true; receipt: string } | { taken: false; says: string };

export class ClaimsDown extends Error {}

async function mustAnswer(tx: Db, ws: string) {
  const [system] = await tx.query<{ answers: boolean }>("select answers from credentialing.claims_system where workspace_id = $1 for update", [ws]);
  if (!system?.answers) throw new ClaimsDown("The claims system did not respond.");
}

export const receive = (db: Db, ws: string, message: ToClaims): Promise<ClaimsReply> =>
  db.transaction(async (tx): Promise<ClaimsReply> => {
    await mustAnswer(tx, ws);
    const [before] = await tx.query<{ receipt: string }>("select receipt from credentialing.claims_message where workspace_id = $1 and id = $2::uuid", [ws, message.id]);
    if (before) return { taken: true, receipt: before.receipt };
    const { place } = message;
    // It needs an address to pay somebody, and none to stop.
    if (!place.street && message.status === "in_network") return { taken: false, says: `The address of ${place.name} has no street.` };

    const [{ receipts }] = await tx.query<{ receipts: number }>("update credentialing.claims_system set receipts = receipts + 1 where workspace_id = $1 returning receipts", [ws]);
    const receipt = `CL-${String(receipts).padStart(6, "0")}`;
    await tx.query("insert into credentialing.claims_message (workspace_id, id, receipt) values ($1, $2::uuid, $3)", [ws, message.id, receipt]);
    // An older message that comes late changes nothing.
    await tx.query(
      `insert into credentialing.claims_record as r (workspace_id, npi, place_id, name, place_name, status, since, version) values ($1, $2, $3, $4, $5, $6, $7::date, $8::bigint)
       on conflict (workspace_id, npi, place_id) do update set name = excluded.name, place_name = excluded.place_name, status = excluded.status, since = excluded.since, version = excluded.version
       where r.version < excluded.version`,
      [ws, message.npi, place.id, message.name, place.name, message.status, message.since, message.version],
    );
    return { taken: true, receipt };
  });

/** Everything it has. A plan asks for this every so often and compares, because messages get lost in ways nobody thought of. */
export const recordsOf = (db: Db, ws: string): Promise<ClaimsRecord[]> =>
  db.transaction(async (tx) => {
    await mustAnswer(tx, ws);
    return tx.query<ClaimsRecord>(
      `select npi, name, place_id as "placeId", place_name as "placeName", status, since::text as since, version::int as version from credentialing.claims_record where workspace_id = $1 order by name, place_name`,
      [ws],
    );
  });

/** For the demo: turns it off, so that everybody can see what happens then. */
export const setAnswers = async (tx: Db, ws: string, answers: boolean) => void (await tx.query("update credentialing.claims_system set answers = $2 where workspace_id = $1", [ws, answers]));
export const doesAnswer = async (db: Db, ws: string) => (await db.query<{ answers: boolean }>("select answers from credentialing.claims_system where workspace_id = $1", [ws]))[0]?.answers ?? true;
