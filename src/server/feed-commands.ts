// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadFiles, loadLastChanges, loadPlaces, loadSubjects, type Change } from "@/db/load";
import { differences, sayDifference, type Difference } from "@/domain/claims-comparison";
import { dayIn } from "@/domain/dates";
import { lastNames } from "@/domain/directory";
import { STATUS_NAMES, neverPaid, outside, type Entry, type Listing } from "@/domain/feed";
import type { Role } from "@/domain/types";
import { ClaimsDown, recordsOf, setAnswers } from "@/payer/claims";
import type { Context, Result } from "./context";
import { COORDINATOR, must, onDesk } from "./unit-of-work";
import { syncNetworkChanges, entriesIn, lastOf, sendChanges, writeChanges } from "./feed";

/** What people can do about the directory and the claims system: put an address right, send again, compare, correct. */

export const mayMendFeed = (role: Role) => COORDINATOR.includes(role);

/** Does not wait for the next try. */
export const sendAgain = (ctx: Context): Promise<Result> =>
  onDesk(ctx, "resend the changes to the claims system", COORDINATOR, async (change) => {
    await change(async ({ tx, log }) => {
      const waiting = await tx.query("update credentialing.network_change set try_after = now(), claims = 'waiting' where workspace_id = $1 and claims in ('waiting', 'refused') returning id", [ctx.workspaceId]);
      must(waiting.length > 0, "No changes are waiting.");
      await log("sent_again", `Resent ${waiting.length === 1 ? "one change" : `${waiting.length} changes`} to the claims system.`);
    });
    const taken = await sendChanges(ctx.db, ctx.workspaceId);
    const left = await ctx.db.query<{ claims: Change["claims"]; answer: string | null }>(
      "select claims, answer from credentialing.network_change where workspace_id = $1 and claims in ('waiting', 'refused') order by seq",
      [ctx.workspaceId],
    );
    const refused = left.filter(({ claims }) => claims === "refused");
    const waiting = left.length - refused.length;
    const some = (n: number) => (n === 1 ? "one change" : `${n} changes`);
    // Sending a refused change again does not help until its cause is corrected. So the cause is part of the message.
    return [
      taken > 0 ? `The claims system accepted ${some(taken)}.` : refused.length === 0 && "The claims system did not accept any changes.",
      refused.length > 0 && `${taken > 0 ? "It" : "The claims system"} rejected ${some(refused.length)}.`,
      ...new Set(refused.map(({ answer }) => answer)),
      waiting > 0 && `${waiting === 1 ? "One change is" : `${waiting} changes are`} still waiting.`,
    ]
      .filter(Boolean)
      .join(" ");
  });

/** `onItsWay` when claims has not taken the last change yet. Then there is nothing to correct. */
export type Wrong = Difference & { onItsWay: boolean };
const ON_ITS_WAY: Change["claims"][] = ["waiting", "refused"];

/** What claims has wrong, or null when it does not answer. Changes nothing. */
export async function compareClaims({ db, workspaceId }: Pick<Context, "db" | "workspaceId">): Promise<Wrong[] | null> {
  try {
    const records = await recordsOf(db, workspaceId);
    const [changes, subjects, files] = await Promise.all([loadLastChanges(db, workspaceId), loadSubjects(db, workspaceId), loadFiles(db, workspaceId)]);
    const last = lastOf(changes);
    return differences(entriesIn(last), records, (npi) => neverPaid(npi, { subjects, files })).map((one) => ({ ...one, onItsWay: ON_ITS_WAY.includes(last.get(one.key)?.claims ?? "taken") }));
  } catch (error) {
    if (error instanceof ClaimsDown) return null;
    throw error;
  }
}

/** Tells claims again about one line that it has wrong. */
export const correctClaims = (ctx: Context, key: string): Promise<Result> =>
  onDesk(ctx, "correct the claims system", COORDINATOR, async (change) => {
    const wrong = (await compareClaims(ctx))?.find((one) => one.key === key);
    must(wrong, "The claims system is already correct or is not responding. Compare again.");
    must(!wrong.onItsWay, "The claims system has not accepted the last change yet. Resend that one first.");
    await change(async ({ tx, log }) => {
      const ws = ctx.workspaceId;
      await tx.query("select 1 from credentialing.feed where workspace_id = $1 for update", [ws]);
      const last = lastOf(await loadLastChanges(tx, ws)).get(key)?.entry;
      const [npi, placeId] = key.split(" ");
      const today = dayIn(ctx.now);
      const [subjects, files] = await Promise.all([loadSubjects(tx, ws), loadFiles(tx, ws)]);
      const nobody: Entry = {
        npi, name: wrong.name, providerId: null, person: true, taxonomy: [], place: { id: placeId, name: wrong.placeName, street: "", city: "", state: "", zip: "", phone: "" },
        ...outside(neverPaid(npi, { subjects, files }), today, "The claims system listed this provider, who is not in the network."),
        listing: { accepting: null, languages: [], sex: null },
      };
      await writeChanges(tx, ws, ctx.now, [{ entry: last ?? nobody, claims: true, members: false }], null);
      const had = wrong.claims ? `"${STATUS_NAMES[wrong.claims.status]}" since ${wrong.claims.since}` : "nothing";
      const detail = { npi, place: placeId, had: wrong.claims };
      await log("corrected_claims", `Corrected the claims system: ${wrong.name} at ${wrong.placeName}. It had ${had}.`, detail);
    });
    await sendChanges(ctx.db, ctx.workspaceId);
    // A receipt says that claims took the message. Only what it has now says whether that helped.
    const now = await compareClaims(ctx);
    const still = now?.find((one) => one.key === key);
    if (!now || still?.onItsWay) return "Sent. The claims system has not accepted it yet.";
    return still ? `The claims system accepted the change but is still incorrect. ${sayDifference(still)} Contact the team that runs it.` : "The claims system is now correct.";
  });

/** The address and the phone number of a place, for every provider who works there. */
export const savePlace = (ctx: Context, placeId: string, input: { street: string; zip: string; phone: string }): Promise<Result> =>
  onDesk(ctx, "change the address of a place", COORDINATOR, async (change) => {
    const street = input.street.trim().replace(/\s+/g, " ");
    const [zip, phone] = [input.zip.trim(), input.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")];
    // Medicare's site cannot find a box on a map, and neither can a member.
    must(!/^p\.?\s*o\.?\s*box/i.test(street), "Enter the street address that members visit. A PO box is not accepted.");
    must(/^\d+\w?\s+\S.{2,}$/.test(street) && street.length <= 120, "Enter the number and street, such as 1200 East 15th Street.");
    must(/^\d{5}$/.test(zip), "A ZIP code has five digits.");
    must(/^[2-9]\d{2}[2-9]\d{6}$/.test(phone), "Enter the ten-digit phone number with its area code.");
    const place = (await loadPlaces(ctx.db, ctx.workspaceId)).get(placeId);
    must(place, "This location was not found.");
    must(place.street !== street || place.zip !== zip || place.phone !== phone, "No changes were made, because these are the current values.");
    await change(async ({ tx, log }) => {
      await tx.query(
        `insert into credentialing.place_contact (workspace_id, location_id, street, zip, phone) values ($1, $2, $3, $4, $5)
         on conflict (workspace_id, location_id) do update set street = excluded.street, zip = excluded.zip, phone = excluded.phone`,
        [ctx.workspaceId, placeId, street, zip, phone],
      );
      await log("place", `Changed the address of ${place.name}: ${street}, ${place.city} ${zip}, ${phone}.`, { place: placeId, before: { street: place.street, zip: place.zip, phone: place.phone } });
      await syncNetworkChanges(tx, ctx.workspaceId, ctx.now);
    });
    return `Saved. The directory is updated.`;
  });

const LANGUAGE = /^\p{L}[\p{L} ()-]{1,30}$/u;

/** What members ask about a provider. */
export const saveListing = (ctx: Context, providerId: string, input: { accepting: string; languages: string; sex: string; lastName: string }): Promise<Result> =>
  onDesk(ctx, "change the directory details", COORDINATOR, async (change) => {
    const languages = [...new Set(input.languages.split(/[,;]/).map((l) => l.trim().toLowerCase()).filter(Boolean))];
    must(languages.length <= 8 && languages.every((l) => LANGUAGE.test(l)), "Enter up to eight languages, separated by commas.");
    must(["yes", "no", ""].includes(input.accepting) && ["Female", "Male", ""].includes(input.sex), "Choose one of the answers.");
    const subject = (await loadSubjects(ctx.db, ctx.workspaceId)).get(providerId);
    must(subject, "This provider was not found.");
    const person = subject.kind === "practitioner";
    const lastName = person ? input.lastName : "";
    must(lastName === "" || lastNames(subject.name).includes(lastName), "Choose one of the answers.");
    const listing: Listing = {
      accepting: input.accepting === "" ? null : input.accepting === "yes",
      languages,
      sex: person && input.sex !== "" ? (input.sex as "Female" | "Male") : null,
      ...(lastName !== "" && { lastName }),
    };
    await change(async ({ tx, log }) => {
      await tx.query(
        `insert into credentialing.listing (workspace_id, provider_id, accepting, languages, sex, last_name) values ($1, $2, $3, $4::text[], $5, $6)
         on conflict (workspace_id, provider_id) do update set accepting = excluded.accepting, languages = excluded.languages, sex = excluded.sex, last_name = excluded.last_name`,
        [ctx.workspaceId, providerId, listing.accepting, listing.languages, listing.sex, listing.lastName ?? null],
      );
      await log("listing", `Changed the directory details for ${subject.name}.`, { provider: providerId, now: listing });
      await syncNetworkChanges(tx, ctx.workspaceId, ctx.now);
    });
    return "Saved.";
  });

/** Only in the demo: takes the claims system away, so that everybody can see what happens then. */
export const switchClaims = (ctx: Context, on: boolean): Promise<Result> =>
  onDesk(ctx, "turn the claims system on or off", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      await setAnswers(tx, ctx.workspaceId, on);
      await log("claims_switched", on ? "Turned the sample claims system on again." : "Turned the sample claims system off for a test.");
      return on ? "The claims system is back online." : "The claims system is off. Changes will wait until it is back online.";
    }),
  );
