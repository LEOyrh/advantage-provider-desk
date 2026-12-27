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
 * Tells the member directory and the claims system what the plan decided. What is new is written down in the same
 * transaction as the change it comes from, so neither can be there without the other. It is sent after that, and sent
 * again until there is a receipt.
 */

export const FEED = {
  /** After this many tries without an answer, a person hears of it. It goes on trying. */
  tellAfter: 3,
  /** Minutes until the next try. The last one repeats. */
  wait: [1, 5, 15, 60],
  /** What one run sends at most. */
  atOnce: 100,
} as const;

/** The last thing that was said about each provider at each place. */
export const lastOf = <C extends Change>(changes: C[]) => new Map(changes.map((change) => [keyOf(change.entry), change]));
export const entriesIn = (last: Map<string, Change>) => new Map([...last].map(([key, { entry }]) => [key, entry]));

/**
 * Works out what is new and writes it down. Call it at the end of every change that can matter to a provider in the
 * network. Two at once take turns on the row of this desk, which is always the last thing anybody takes.
 */
export async function syncNetworkChanges(tx: Db, ws: string, now: Date, caseId: string | null = null): Promise<void> {
  // The same change can take the evidence away under a decline that waits for its second reviewer.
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
    // What claims has not taken yet goes along with the new one. So the last change always says how far claims is.
    return concernsClaims(before?.entry, entry) || before?.claims === "waiting" || before?.claims === "refused";
  };
  // A day that has come can bring news about others along. Only what has to do with this file goes on it.
  const about = files.find((file) => file.record.id === caseId)?.record.subject;
  const isAbout = ({ providerId, npi }: Entry) => about !== undefined && (providerId === about.id || (about.kind === "organization" && (about.staff ?? []).some((one) => one.id === npi)));
  for (const [on, part] of [[caseId, news.filter(isAbout)], [null, news.filter((entry) => !isAbout(entry))]] as const) {
    if (part.length > 0) await writeChanges(tx, ws, now, part.map((entry) => ({ entry, claims: forClaims(entry), members: concernsMembers(told.get(keyOf(entry))?.entry, entry) })), on);
  }
}

/**
 * Every change comes through here: the older ones for the same place are done with, and there is a line in the log.
 * Whoever calls it holds the row of this desk.
 */
export async function writeChanges(tx: Db, ws: string, now: Date, news: { entry: Entry; claims: boolean; members: boolean }[], caseId: string | null) {
  // What nobody has taken yet is out of date now. If claims did hear it, the new one has a higher number.
  await tx.query(
    `update credentialing.network_change c set claims = 'replaced'
     from jsonb_to_recordset($2::text::jsonb) n(npi text, place text) where c.workspace_id = $1 and c.npi = n.npi and c.location_id = n.place and c.claims in ('waiting', 'refused')`,
    [ws, JSON.stringify(news.filter((n) => n.claims).map(({ entry }) => ({ npi: entry.npi, place: entry.place.id })))],
  );
  // A program that has the directory asks by the second whether it changed. So no two changes share one, and none is dated
  // to before it waited for its turn.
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

/** Sends what is due on one desk. Safe to run at any time, and by several at once. Returns how many got a receipt. */
export async function sendChanges(db: Db, ws: string): Promise<number> {
  // Taken by pushing the next try ahead. If this run dies here, that is when the next one picks it up.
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
      // One silence is enough to know that the others would wait as well.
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

/** Only while it is still waiting: a newer change can have replaced it in the meantime. */
const note = (db: Db, ws: string, id: string, { claims, receipt = null, answer = null }: { claims: Change["claims"]; receipt?: string | null; answer?: string | null }) =>
  db.query("update credentialing.network_change set claims = $3, receipt = $4, answer = $5 where workspace_id = $1 and id = $2::uuid and claims = 'waiting'", [ws, id, claims, receipt, answer]);

async function tellCoordinators(db: Db, ws: string, caseId: string | null, about: string, says: string) {
  await db.transaction(async (tx) => {
    const people = (await loadPeople(tx, ws)).filter((p) => p.role === "coordinator");
    await createNotices(tx, ws, people.map((p) => ({ to: p.id, kind: "feed", caseId, about, says })), await deskClock(tx, ws));
  });
}

/** Every desk with something that is due. For the hourly run. */
export async function sendEverywhere(db: Db): Promise<number> {
  const desks = await db.query<{ ws: string }>("select distinct workspace_id as ws from credentialing.network_change where claims = 'waiting' and try_after <= now() limit 200");
  let taken = 0;
  // One desk that fails must not keep the others from being sent.
  for (const { ws } of desks) taken += await sendChanges(db, ws).catch((error) => (console.error("Could not send the changes of a desk.", error), 0));
  return taken;
}
