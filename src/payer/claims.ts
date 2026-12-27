// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import type { ClaimsRecord } from "@/domain/claims-comparison";
import type { Status } from "@/domain/feed";

/**
 * A simulated claims system. In a real health plan, it pays the bills and belongs to another team or company. This one
 * can be down, refuse a message, receive one twice, or receive two in the wrong order, so the app's handling can be
 * shown and tested. A real system would take a file or an API call in its own format, and only this file would change.
 */

/** Only what the claims system needs. The reason for a hold isn't sent. */
export interface ToClaims {
  /** A message that is sent again keeps its id. */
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
    // The claims system needs an address to start paying a provider, but not to stop.
    if (!place.street && message.status === "in_network") return { taken: false, says: `The address of ${place.name} has no street.` };

    const [{ receipts }] = await tx.query<{ receipts: number }>("update credentialing.claims_system set receipts = receipts + 1 where workspace_id = $1 returning receipts", [ws]);
    const receipt = `CL-${String(receipts).padStart(6, "0")}`;
    await tx.query("insert into credentialing.claims_message (workspace_id, id, receipt) values ($1, $2::uuid, $3)", [ws, message.id, receipt]);
    // An older message that arrives late changes nothing.
    await tx.query(
      `insert into credentialing.claims_record as r (workspace_id, npi, place_id, name, place_name, status, since, version) values ($1, $2, $3, $4, $5, $6, $7::date, $8::bigint)
       on conflict (workspace_id, npi, place_id) do update set name = excluded.name, place_name = excluded.place_name, status = excluded.status, since = excluded.since, version = excluded.version
       where r.version < excluded.version`,
      [ws, message.npi, place.id, message.name, place.name, message.status, message.since, message.version],
    );
    return { taken: true, receipt };
  });

/**
 * Every record in the claims system. The plan compares them with its own from time to time, because messages can get
 * lost.
 */
export const recordsOf = (db: Db, ws: string): Promise<ClaimsRecord[]> =>
  db.transaction(async (tx) => {
    await mustAnswer(tx, ws);
    return tx.query<ClaimsRecord>(
      `select npi, name, place_id as "placeId", place_name as "placeName", status, since::text as since, version::int as version from credentialing.claims_record where workspace_id = $1 order by name, place_name`,
      [ws],
    );
  });

/** Turns the claims system off or on, to show in the demo what happens when it is down. */
export const setAnswers = async (tx: Db, ws: string, answers: boolean) => void (await tx.query("update credentialing.claims_system set answers = $2 where workspace_id = $1", [ws, answers]));
export const doesAnswer = async (db: Db, ws: string) => (await db.query<{ answers: boolean }>("select answers from credentialing.claims_system where workspace_id = $1", [ws]))[0]?.answers ?? true;
