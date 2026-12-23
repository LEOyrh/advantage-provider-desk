// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import type { Membership } from "@/db/load";
import { directoryOf, problemsIn, type DirectoryRecord } from "@/domain/directory";
import type { Finding, Line } from "@/domain/evaluate";
import { concernsClaims, differences, entriesOf, inWords, keyOf, newsFor, type ClaimsRecord, type Entry, type Listing, type Place, type World } from "@/domain/feed";
import type { Moment } from "@/domain/notices";
import type { Colleague, RosterLine } from "@/domain/roster";
import { taxonomyOf } from "@/domain/taxonomy";
import type { Organization, Practitioner, Subject } from "@/domain/types";

/** Who is where, and who hears of it, without a database. */

const TODAY = "2026-12-28";
const place = (id: string): Place => ({ id, name: `Clinic ${id}`, street: "12 Sample Street", city: "Tulsa", state: "OK", zip: "74101", phone: "9185550100" });
const at = (...ids: string[]) => ids.map((id) => ({ id, name: `Clinic ${id}`, city: "Tulsa", state: "OK", tribalProgram: false, employed: true }));
const doctor: Practitioner = { kind: "practitioner", id: "dana", name: "Dana Q Reyes", npi: "1990000900", profession: "MD", specialty: "Cardiology", formerNames: [], birthDate: "1980-01-01", locations: at("a", "b") };
const hospital: Organization = { kind: "organization", id: "hosp", name: "Sample Hospital", npi: "1990000918", facilityType: "Hospital", owners: [], staff: [], locations: at("h") };
const group: Organization = { ...hospital, id: "group", name: "Sample Group", npi: "1990000926", facilityType: "Medical group", locations: at("b", "g") };

const member = (providerId: string, since = "2024-01-01", endedOn: string | null = null): Membership => ({ providerId, status: endedOn ? "ended" : "active", since, nextReviewOn: null, endedOn });
const line = (organizationId: string, locationId: string, more: Partial<RosterLine> = {}): RosterLine => ({ id: `${organizationId} ${locationId}`, organizationId, npi: doctor.npi, name: doctor.name, profession: "MD", locationId, worksAs: "independent", listed: true, startedOn: "2025-05-05", endedOn: null, endedWhy: null, ...more });
type Settled = NonNullable<Finding["resolution"]>["outcome"];
const finding = (kind: Finding["kind"], outcome: Settled | null = null, resolvedOn = "2026-12-20") => ({ kind, title: "License suspended", resolution: outcome && { outcome, resolvedOn } }) as Finding;
const checked = (requirement: string, findings: Finding[], { target = null, since }: { target?: string | null; since?: string } = {}) =>
  ({ requirement: { id: requirement }, target, targetName: target, findings, check: { source: "oig_exclusions", checkedOn: "2026-12-15", answer: { found: true, matches: [{ name: "x", text: "x", since }] } } }) as unknown as Line;
const file = (subject: Subject, lines: Line[], decision: { outcome: string; decidedOn: string } | null = null) => ({ file: { record: { subject }, decision }, state: { lines } }) as unknown as Moment;

/** One doctor in the network. Everything else is said by the test. */
function world({ memberships = [member("dana")], roster = [], moments = [], not = null, ...more }: Partial<World> & { not?: string | null } = {}): World {
  const works = roster.filter((l) => l.endedOn === null);
  return {
    subjects: new Map<string, Subject>([doctor, hospital, group].map((s) => [s.id, s])),
    memberships, roster, moments,
    colleagues: new Map([...Map.groupBy(works, (l) => l.organizationId)].map(([id, lines]) => [id, [{ npi: doctor.npi, lines: lines.map((l) => ({ ...l, not: l.startedOn > TODAY ? "Starts later." : not })) } as Colleague]])),
    places: new Map(["a", "b", "h", "g"].map((id) => [id, place(id)])),
    listings: new Map(),
    ...more,
  };
}
const says = (w: World, id = doctor.id) => Object.fromEntries(entriesOf(w).filter((e) => e.providerId === id).map((e) => [e.place.id, [e.status, e.since, e.listed]]));

describe("a doctor in the network", () => {
  it("is at every place in their own application, since the plan let them in", () => {
    expect(says(world())).toEqual({ a: ["in_network", "2024-01-01", true], b: ["in_network", "2024-01-01", true] });
  });
  it("is at a place on a roster too, once all three have started: they, their work there, and the organization", () => {
    const roster = [line("hosp", "h")];
    expect(says(world({ roster, memberships: [member("dana"), member("hosp", "2024-02-02")] })).h).toEqual(["in_network", "2025-05-05", true]);
    expect(says(world({ roster, memberships: [member("dana"), member("hosp", "2026-06-06")] })).h).toEqual(["in_network", "2026-06-06", true]);
    expect(says(world({ roster, memberships: [member("dana", "2026-07-07"), member("hosp")] })).h).toEqual(["in_network", "2026-07-07", true]);
  });
  it("is not there while the organization is not in the network", () => {
    expect(says(world({ roster: [line("hosp", "h")] }))).not.toHaveProperty("h");
  });
  it("is not there before they start, or where their license does not reach", () => {
    const memberships = [member("dana"), member("hosp")];
    expect(says(world({ memberships, roster: [line("hosp", "h", { startedOn: "2027-01-04" })] }))).not.toHaveProperty("h");
    expect(says(world({ memberships, roster: [line("hosp", "h")], not: "Their license is from Texas." }))).not.toHaveProperty("h");
  });
  it("is paid there but cannot be found there when the organization says so", () => {
    expect(says(world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", "h", { listed: false })] })).h).toEqual(["in_network", "2025-05-05", false]);
  });
  it("is there once, even when two organizations have them at the same place", () => {
    const w = world({ memberships: [member("dana"), member("hosp"), member("group")], roster: [line("hosp", "g", { listed: false }), line("group", "g")] });
    expect(entriesOf(w).filter((e) => e.providerId === "dana" && e.place.id === "g")).toHaveLength(1);
    expect(says(w).g[2], "one of the two says that members can make an appointment").toBe(true);
  });
  it("leaves one place and stays at the other", () => {
    const left = line("group", "b", { endedOn: "2026-11-11", endedWhy: "left" });
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [left] }))).toEqual({ a: ["in_network", "2024-01-01", true], b: ["out", "2026-11-11", false] });
    // They came back.
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [left, line("group", "b")] })).b[0]).toBe("in_network");
    // A line that was only corrected is not somebody who left.
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [{ ...left, endedWhy: "changed" }] })).b[0]).toBe("in_network");
  });
  it("goes from a place when the organization there loses its own place in the network", () => {
    const w = world({ memberships: [member("dana"), member("group", "2024-01-01", "2026-12-01")], roster: [line("group", "b"), line("group", "g")] });
    expect(says(w)).toEqual({ a: ["in_network", "2024-01-01", true], b: ["out", "2026-12-01", false], g: ["out", "2026-12-01", false] });
    expect(entriesOf(w).find((e) => e.place.id === "b")!.why).toBe("Sample Group has no place in the network any more.");
  });
  it("is out everywhere from the day the committee ended it", () => {
    expect(says(world({ memberships: [member("dana", "2024-01-01", "2026-12-20")] }))).toEqual({ a: ["out", "2026-12-20", false], b: ["out", "2026-12-20", false] });
  });
});

describe("a finding", () => {
  const confirmed = (since?: string, resolvedOn?: string) => checked("exclusion", [finding("possible_match", "same_person", resolvedOn)], { since });
  it("stops the money from the first day on the list, at every place, however late somebody notices", () => {
    const moments = [file(doctor, [confirmed("2025-03-20")])];
    expect(says(world({ moments }))).toEqual({ a: ["do_not_pay", "2025-03-20", false], b: ["do_not_pay", "2025-03-20", false] });
    expect(says(world({ moments: [file(doctor, [confirmed()])] })).a, "without a date on the list, the day we asked").toEqual(["do_not_pay", "2026-12-15", false]);
  });
  it("goes on stopping it after the committee has ended their place", () => {
    const moments = [file(doctor, [confirmed("2025-03-20")], { outcome: "declined", decidedOn: "2026-12-22" })];
    expect(says(world({ moments, memberships: [member("dana", "2024-01-01", "2026-12-22")] })).a[0]).toBe("do_not_pay");
    const left = line("group", "a", { endedOn: "2026-12-01", endedWhy: "left" });
    expect(says(world({ moments, memberships: [member("dana"), member("group")], roster: [left] })).a, "nobody pays them again because they left").toEqual(["do_not_pay", "2025-03-20", false]);
  });
  it("lets go only when they are approved on a later day", () => {
    const old = file(doctor, [confirmed("2025-03-20", "2026-12-20")], { outcome: "declined", decidedOn: "2026-12-20" });
    const back = (decidedOn: string) => world({ moments: [old, file(doctor, [], { outcome: "approved", decidedOn })] });
    expect(says(back("2026-12-20")).a[0]).toBe("do_not_pay");
    expect(says(back("2026-12-21")).a[0]).toBe("in_network");
  });
  it.each(["preclusion", "opt_out", "facility_exclusion", "facility_preclusion"])("stops the money for %s as well", (list) => {
    expect(says(world({ moments: [file(doctor, [checked(list, [finding("possible_match", "same_person")])])] })).a[0]).toBe("do_not_pay");
  });
  it("holds the bills while nobody has compared the number, and leaves them in the directory", () => {
    const named = (outcome: Settled | null) => world({ moments: [file(doctor, [checked("exclusion", [finding("possible_match", outcome)])])] });
    expect(says(named(null)).a).toEqual(["on_hold", "2026-12-15", true]);
    expect(says(named("not_the_same_person")).a).toEqual(["in_network", "2024-01-01", true]);
  });
  it("takes them out of the directory at the one place where the license is not in effect", () => {
    const moments = [file(doctor, [checked("license", [finding("not_in_effect")], { target: "b" })])];
    expect(says(world({ moments }))).toEqual({ a: ["in_network", "2024-01-01", true], b: ["on_hold", "2026-12-15", false] });
    // A decision has dealt with it, or it is about something the bills do not hang on.
    expect(says(world({ moments: [{ ...moments[0], file: { ...moments[0].file, decision: { outcome: "approved", decidedOn: TODAY } } } as Moment] })).b[0]).toBe("in_network");
    expect(says(world({ moments: [file(doctor, [checked("dea", [finding("not_in_effect")]), checked("license", [finding("mismatch")])])] })).a[0]).toBe("in_network");
  });
  it("holds a hospital for an owner on the list, and leaves it alone for a name among its staff", () => {
    const at = (id: string, outcome: Settled | null) => world({ memberships: [member("hosp")], moments: [file(hospital, [checked(id, [finding("possible_match", outcome)], { target: "Victor" })])] });
    expect(says(at("owner_exclusion", "same_person"), "hosp").h).toEqual(["on_hold", "2026-12-15", false]);
    expect(says(at("owner_exclusion", null), "hosp").h[0]).toBe("in_network");
    expect(says(at("staff_exclusion", "same_person"), "hosp").h[0]).toBe("in_network");
  });
  it("on an organization reaches its people when nobody may pay it, and not when its bills are on hold", () => {
    const both = (outcome: Settled | null) => world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", "h")], moments: [file(hospital, [checked("facility_exclusion", [finding("possible_match", outcome)])])] });
    expect(says(both("same_person")).h[0]).toBe("out");
    expect(says(both(null)).h[0]).toBe("in_network");
  });
});

it("pays a medical group and leaves it out of the directory, where members look for its doctors", () => {
  expect(says(world({ memberships: [member("group")] }), "group")).toEqual({ b: ["in_network", "2024-01-01", false], g: ["in_network", "2024-01-01", false] });
  expect(says(world({ memberships: [member("hosp")] }), "hosp")).toEqual({ h: ["in_network", "2024-01-01", true] });
});

describe("what is new", () => {
  const now = entriesOf(world());
  const told = (entries: Entry[]) => new Map(entries.map((e) => [keyOf(e), e]));
  it("is everybody the first time, and nobody the second", () => {
    expect(newsFor(new Map(), now, TODAY)).toEqual(now);
    // The way the database gives it back, with its parts in another order.
    const back = JSON.parse(JSON.stringify(now)).map((e: Entry) => Object.fromEntries(Object.entries(e).reverse())) as Entry[];
    expect(newsFor(told(back), now, TODAY)).toEqual([]);
  });
  it("is nothing about someone who is out and was never in", () => {
    const out = now.map((e) => ({ ...e, status: "out" as const }));
    expect(newsFor(new Map(), out, TODAY)).toEqual([]);
    expect(newsFor(told(now), out, TODAY)).toHaveLength(2);
  });
  it("is an end for whoever is not there any more, once", () => {
    const [gone] = newsFor(told(now), now.slice(1), "2026-12-30");
    expect(gone).toMatchObject({ place: { id: "a" }, status: "out", since: "2026-12-30", listed: false });
    expect(newsFor(told([gone, now[1]]), now.slice(1), "2027-01-05")).toEqual([]);
  });
  it("leaves alone what claims had without us", () => {
    expect(newsFor(told([{ ...now[0], providerId: null }]), now.slice(1, 1), TODAY)).toEqual([]);
  });
  it("goes to claims only when it is about money", () => {
    const [entry] = now;
    expect(concernsClaims(undefined, entry)).toBe(true);
    for (const change of [{ status: "on_hold" as const }, { since: "2025-01-01" }, { name: "Dana Reyes-Long" }, { place: { ...entry.place, street: "14 Sample Street" } }]) expect(concernsClaims(entry, { ...entry, ...change })).toBe(true);
    for (const change of [{ listed: false }, { why: "Another reason." }, { listing: { ...entry.listing, accepting: true } }, { place: { ...entry.place, phone: "9185550199" } }]) expect(concernsClaims(entry, { ...entry, ...change })).toBe(false);
  });
});

describe("comparing with claims", () => {
  const [entry] = entriesOf(world());
  const last = new Map([[keyOf(entry), entry]]);
  const record: ClaimsRecord = { npi: entry.npi, name: entry.name, placeId: "a", placeName: "Clinic a", status: "in_network", since: "2024-01-01", version: 3 };
  it("finds nothing when both say the same", () => expect(differences(last, [record])).toEqual([]));
  it("finds another status, another day, and a line that is missing", () => {
    expect(differences(last, [{ ...record, status: "out" }])).toMatchObject([{ claims: { status: "out" }, ours: { status: "in_network" } }]);
    expect(differences(last, [{ ...record, since: "2024-01-02" }])).toHaveLength(1);
    expect(differences(last, [])).toMatchObject([{ claims: null, ours: { status: "in_network" } }]);
  });
  it("finds somebody whom only claims has, unless they are out there too", () => {
    const stranger = { ...record, npi: "1990000934", name: "Someone Else" };
    expect(differences(last, [record, stranger])).toMatchObject([{ name: "Someone Else", ours: null }]);
    expect(differences(last, [record, { ...stranger, status: "out" }])).toEqual([]);
  });
  it("does not miss a line for someone who is out", () => expect(differences(new Map([[keyOf(entry), { ...entry, status: "out" }]]), [])).toEqual([]));
  it("says in words what claims does with a bill", () => {
    expect((["in_network", "on_hold", "do_not_pay", "out"] as const).map((status) => inWords({ status, since: "2025-03-20" }))).toEqual([
      "Pays for care from Mar 20, 2025 on", "Holds bills for care from Mar 20, 2025 on", "Pays nothing for care from Mar 20, 2025 on", "Out of network from Mar 20, 2025 on",
    ]);
  });
});

describe("the file for Medicare", () => {
  const listing: Listing = { accepting: true, languages: ["english", "Spanish"], sex: "Female" };
  const all = entriesOf(world({ memberships: [member("dana"), member("hosp"), member("group")], listings: new Map([["dana", listing], ["hosp", { ...listing, sex: null }]]) }));
  const files = directoryOf(all.map((entry, i) => ({ entry, on: `2026-12-1${i}` })));
  it("has one record for each provider members can find, in the layout plans publish", () => {
    expect(files).toEqual([
      {
        npi: "1990000900", type: "Individual", name: { first: "Dana", middle: "Q", last: "Reyes" }, sex: "Female", languages: ["english", "spanish"], lastUpdatedOn: "2026-12-11",
        plans: [{
          maPlanId: "H9999-001-000", accepting: "accepting", specialty: ["207RC0000X"], networks: ["Advantage Provider Desk sample network"], year: ["2027"],
          addresses: [{ address: "12 Sample Street", city: "Tulsa", state: "OK", zip: "74101", phone: "9185550100" }, { address: "12 Sample Street", city: "Tulsa", state: "OK", zip: "74101", phone: "9185550100" }],
        }],
      },
      expect.objectContaining({ npi: "1990000918", type: "Facility", facilityName: "Sample Hospital", facilityType: ["282N00000X"] }),
    ]);
    expect(files[1]).not.toHaveProperty("sex");
    expect(problemsIn(files, TODAY)).toEqual([]);
  });
  it("never says why somebody is on hold", () => {
    const held = entriesOf(world({ moments: [file(doctor, [checked("exclusion", [finding("possible_match")])])] }));
    expect(held[0]).toMatchObject({ listed: true, status: "on_hold" });
    expect(JSON.stringify(directoryOf(held.map((entry) => ({ entry, on: TODAY }))))).not.toMatch(/hold|list|exclu|1980/i);
  });
  it("leaves out what nobody has said, instead of guessing", () => {
    const [bare] = directoryOf(entriesOf(world()).map((entry) => ({ entry, on: TODAY })));
    expect(Object.keys(bare)).toEqual(["npi", "type", "name", "lastUpdatedOn", "plans"]);
    expect(problemsIn([bare], TODAY).map((p) => p.code)).toEqual(["P1010", "P1011", "P1012"]);
  });

  const [good] = files;
  const plan = (change: object): DirectoryRecord => ({ ...good, plans: [{ ...good.plans[0], ...change }] });
  const there = (change: object) => plan({ addresses: [{ ...good.plans[0].addresses[0], ...change }] });
  it.each<[string, "hidden" | "remark", DirectoryRecord]>([
    ["P1001", "hidden", { ...good, npi: "" }],
    ["P1016", "hidden", { ...good, plans: [] }],
    ["A2001", "hidden", plan({ addresses: [] })],
    ["P1006", "remark", { ...good, name: { first: "", last: "Reyes" } }],
    ["P1007", "remark", { ...good, name: { first: "Dana", last: "" } }],
    ["P1008", "remark", { ...files[1], facilityName: "" }],
    ["P1009", "remark", plan({ specialty: undefined })],
    ["P1010", "remark", { ...good, sex: undefined }],
    ["P1011", "remark", { ...good, languages: [] }],
    ["P1012", "remark", plan({ accepting: undefined })],
    ["P1013", "remark", { ...good, lastUpdatedOn: "12/11/2026" }],
    ["P1014", "remark", { ...good, lastUpdatedOn: "2026-12-29" }],
    ["A2002", "remark", there({ city: "" })],
    ["A2003", "remark", there({ state: "" })],
    ["A2004", "remark", there({ state: "Oklahoma" })],
    ["A2005", "remark", there({ zip: "" })],
    ["A2006", "remark", there({ zip: "7410" })],
    ["A2007", "remark", there({ address: "" })],
    ["A2009", "remark", there({ phone: "" })],
    ["A2010", "remark", there({ phone: "918-555-0100" })],
  ])("finds %s before Medicare does", (code, weight, record) => {
    expect(problemsIn([record], TODAY)).toMatchObject([{ code, weight }]);
  });
  it("knows the national code of a specialty, and says nothing about one it does not know", () => {
    expect(taxonomyOf({ ...doctor, specialty: "Sleep medicine" })).toEqual([]);
    expect(taxonomyOf({ ...doctor, profession: "NP", specialty: "Geriatrics" })).toEqual(["363LG0600X"]);
    // The same word means another kind of provider with another title.
    expect(taxonomyOf({ ...doctor, profession: "NP", specialty: "Family medicine" })).toEqual(["363LF0000X"]);
    expect(taxonomyOf({ ...doctor, specialty: "Family Medicine " })).toEqual(["207Q00000X"]);
    expect(taxonomyOf(group)).toEqual([]);
  });
});
