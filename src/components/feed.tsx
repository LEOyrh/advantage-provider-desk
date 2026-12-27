// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { saveListing, savePlace } from "@/app/actions";
import type { Change } from "@/db/load";
import { lastNames } from "@/domain/directory";
import { STATUS_NAMES, type Entry, type Listing, type Place, type Status } from "@/domain/feed";
import type { Subject } from "@/domain/types";
import { ActionForm } from "./action-form";

/** A provider's status in the directory and the claims system, and the forms to correct it. */

const TONE: Record<Status, string> = { in_network: "text-ink", on_hold: "text-wait", do_not_pay: "text-flag", out: "text-soft" };
export const StatusName = ({ status }: { status: Status }) => <span className={`font-semibold ${TONE[status]}`}>{STATUS_NAMES[status]}</span>;

/** Whether the claims system has received a change. */
export function ClaimsState({ change: { claims, receipt, answer, tries } }: { change: Change }) {
  if (claims === "taken") return <>Received by the claims system. Receipt {receipt}.</>;
  if (claims === "refused") return <span className="font-semibold text-flag">Rejected by the claims system. {answer}</span>;
  if (claims === "waiting") return <span className="font-semibold text-wait">{tries === 0 ? "Sending to the claims system." : `The claims system has not responded. Tried ${tries === 1 ? "once" : `${tries} times`}.`}</span>;
  return <span className="text-soft">{claims === "replaced" ? "Replaced by a newer change before it was received." : "No change for the claims system."}</span>;
}

export const inDirectory = ({ listed, listing: { accepting } }: Entry) =>
  !listed ? "Not in the directory" : accepting === null ? "In the directory" : accepting ? "In the directory, accepting new patients" : "In the directory, not accepting new patients";

export function PlaceForm({ place }: { place: Place }) {
  return (
    <ActionForm action={savePlace} fields={{ placeId: place.id }} submit="Save the address" busy="Saving" quiet>
      <div className="flex flex-wrap gap-4">
        <label className="grow basis-60">
          Street
          <input name="street" defaultValue={place.street} required maxLength={120} placeholder="1200 East 15th Street" className="field mt-1 w-full" />
        </label>
        <label className="w-28">
          ZIP code
          <input name="zip" defaultValue={place.zip} required inputMode="numeric" pattern="\s*\d{5}\s*" title="Five digits" className="field mt-1 w-full" />
        </label>
        <label className="w-44">
          Phone
          <input name="phone" type="tel" defaultValue={place.phone} required maxLength={20} placeholder="918 555 0100" className="field mt-1 w-full" />
        </label>
      </div>
    </ActionForm>
  );
}

const CAPITAL = (word: string) => word[0].toUpperCase() + word.slice(1);

export function ListingForm({ subject, listing }: { subject: Subject; listing: Listing | undefined }) {
  const person = subject.kind === "practitioner";
  const names = person ? lastNames(subject.name) : [];
  const several = names.length > 1;
  return (
    <ActionForm action={saveListing} fields={{ providerId: subject.id, ...(!person && { sex: "" }), ...(!several && { lastName: "" }) }} submit="Save" busy="Saving" quiet>
      <div className="flex flex-wrap gap-4">
        <label>
          Accepting new patients
          <select name="accepting" defaultValue={listing?.accepting == null ? "" : listing.accepting ? "yes" : "no"} className="field mt-1 block">
            <option value="">Not recorded</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
        <label className="grow basis-60">
          Languages, separated by commas
          <input name="languages" defaultValue={(listing?.languages ?? []).map(CAPITAL).join(", ")} maxLength={200} placeholder="English, Spanish" className="field mt-1 w-full" />
        </label>
        {several && (
          <label>
            Last name
            <select name="lastName" defaultValue={names.find((one) => one === listing?.lastName) ?? ""} className="field mt-1 block">
              <option value="">Not recorded</option>
              {names.map((one) => (
                <option key={one}>{one}</option>
              ))}
            </select>
          </label>
        )}
        {person && (
          <label>
            Sex
            <select name="sex" defaultValue={listing?.sex ?? ""} className="field mt-1 block">
              <option value="">Not recorded</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
          </label>
        )}
      </div>
    </ActionForm>
  );
}
