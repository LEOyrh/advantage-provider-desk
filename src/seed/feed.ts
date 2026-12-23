// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Row } from "@/db/client";
import type { Membership } from "@/db/load";
import * as rows from "@/db/rows";
import type { Table } from "@/db/rows";
import { concernsMembers, entriesOf, type Listing, type Place } from "@/domain/feed";
import type { Moment } from "@/domain/notices";
import { colleagues, type RosterLine } from "@/domain/roster";
import type { Subject } from "@/domain/types";
import { knownBy } from "@/server/colleagues";
import { DEMO_DATE } from "./world";

/** What the directory and the claims system had been told before the demo opens. Streets and phone numbers are made up. */

const at = (street: string, zip: string, phone: string) => ({ street, zip, phone });
/** Three Rivers is missing on purpose: claims does not pay at a place without a street, and somebody has to put it right. */
const CONTACTS: Record<string, Pick<Place, "street" | "zip" | "phone">> = {
  riverside: at("1410 Sample River Drive", "74104", "9185550111"),
  okmulgee: at("220 Sample Square", "74447", "9185550122"),
  eastside: at("3900 Sample Elm Place, Suite 200", "74012", "9185550133"),
  heartland: at("6100 Sample Yale Avenue", "74136", "9185550144"),
  tribal: at("1100 Sample Clinic Road", "74066", "9185550155"),
  bristow: at("75 Sample Main Street", "74010", "9185550166"),
  claremore: at("640 Sample Will Boulevard", "74017", "9185550177"),
  wagoner: at("12 Sample Lake Road", "74467", "9185550188"),
  persimmon: at("8000 Sample Creek Parkway", "74014", "9185550199"),
  coweta: at("310 Sample Orchard Street", "74429", "9185550102"),
  henryetta: at("505 Sample Cedar Street", "74437", "9185550103"),
};

const listing = (accepting: boolean | null, sex: Listing["sex"], ...languages: string[]): Listing => ({ accepting, sex, languages: languages.length > 0 ? languages : ["english"] });
/** Nobody has asked Colleen Rusk yet whether they take new patients. */
const LISTINGS: Record<string, Listing> = {
  fenwick: listing(true, "Female"),
  marsh: listing(true, "Male"),
  kessler: listing(true, "Female", "english", "german"),
  tillery: listing(true, "Male"),
  calloway: listing(false, "Male"),
  arden: listing(true, "Male", "english", "spanish"),
  hartwell: listing(true, "Female"),
  lindqvist: listing(true, "Female", "english", "swedish"),
  amadi: listing(true, "Male", "english", "french"),
  rusk: listing(null, "Female"),
  cedarfork: listing(true, null),
  redbud: listing(true, null),
  persimmon: listing(true, null, "english", "spanish"),
};

/** Left the network years ago, before this system. Nobody told claims, and claims still pays. */
const FORGOTTEN = { npi: "1990000607", name: "Warren Tibbs", place_id: "heartland", place_name: "Heartland Cardiology", status: "in_network", since: "2016-05-02", version: 0 };

interface Sample {
  subjects: Subject[];
  memberships: Membership[];
  moments: Moment[];
  roster: RosterLine[];
  /** The day everything before the demo is dated to. */
  on: string;
}

export function feedRows(ws: string, { subjects, memberships, moments, roster, on }: Sample): [Table, Row[]][] {
  const locations = new Map(subjects.flatMap((s) => s.locations.map((l) => [l.id, l])));
  const places = new Map([...locations.values()].map(({ id, name, city, state }): [string, Place] => [id, { id, name, city, state, ...(CONTACTS[id] ?? at("", "", "")) }]));
  const around = { known: knownBy(subjects, memberships, moments.map((m) => m.file), DEMO_DATE), invited: new Map(), held: new Map(), answers: new Map(), places: locations, today: DEMO_DATE };
  const works = new Map([...Map.groupBy(roster, (l) => l.organizationId)].map(([id, lines]) => [id, colleagues(lines, around)]));
  const entries = entriesOf({ today: DEMO_DATE, subjects: new Map(subjects.map((s) => [s.id, s])), memberships, moments, colleagues: works, roster, places, listings: new Map(Object.entries(LISTINGS)) });

  let receipts = 0;
  const toldOn = (since: string) => (since > on ? since : on);
  const changes = entries.sort((a, b) => toldOn(a.since).localeCompare(toldOn(b.since))).map((entry) => {
    const refused = entry.place.street === "";
    const receipt = refused ? null : `CL-${String(++receipts).padStart(6, "0")}`;
    return { entry, row: { ...rows.changeRow(ws, { entry, claims: refused ? "refused" : "taken", forMembers: concernsMembers(undefined, entry), caseId: null, madeOn: toldOn(entry.since) }), receipt, answer: refused ? `The address of ${entry.place.name} has no street.` : null, tries: 1 } as Row };
  });
  const taken = changes.filter(({ row }) => row.receipt !== null);
  return [
    ["place_contact", Object.entries(CONTACTS).map(([id, contact]) => ({ workspace_id: ws, location_id: id, ...contact }))],
    ["listing", Object.entries(LISTINGS).map(([id, one]) => ({ workspace_id: ws, provider_id: id, ...one }))],
    ["network_change", changes.map(({ row }) => row)],
    ["claims_message", taken.map(({ row }) => ({ workspace_id: ws, id: row.id, receipt: row.receipt }))],
    [
      "claims_record",
      [
        ...taken.map(({ entry }) => ({ npi: entry.npi, name: entry.name, place_id: entry.place.id, place_name: entry.place.name, status: entry.status, since: entry.since, version: 0 })),
        FORGOTTEN,
      ].map((record) => ({ workspace_id: ws, ...record })),
    ],
  ];
}

/** So that the first receipt of a visitor does not look like one from before. */
export const receiptsOf = (feed: [Table, Row[]][]) => feed.find(([table]) => table === "claims_message")![1].length;
