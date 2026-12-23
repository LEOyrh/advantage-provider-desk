// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { loadFiles, loadLastChanges, loadPlaces, loadSubjects, type Change } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { lastNames } from "@/domain/directory";
import { STATUS_NAMES, differences, neverPaid, outside, sayDifference, type Difference, type Entry, type Listing } from "@/domain/feed";
import type { Role } from "@/domain/types";
import { ClaimsDown, recordsOf, setAnswers } from "@/payer/claims";
import { COORDINATOR, must, onDesk, type Context, type Result } from "./commands";
import { bringUpToDate, entriesIn, lastOf, sendChanges, writeChanges } from "./feed";

/** What people can do about the directory and the claims system: put an address right, send again, compare, correct. */

export const mayMendFeed = (role: Role) => COORDINATOR.includes(role);

/** Does not wait for the next try. */
export const sendAgain = (ctx: Context): Promise<Result> =>
  onDesk(ctx, "send the changes to claims again", COORDINATOR, async (change) => {
    await change(async ({ tx, log }) => {
      const waiting = await tx.query("update credentialing.network_change set try_after = now(), claims = 'waiting' where workspace_id = $1 and claims in ('waiting', 'refused') returning id", [ctx.workspaceId]);
      must(waiting.length > 0, "Nothing is waiting.");
      await log("sent_again", `Sent ${waiting.length === 1 ? "one change" : `${waiting.length} changes`} to claims again.`);
      return "";
    });
    const taken = await sendChanges(ctx.db, ctx.workspaceId);
    const [{ left }] = await ctx.db.query<{ left: number }>("select count(*)::int as left from credentialing.network_change where workspace_id = $1 and claims in ('waiting', 'refused')", [ctx.workspaceId]);
    return `${taken === 0 ? "Claims took nothing." : `Claims took ${taken}.`}${left > 0 ? ` ${left} still ${left === 1 ? "waits" : "wait"}.` : ""}`;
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
    must(wrong, "Claims has this right, or does not answer. Compare again.");
    must(!wrong.onItsWay, "Claims has not taken the last change yet. Send that one again first.");
    await change(async ({ tx, log }) => {
      const ws = ctx.workspaceId;
      await tx.query("select 1 from credentialing.feed where workspace_id = $1 for update", [ws]);
      const last = lastOf(await loadLastChanges(tx, ws)).get(key)?.entry;
      const [npi, placeId] = key.split(" ");
      const today = dayIn(ctx.now);
      const [subjects, files] = await Promise.all([loadSubjects(tx, ws), loadFiles(tx, ws)]);
      const nobody: Entry = {
        npi, name: wrong.name, providerId: null, person: true, taxonomy: [], place: { id: placeId, name: wrong.placeName, street: "", city: "", state: "", zip: "", phone: "" },
        ...outside(neverPaid(npi, { subjects, files }), today, "Claims had them, and the network does not."),
        listing: { accepting: null, languages: [], sex: null },
      };
      await writeChanges(tx, ws, ctx.now, [{ entry: last ?? nobody, claims: true, members: false }], null);
      await log("corrected_claims", `Corrected claims: ${wrong.name} at ${wrong.placeName}. It had ${wrong.claims ? `"${STATUS_NAMES[wrong.claims.status]}" since ${wrong.claims.since}` : "nothing"}.`, { npi, place: placeId, had: wrong.claims });
      return "";
    });
    await sendChanges(ctx.db, ctx.workspaceId);
    // A receipt says that claims took the message. Only what it has now says whether that helped.
    const now = await compareClaims(ctx);
    const still = now?.find((one) => one.key === key);
    if (!now || still?.onItsWay) return "It is on its way. Claims has not taken it yet.";
    return still ? `Claims took it and still has it wrong. ${sayDifference(still)} Somebody has to call the people who run it.` : "Claims has it right now.";
  });

/** The address and the phone number of a place, for every provider who works there. */
export const savePlace = (ctx: Context, placeId: string, input: { street: string; zip: string; phone: string }): Promise<Result> =>
  onDesk(ctx, "change the address of a place", COORDINATOR, async (change) => {
    const street = input.street.trim().replace(/\s+/g, " ");
    const [zip, phone] = [input.zip.trim(), input.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")];
    // Medicare's site cannot find a box on a map, and neither can a member.
    must(!/^p\.?\s*o\.?\s*box/i.test(street), "Write the street where members go, not a mailbox.");
    must(/^\d+\w?\s+\S.{2,}$/.test(street) && street.length <= 120, "Write the number and the street, such as 1200 East 15th Street.");
    must(/^\d{5}$/.test(zip), "A ZIP code has five digits.");
    must(/^[2-9]\d{2}[2-9]\d{6}$/.test(phone), "Write the phone number with its area code, ten digits.");
    const place = (await loadPlaces(ctx.db, ctx.workspaceId)).get(placeId);
    must(place, "This place is not here.");
    must(place.street !== street || place.zip !== zip || place.phone !== phone, "That is what it says already.");
    await change(async ({ tx, log }) => {
      await tx.query(
        `insert into credentialing.place_contact (workspace_id, location_id, street, zip, phone) values ($1, $2, $3, $4, $5)
         on conflict (workspace_id, location_id) do update set street = excluded.street, zip = excluded.zip, phone = excluded.phone`,
        [ctx.workspaceId, placeId, street, zip, phone],
      );
      await log("place", `Changed the address of ${place.name}: ${street}, ${place.city} ${zip}, ${phone}.`, { place: placeId, before: { street: place.street, zip: place.zip, phone: place.phone } });
      await bringUpToDate(tx, ctx.workspaceId, ctx.now);
      return "";
    });
    return `Saved. The directory has it now.`;
  });

const LANGUAGE = /^\p{L}[\p{L} ()-]{1,30}$/u;

/** What members ask about a provider. */
export const saveListing = (ctx: Context, providerId: string, input: { accepting: string; languages: string; sex: string; lastName: string }): Promise<Result> =>
  onDesk(ctx, "change what members see", COORDINATOR, async (change) => {
    const languages = [...new Set(input.languages.split(/[,;]/).map((l) => l.trim().toLowerCase()).filter(Boolean))];
    must(languages.length <= 8 && languages.every((l) => LANGUAGE.test(l)), "Write the languages with commas between them, eight at most.");
    must(["yes", "no", ""].includes(input.accepting) && ["Female", "Male", ""].includes(input.sex), "Choose one of the answers.");
    const subject = (await loadSubjects(ctx.db, ctx.workspaceId)).get(providerId);
    must(subject, "This provider is not here.");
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
      await log("listing", `Changed what members see about ${subject.name}.`, { provider: providerId, now: listing });
      await bringUpToDate(tx, ctx.workspaceId, ctx.now);
      return "";
    });
    return "Saved.";
  });

/** Only in the demo: takes the claims system away, so that everybody can see what happens then. */
export const switchClaims = (ctx: Context, on: boolean): Promise<Result> =>
  onDesk(ctx, "turn the claims system on or off", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      await setAnswers(tx, ctx.workspaceId, on);
      await log("claims_switched", on ? "Turned the sample claims system on again." : "Turned the sample claims system off, to see what happens.");
      return on ? "The claims system answers again." : "The claims system is off. Changes wait until it is back.";
    }),
  );
