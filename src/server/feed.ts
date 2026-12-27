// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Db } from "@/db/client";
import { loadFiles, loadLastChanges, loadListings, loadMemberships, loadPeople, loadPlaces, loadRoster, loadSubjects, type Change } from "@/db/load";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { dayIn } from "@/domain/dates";
import { concernsClaims, concernsMembers, entriesOf, keyOf, momentOf, neverPaid, changesFor, type Entry } from "@/domain/feed";
import { knownBy } from "@/domain/known";
import { ClaimsDown, receive } from "@/payer/claims";
import { writeLog } from "./activity-log";
import { endLapsed } from "./lapses";
import { createNotices } from "./tell";
import { deskClock } from "./workspace";

/**
 * Tells the member directory and the claims system what the plan decided. Each update is saved in the same transaction
 * as the change that caused it. It is sent afterwards and retried until the claims system returns a receipt.
 */

export const FEED = {
  /** After this many tries without a response, the coordinators get a notice. The retries continue. */
  tellAfter: 3,
  /** Minutes until the next try. The last value repeats. */
  wait: [1, 5, 15, 60],
  /** The most updates one run sends for a workspace. */
  atOnce: 100,
} as const;

export const lastOf = <C extends Change>(changes: C[]) => new Map(changes.map((change) => [keyOf(change.entry), change]));
export const entriesIn = (last: Map<string, Change>) => new Map([...last].map(([key, { entry }]) => [key, entry]));

/**
 * Works out what changed for the directory and the claims system, and saves it. Call it at the end of every change that
 * can affect a provider in the network. It locks the workspace's feed row, which is always the last lock taken.
 */
export async function syncNetworkChanges(tx: Db, ws: string, now: Date, caseId: string | null = null): Promise<void> {
  // The same change can also alter the evidence behind a decline that is waiting for its second reviewer.
  await endLapsed(tx, ws, now);
  await tx.query("select 1 from credentialing.feed where workspace_id = $1 for update", [ws]);
  const today = dayIn(now);
  const [subjects, memberships, files, roster, places, listings, changes] = await Promise.all([
    loadSubjects(tx, ws), loadMemberships(tx, ws), loadFiles(tx, ws), loadRoster(tx, ws), loadPlaces(tx, ws), loadListings(tx, ws), loadLastChanges(tx, ws),
  ]);
  const known = knownBy([...subjects.values()], memberships, files, today);
  const told = lastOf(changes);
  const moments = files.map((file) => momentOf(file, today));
  const entries = entriesOf({ today, subjects, memberships, moments, known, roster, places, listings });
  const news = changesFor(entriesIn(told), entries, today, (npi) => neverPaid(npi, { subjects, files }));
  if (news.length === 0) return;
  const forClaims = (entry: Entry) => {
    const before = told.get(keyOf(entry));
    // If the claims system hasn't accepted the previous update, send this one too. The latest update then always shows
    // whether claims is up to date.
    return concernsClaims(before?.entry, entry) || before?.claims === "waiting" || before?.claims === "refused";
  };
  // Updates for other providers can come up in the same run, for example because a date has passed. Only updates about
  // this file's provider or its staff are linked to the file.
  const about = files.find((file) => file.record.id === caseId)?.record.subject;
  const isAbout = ({ providerId, npi }: Entry) => about !== undefined && (providerId === about.id || (about.kind === "organization" && (about.staff ?? []).some((one) => one.id === npi)));
  for (const [on, part] of [[caseId, news.filter(isAbout)], [null, news.filter((entry) => !isAbout(entry))]] as const) {
    if (part.length > 0) await writeChanges(tx, ws, now, part.map((entry) => ({ entry, claims: forClaims(entry), members: concernsMembers(told.get(keyOf(entry))?.entry, entry) })), on);
  }
}

/**
 * Saves updates, replaces older ones for the same provider and location, and writes the log entry. The caller must hold
 * the lock on the workspace's feed row.
 */
export async function writeChanges(tx: Db, ws: string, now: Date, news: { entry: Entry; claims: boolean; members: boolean }[], caseId: string | null) {
  // Updates that claims hasn't accepted are now outdated. If one did arrive, the new update has a higher version and
  // wins.
  await tx.query(
    `update credentialing.network_change c set claims = 'replaced'
     from jsonb_to_recordset($2::text::jsonb) n(npi text, place text) where c.workspace_id = $1 and c.npi = n.npi and c.location_id = n.place and c.claims in ('waiting', 'refused')`,
    [ws, JSON.stringify(news.filter((n) => n.claims).map(({ entry }) => ({ npi: entry.npi, place: entry.place.id })))],
  );
  // The directory reports its last change in whole seconds, so each batch gets a second of its own. `clock_timestamp()`
  // gives the time after the wait for the lock, while `now()` would give the start of the transaction.
  const [{ at }] = await tx.query<{ at: string }>("select greatest(clock_timestamp(), max(told_at) + interval '1 second')::text as at from credentialing.network_change where workspace_id = $1", [ws]);
  const made = news.map(({ entry, claims, members }) => ({
    ...rows.changeRow(ws, { entry, claims: claims ? "waiting" : "not_needed", forMembers: members, caseId, madeOn: dayIn(now) }),
    told_at: at,
  }));
  await insert(tx, "network_change", made);
  const names = [...new Set(news.map(({ entry }) => entry.name))];
  const howMany = news.length === 1 ? "One change" : `${news.length} changes`;
  await writeLog(tx, ws, now, {
    actor: "system",
    action: "told",
    caseId,
    summary: `${howMany} for the directory${news.some((n) => n.claims) ? " and the claims system" : ""}: ${names.slice(0, 10).join(", ")}${names.length > 10 ? ` and ${names.length - 10} more` : ""}.`,
    detail: { changes: news.map(({ entry: { npi, place, status, since, listed } }) => ({ npi, place: place.id, status, since, listed })) },
  });
}

/**
 * Sends the updates that are due in one workspace, and returns how many got a receipt. Several runs at once are safe.
 */
export async function sendChanges(db: Db, ws: string): Promise<number> {
  // Claim each update by moving its next try ahead. If this run stops halfway, a later run picks it up at that time.
  const due = await db.query<{ id: string; seq: number; entry: Entry; tries: number; caseId: string | null }>(
    `update credentialing.network_change c set tries = c.tries + 1, try_after = now() + make_interval(mins => ($3::int[])[least(c.tries + 1, cardinality($3::int[]))])
     where c.workspace_id = $1 and c.id in (
       select id from credentialing.network_change where workspace_id = $1 and claims = 'waiting' and try_after <= now() order by seq limit $2 for update skip locked)
     returning c.id, c.seq::int as seq, c.entry, c.tries, c.case_id as "caseId"`,
    [ws, FEED.atOnce, FEED.wait],
  );
  let taken = 0;
  let down = false;
  for (const { id, seq, entry, tries, caseId } of due.sort((a, b) => a.seq - b.seq)) {
    const { npi, name, status, since } = entry;
    const { id: placeId, name: placeName, street, city, state, zip } = entry.place;
    try {
      // After one failed response, don't wait for the claims system again in this run.
      if (down) throw new ClaimsDown();
      const reply = await receive(db, ws, { id, version: seq, npi, name, place: { id: placeId, name: placeName, street, city, state, zip }, status, since });
      if (reply.taken) taken += 1;
      await note(db, ws, id, reply.taken ? { claims: "taken", receipt: reply.receipt } : { claims: "refused", answer: reply.says });
      if (!reply.taken) await tellCoordinators(db, ws, caseId, `${id} refused`, `The claims system rejected ${name} at ${placeName}. ${reply.says}`);
    } catch (error) {
      if (!(error instanceof ClaimsDown)) console.error("A message to claims did not go through.", error);
      down = true;
      await note(db, ws, id, { claims: "waiting", answer: "No response." });
      if (tries === FEED.tellAfter) await tellCoordinators(db, ws, caseId, `${id} waits`, `The claims system has not responded after ${tries} attempts. It does not have the latest change for ${name} at ${placeName} yet.`);
    }
  }
  return taken;
}

/** Changes the update only while it is still waiting, because a newer one may have replaced it. */
const note = (db: Db, ws: string, id: string, { claims, receipt = null, answer = null }: { claims: Change["claims"]; receipt?: string | null; answer?: string | null }) =>
  db.query("update credentialing.network_change set claims = $3, receipt = $4, answer = $5 where workspace_id = $1 and id = $2::uuid and claims = 'waiting'", [ws, id, claims, receipt, answer]);

async function tellCoordinators(db: Db, ws: string, caseId: string | null, about: string, says: string) {
  await db.transaction(async (tx) => {
    const people = (await loadPeople(tx, ws)).filter((p) => p.role === "coordinator");
    await createNotices(tx, ws, people.map((p) => ({ to: p.id, kind: "feed", caseId, about, says })), await deskClock(tx, ws));
  });
}

/** Sends what is due in every workspace. For the hourly run. */
export async function sendEverywhere(db: Db): Promise<number> {
  const desks = await db.query<{ ws: string }>("select distinct workspace_id as ws from credentialing.network_change where claims = 'waiting' and try_after <= now() limit 200");
  let taken = 0;
  // A failure in one workspace must not stop the others.
  for (const { ws } of desks) taken += await sendChanges(db, ws).catch((error) => (console.error("Could not send the changes of a desk.", error), 0));
  return taken;
}
