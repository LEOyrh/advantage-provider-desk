// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { differences, sayDifference, type ClaimsRecord } from "@/domain/claims-comparison";
import { asksLastName, directoryOf, lastNames, problemsIn, type DirectoryRecord } from "@/domain/directory";
import { concernsClaims, concernsMembers, entriesOf, inWords, keyOf, neverPaid, changesFor, type Entry, type Listing } from "@/domain/feed";
import type { RosterLine } from "@/domain/roster";
import type { Confirmed } from "@/domain/stops";
import { taxonomyOf } from "@/domain/taxonomy";
import type { CaseFile, Outcome, SourceAnswer, SourceCheck, Subject } from "@/domain/types";
import { at, board, doctor, file, free, group, hospital, license, line, member, named, nobody, said, SAME, says, TODAY, world, type Work } from "./support/world";

/** Who is where, and who hears of it, without a database. */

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
    expect(says(world({ memberships, roster: [line("hosp", "h")], licensedIn: { TX: "" } }))).not.toHaveProperty("h");
    expect(says(world({ memberships, roster: [line("hosp", "h")], licensedIn: { TX: "", OK: "2026-08-08" } })).h, "and from the day the plan had checked one that does").toEqual(["in_network", "2026-08-08", true]);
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
    // They came back, and nobody pays for the time in between.
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [left, line("group", "b", { startedOn: "2026-12-05" })] })).b).toEqual(["in_network", "2026-12-05", true]);
    // Another organization had them there all along.
    expect(says(world({ memberships: [member("dana"), member("group"), member("hosp")], roster: [left, line("hosp", "b")] })).b).toEqual(["in_network", "2024-01-01", true]);
    // A line that was only corrected is not somebody who left.
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [{ ...left, endedWhy: "changed" }] })).b[0]).toBe("in_network");
  });
  it("goes from a place when the organization there loses its own place in the network", () => {
    const w = world({ memberships: [member("dana"), member("group", "2024-01-01", "2026-12-01")], roster: [line("group", "b"), line("group", "g")] });
    expect(says(w)).toEqual({ a: ["in_network", "2024-01-01", true], b: ["out", "2026-12-01", false], g: ["out", "2026-12-01", false] });
    expect(entriesOf(w).find((e) => e.place.id === "b")!.why).toBe("Sample Group is no longer in the network.");
  });
  it("stays at a place of their own when a list that came before their review says they left", () => {
    const left = line("group", "b", { endedOn: "2026-11-11", endedWhy: "left" });
    const again = (since: string) => says(world({ memberships: [member("dana", since), member("group")], roster: [left] })).b;
    expect(again("2026-12-01")).toEqual(["in_network", "2026-12-01", true]);
    expect(again("2026-11-11"), "on the same day the list counts").toEqual(["out", "2026-11-11", false]);
    const lost = (since: string) => says(world({ memberships: [member("dana", since), member("group", "2024-01-01", "2026-11-11")], roster: [line("group", "b")] })).b[0];
    expect([lost("2026-12-01"), lost("2026-11-10")]).toEqual(["in_network", "out"]);
  });
  it("is back at a place of their own when a later full review has it, from that day", () => {
    const left = line("group", "b", { endedOn: "2026-11-11", endedWhy: "left" });
    const after = (reason: CaseFile["record"]["reason"], decidedOn: string, more: RosterLine[] = []) =>
      says(world({ memberships: [member("dana"), member("group")], roster: [left, ...more], files: [file(doctor, [], { reason, decision: { outcome: "approved", decidedOn } })] })).b;
    expect(after("recredentialing", "2026-12-05")).toEqual(["in_network", "2026-12-05", true]);
    expect(after("recredentialing", "2026-11-11"), "on the same day the list counts").toEqual(["out", "2026-11-11", false]);
    expect(after("monitoring", "2026-12-05"), "nobody looked at the places then").toEqual(["out", "2026-11-11", false]);
    expect(after("recredentialing", "2026-12-05", [line("group", "b", { startedOn: "2026-12-10" })])[1], "the review came before the new list").toBe("2026-12-05");
    // Nobody had heard of it at that review, so it says nothing about the place.
    const excluded = file(group, [said("facility_exclusion", named("2026-03-01"), { on: "2026-12-01" })], { settled: { "facility_exclusion/possible_match": "same_person" }, settledOn: "2026-12-01" });
    const reviewed = (decidedOn: string) =>
      says(world({ memberships: [member("dana"), member("group")], roster: [line("group", "b")], files: [excluded, file(doctor, [], { reason: "recredentialing", decision: { outcome: "approved", decidedOn } })] })).b;
    expect(reviewed("2026-06-06"), "before anybody knew that the group is excluded").toEqual(["out", "2026-03-01", false]);
    expect(reviewed("2026-12-05")).toEqual(["in_network", "2026-12-05", true]);
  });
  it("stays at a place of their own when somebody will list them there next month, or is only applying", () => {
    const own = ["in_network", "2024-01-01", true];
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [line("group", "b", { startedOn: "2027-01-04" })] })).b).toEqual(own);
    expect(says(world({ roster: [line("group", "b")] })).b).toEqual(own);
    // The hospital there is gone, and its line for next month does not take anybody along.
    expect(says(world({ memberships: [member("dana"), member("group", "2024-01-01", "2026-12-20")], roster: [line("group", "b", { startedOn: "2027-01-04" })] })).b).toEqual(own);
  });
  it("goes by what the list of today says about the directory, and not by one for next month", () => {
    const soon = { startedOn: "2027-01-04" };
    const listed = (place: string, today: RosterLine[], next: Partial<RosterLine>) =>
      says(world({ memberships: [member("dana"), member("group"), member("hosp")], roster: [...today, line("group", place, { ...soon, ...next })] }))[place];
    expect(listed("g", [line("hosp", "g", { listed: false })], { listed: true }), "nobody finds them there yet").toEqual(["in_network", "2025-05-05", false]);
    expect(listed("b", [], { listed: false }), "members still find them at their own place").toEqual(["in_network", "2024-01-01", true]);
  });
  it("is out of a place of their own when only a line that was a mistake had them there that day", () => {
    const left = line("hosp", "b", { endedOn: "2026-12-05", endedWhy: "left" });
    const other = (endedWhy: "changed" | "left") => says(world({ memberships: [member("dana"), member("group"), member("hosp")], roster: [left, line("group", "b", { endedOn: "2026-12-10", endedWhy })] })).b;
    expect(other("changed")).toEqual(["out", "2026-12-05", false]);
    expect(other("left"), "the group really had them until then").toEqual(["out", "2026-12-10", false]);
  });
  it("stays at a place of their own when a line about them was only corrected", () => {
    expect(says(world({ memberships: [member("dana"), member("group")], roster: [line("group", "b", { endedOn: "2026-12-10", endedWhy: "changed" })] })).b).toEqual(["in_network", "2024-01-01", true]);
  });
  it("counts at a place from the first organization that had them there", () => {
    const memberships = [member("dana", "2020-01-01"), member("hosp", "2021-01-01"), member("group", "2026-07-01")];
    expect(says(world({ memberships, roster: [line("hosp", "g", { startedOn: "2020-06-01" }), line("group", "g", { startedOn: "2020-06-01" })] })).g[1]).toBe("2021-01-01");
  });
  it("is out at a place that only a list had them at, from the day they left it", () => {
    const memberships = [member("dana"), member("hosp")];
    expect(says(world({ memberships, roster: [line("hosp", "h", { endedOn: "2026-12-10", endedWhy: "left" })] })).h).toEqual(["out", "2026-12-10", false]);
    expect(says(world({ memberships, roster: [line("hosp", "h", { endedOn: "2026-12-10", endedWhy: "changed" })] })).h, "corrected to another place").toEqual(["out", "2026-12-10", false]);
  });
  it("stays out from the day they left, also when their own place in the network ends later", () => {
    const left = line("hosp", "h", { endedOn: "2026-11-11", endedWhy: "left" });
    const ended = says(world({ memberships: [member("dana", "2024-01-01", "2026-12-20"), member("hosp")], roster: [left] }));
    expect([ended.a, ended.h]).toEqual([["out", "2026-12-20", false], ["out", "2026-11-11", false]]);
    const both = says(world({ memberships: [member("dana", "2024-01-01", "2026-11-01"), member("hosp")], roster: [left] }));
    expect(both.h, "the committee was first").toEqual(["out", "2026-11-01", false]);
  });
  it("is back from the day we hear it, whatever first day somebody gives for the time an excluded group had them", () => {
    const listed = file(group, [said("facility_exclusion", named("2026-03-01"), { on: "2026-12-01" })], { settled: { "facility_exclusion/possible_match": "same_person" }, settledOn: "2026-12-01" });
    const from = (startedOn: string) => says(world({ memberships: [member("dana"), member("group"), member("hosp")], files: [listed], roster: [line("group", "g"), line("hosp", "g", { startedOn, addedOn: "2026-12-10" })] })).g.slice(0, 2);
    for (const day of ["2024-02-02", "2026-03-01", "2026-03-02", "2026-11-30"]) expect(from(day), day).toEqual(["in_network", "2026-12-10"]);
    expect(from("2026-12-05"), "a first day after we heard of the exclusion").toEqual(["in_network", "2026-12-05"]);
  });
  it("gets no days from what an organization says about the past after it lost its own place", () => {
    const roster = [line("hosp", "g", { startedOn: "2026-06-06", addedOn: "2026-06-06" }), line("group", "g", { startedOn: "2024-06-03", addedOn: "2026-12-15" })];
    const since = (endedOn: string | null) => says(world({ memberships: [member("dana"), member("hosp"), member("group", "2024-01-01", endedOn)], roster })).g;
    expect(since("2026-12-01")).toEqual(["in_network", "2026-06-06", true]);
    expect(since(null), "while it has one").toEqual(["in_network", "2024-06-03", true]);
    // It got its place back since. What it said without one still opens nothing, and nobody is there before they start.
    const back = (startedOn: string) =>
      says(world({ memberships: [member("dana"), member("group", "2026-12-18")], roster: [line("group", "g", { startedOn, addedOn: "2026-12-15" })], files: [file(group, [], { decision: { outcome: "declined", decidedOn: "2026-12-01" } })] })).g[1];
    expect([back("2024-06-03"), back("2026-12-20")]).toEqual(["2026-12-18", "2026-12-20"]);
  });
  it("keeps the early days at an organization from the old records that lost its place and came back", () => {
    const decided = (reason: CaseFile["record"]["reason"], outcome: "approved" | "declined", decidedOn: string) => file(group, [], { reason, decision: { outcome, decidedOn } });
    const since = (first: CaseFile["record"]["reason"]) =>
      says(world({
        memberships: [member("dana", "2020-01-01"), member("hosp", "2020-01-01"), member("group", "2026-12-10")],
        roster: [line("group", "g", { startedOn: "2022-02-02" }), line("hosp", "g", { startedOn: "2026-11-01", addedOn: "2026-11-01" })],
        files: [decided(first, "approved", "2026-08-08"), decided("monitoring", "declined", "2026-11-20"), decided("initial", "approved", "2026-12-10")],
      })).g[1];
    expect(since("recredentialing")).toBe("2022-02-02");
    expect(since("initial"), "nobody had let it in before that").toBe("2026-08-08");
  });
  it("is out everywhere from the day the committee ended it", () => {
    expect(says(world({ memberships: [member("dana", "2024-01-01", "2026-12-20")] }))).toEqual({ a: ["out", "2026-12-20", false], b: ["out", "2026-12-20", false] });
  });
});

describe("a name on a list", () => {
  const confirmed = (since?: string, more: Work = {}) => file(doctor, [said("exclusion", named(since))], { settled: SAME, ...more });
  it("stops the money from the first day on the list, at every place, however late somebody notices", () => {
    expect(says(world({ files: [confirmed("2025-03-20")] }))).toEqual({ a: ["do_not_pay", "2025-03-20", false], b: ["do_not_pay", "2025-03-20", false] });
    expect(says(world({ files: [confirmed()] })).a, "without a date on the list, the day we first saw it").toEqual(["do_not_pay", "2026-12-15", false]);
  });
  it("goes on stopping it after the committee has ended their place, or after they left it", () => {
    const files = [confirmed("2025-03-20", { decision: { outcome: "declined", decidedOn: "2026-12-22" } })];
    expect(says(world({ files, memberships: [member("dana", "2024-01-01", "2026-12-22")] })).a[0]).toBe("do_not_pay");
    const memberships = [member("dana"), member("group"), member("hosp")];
    const left = { endedOn: "2026-12-21", endedWhy: "left" } as const;
    expect(says(world({ files, memberships, roster: [line("group", "a", left), line("hosp", "h", left)] })), "nobody pays them again because they left").toMatchObject({ a: ["do_not_pay", "2025-03-20", false], h: ["do_not_pay", "2025-03-20", false] });
  });
  it("lets go only when they are approved on a later day", () => {
    const old = confirmed("2025-03-20", { decision: { outcome: "declined", decidedOn: "2026-12-20" } });
    const approved = (decidedOn: string) => file(doctor, [said("exclusion", nobody)], { decision: { outcome: "approved", decidedOn } });
    const back = (...days: string[]) => says(world({ files: [old, ...days.map(approved)] })).a;
    expect([back("2026-12-20")[0], back("2026-12-21")[0]]).toEqual(["do_not_pay", "in_network"]);
    expect(back("2026-12-22"), "nobody pays for the years on the list").toEqual(["in_network", "2026-12-22", true]);
    expect(back("2026-12-22", "2026-12-27")[1], "the first approval is what ended it").toBe("2026-12-22");
  });
  it("is known for someone outside of the network as well, so that claims does not pay them as a visit", () => {
    const files = [confirmed("2025-03-20")];
    const { subjects } = world();
    expect(neverPaid(doctor.npi, { subjects, files })).toMatchObject({ since: "2025-03-20", source: "oig_exclusions" });
    expect(neverPaid("1990000934", { subjects, files })).toBeNull();
    expect(neverPaid(doctor.npi, { subjects, files: [...files, file(doctor, [], { decision: { outcome: "approved", decidedOn: "2026-12-22" } })] })).toBeNull();
    // A nurse has no file. The list says itself when it is over, and the roster shows that.
    const nurse = "1990000942";
    const about = (excluded: boolean) => {
      const at = (now: boolean): Subject => ({ ...hospital, staff: [{ id: nurse, name: "Sam Roe", own: false, excluded: now, confirmedOn: "2026-12-20", clearedOn: now ? null : "2026-12-22", leftOn: null }] });
      const one = file(at(true), [said("staff_exclusion", named("2019-01-01"), { target: nurse })], { settled: { [`staff_exclusion:${nurse}/possible_match`]: "same_person" } });
      return neverPaid(nurse, { files: [one], subjects: new Map([["hosp", at(excluded)]]) });
    };
    expect(about(true)).toMatchObject({ since: "2019-01-01" });
    expect(about(false)).toBeNull();
  });
  it.each<[string, Subject]>([["preclusion", doctor], ["opt_out", doctor], ["facility_exclusion", hospital], ["facility_preclusion", hospital]])("stops the money for %s as well", (list, subject) => {
    const files = [file(subject, [said(list, named("2025-03-20"))], { settled: { [`${list}/possible_match`]: "same_person" } })];
    expect(Object.values(says(world({ files, memberships: [member(subject.id)] }), subject.id))[0]).toEqual(["do_not_pay", "2025-03-20", false]);
  });
  it("counts from the first of two lists", () => {
    const files = [file(doctor, [said("preclusion", named("2024-05-05"), { source: "cms_preclusion" }), said("exclusion", named("2014-09-18"))], { settled: { "preclusion/possible_match": "same_person", ...SAME } })];
    expect(says(world({ files })).a).toEqual(["do_not_pay", "2014-09-18", false]);
  });
  it("holds from the first day of two lists, when nobody has compared either name", () => {
    const on = (exclusion: string, preclusion: string) => says(world({ files: [file(doctor, [said("exclusion", named("2014-09-18"), { on: exclusion }), said("preclusion", named("2014-09-18"), { source: "cms_preclusion", on: preclusion })])] })).a;
    expect([on("2026-12-15", "2026-12-08"), on("2026-12-08", "2026-12-15")]).toEqual([["on_hold", "2026-12-08", false], ["on_hold", "2026-12-08", false]]);
  });
  it("counts from the day of the one who was compared, when two on the list have the name", () => {
    const files = [file(doctor, [said("exclusion", named("2009-01-01", "2025-03-20"))], { settled: { "exclusion/possible_match": "not_the_same_person", "exclusion/2/possible_match": "same_person" } })];
    expect(says(world({ files })).a).toEqual(["do_not_pay", "2025-03-20", false]);
    // Rows from before version 0.15 do not say which name it was. Its place in the answer does.
    const old = files.map((one) => ({ ...one, resolutions: one.resolutions.map((r) => ({ ...r, sameAs: null })) }));
    expect(says(world({ files: old })).a).toEqual(["do_not_pay", "2025-03-20", false]);
  });
  it("counts when it was confirmed on the file of a place where they work, and only for them", () => {
    const works = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: true, confirmedOn: null, clearedOn: null, leftOn: null }] };
    const settled = { [`staff_exclusion:${doctor.npi}/possible_match`]: "same_person" } as const;
    const files = [file(works, [said("staff_exclusion", named("2025-03-20"), { target: doctor.npi })], { settled })];
    const memberships = [member("dana"), member("hosp")];
    expect(says(world({ files, memberships })).a).toEqual(["do_not_pay", "2025-03-20", false]);
    expect(says(world({ files, memberships }), "hosp").h[0], "the hospital has to let them go, and is paid").toBe("in_network");
    const other = { ...doctor, npi: "1990000934" };
    expect(says(world({ files, memberships, subjects: new Map<string, Subject>([other, hospital].map((s) => [s.id, s])) })).a[0]).toBe("in_network");
    const later = file(doctor, [said("exclusion", nobody, { on: "2026-12-21" })], { decision: { outcome: "approved", decidedOn: "2026-12-22" } });
    expect(says(world({ files: [...files, later], memberships })).a).toEqual(["in_network", "2026-12-22", true]);
  });
  it("holds the bills while nobody has compared the number, and lets members find them for one more day", () => {
    const one = (today: string, work: Work = {}) => says(world({ today, files: [file(doctor, [said("exclusion", named())], work)] })).a;
    expect(one("2026-12-15")).toEqual(["on_hold", "2026-12-15", true]);
    expect(one("2026-12-16")).toEqual(["on_hold", "2026-12-15", true]);
    expect(one("2026-12-17")).toEqual(["on_hold", "2026-12-15", false]);
    expect(one(TODAY, { settled: { "exclusion/possible_match": "not_the_same_person" } })).toEqual(["in_network", "2024-01-01", true]);
  });
  it("takes them out of the directory at once when the birth date or the NPI number is the same too", () => {
    const listed = (more: { birthDate?: string; npi?: string }) => {
      const [entry] = named().matches!;
      return says(world({ today: "2026-12-15", files: [file(doctor, [said("exclusion", { found: true, matches: [{ ...entry, ...more }] })])] })).a[2];
    };
    expect(listed({ birthDate: doctor.birthDate })).toBe(false);
    expect(listed({ npi: doctor.npi })).toBe(false);
    expect(listed({ birthDate: "1950-01-01", npi: "1990000999" }), "somebody else on every count that the list has").toBe(true);
  });
  it("holds them from the first answer with the name, however often somebody asks again", () => {
    const on = (day: string, answer: SourceAnswer | null) => said("exclusion", answer, { on: day });
    const since = (...checks: SourceCheck[]) => says(world({ files: [file(doctor, checks)] })).a[1];
    expect(since(on("2026-12-15", named()), on("2026-12-18", null), on("2026-12-27", named()))).toBe("2026-12-15");
    expect(since(on("2026-12-15", named()), on("2026-12-18", nobody), on("2026-12-27", named())), "a clean answer in between has compared nothing").toBe("2026-12-15");
  });
  it("does not hold them for the days when only somebody else's name was there", () => {
    const [mine, other] = named("2009-01-01", "2025-03-20").matches!;
    const after = (first: SourceAnswer, settled: Record<string, Outcome>, then: SourceAnswer) => {
      const one = file(doctor, [said("exclusion", first)], { settled });
      return says(world({ files: [{ ...one, checks: [...one.checks, said("exclusion", then, { on: "2026-12-27" })] }] })).a;
    };
    const [NOT, NOT2] = [{ "exclusion/possible_match": "not_the_same_person" }, { "exclusion/2/possible_match": "not_the_same_person" }] as Record<string, Outcome>[];
    expect(after({ found: true, matches: [other] }, NOT, { found: true, matches: [other, mine] })).toEqual(["on_hold", "2026-12-27", true]);
    expect(after({ found: true, matches: [other, mine] }, NOT, { found: true, matches: [mine] })[1], "this one was open since the first day").toBe("2026-12-15");
    expect(after({ found: true, matches: [other, mine] }, { ...NOT, ...NOT2 }, { found: true, matches: [mine, other] }), "the same two in another order").toEqual(["in_network", "2024-01-01", true]);
  });
  it("holds a hospital for an owner, and leaves it alone for a name among its staff", () => {
    const at = (id: string, target: string, outcome?: Outcome) => {
      const subject = { ...hospital, owners: [{ id: "victor", name: "Victor Hale", share: 40 }], staff: [{ id: "1990000942", name: "Sam Roe", own: false, excluded: false, confirmedOn: null, clearedOn: null, leftOn: null }] };
      const files = [file(subject, [said(id, named("2019-01-01"), { target })], outcome && { settled: { [`${id}:${target}/possible_match`]: outcome } })];
      return entriesOf(world({ memberships: [member("hosp")], files, subjects: new Map([["hosp", subject]]) }))[0];
    };
    expect(at("owner_exclusion", "victor", "same_person")).toMatchObject({ status: "on_hold", since: "2026-12-15", listed: false, why: "Victor Hale is an owner and is on the OIG exclusion list." });
    expect(at("owner_exclusion", "victor").status).toBe("in_network");
    // For a week there was only somebody else with that name on the list.
    const [other, him] = named("2009-01-01", "2025-03-20").matches!;
    const owned = { ...hospital, owners: [{ id: "victor", name: "Victor Hale", share: 40 }] };
    const checks = [{ found: true, matches: [other] }, { found: true, matches: [other, him] }].map((answer, i) => said("owner_exclusion", answer, { target: "victor", on: `2026-12-1${i}` }));
    const found = file(owned, checks, { settled: { "owner_exclusion:victor/possible_match": "not_the_same_person", "owner_exclusion:victor/2/possible_match": "same_person" } });
    expect(says(world({ memberships: [member("hosp")], files: [found], subjects: new Map([["hosp", owned]]) }), "hosp").h).toEqual(["on_hold", "2026-12-11", false]);
    const sold = file(hospital, [], { decision: { outcome: "approved", decidedOn: "2026-12-22" } });
    const before = file({ ...hospital, owners: [{ id: "victor", name: "Victor Hale", share: 40 }] }, [said("owner_exclusion", named("2019-01-01"), { target: "victor" })], { settled: { "owner_exclusion:victor/possible_match": "same_person" } });
    expect(says(world({ memberships: [member("hosp")], files: [before, sold] }), "hosp").h, "the owner is gone, and the time with them is not paid").toEqual(["in_network", "2026-12-22", true]);
    expect(at("staff_exclusion", "1990000942", "same_person").status).toBe("in_network");
  });
  it("on an organization reaches its people when nobody may pay it, and not when its bills are on hold", () => {
    const both = (work?: Work) => says(world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", "h")], files: [file(hospital, [said("facility_exclusion", named())], work)] })).h;
    expect(both({ settled: { "facility_exclusion/possible_match": "same_person" } })[0]).toBe("out");
    expect(both()).toEqual(["in_network", "2025-05-05", false]);
  });
});

describe("a license that is not in effect", () => {
  /** The same doctor with a second place of their own in Texas. */
  const both = { ...doctor, locations: [...at("a"), { ...at("tx")[0], state: "TX" }] };
  const inBoth = (...checks: SourceCheck[]) => says(world({ files: [file(both, checks)], subjects: new Map<string, Subject>([[both.id, both]]) }));
  it("takes them out of the directory at every place of their own that is in that state", () => {
    const suspended = board(license("Suspended"), { target: "b" });
    const stopped = ["on_hold", "2026-12-15", false];
    expect(says(world({ files: [file(doctor, [suspended])] }))).toEqual({ a: stopped, b: stopped });
    expect(entriesOf(world({ files: [file(doctor, [suspended])] }))[1].why).toBe("State license: suspended, according to the Oklahoma Medical Board.");
    expect(inBoth(board(license("Suspended")))).toEqual({ a: stopped, tx: ["in_network", "2024-01-01", true] });
  });
  it("counts where the license was asked about, and not by the state on the map", () => {
    // A tribal clinic in Oklahoma whose doctor has a license from Texas (25 USC 1621t).
    const tribal = { ...doctor, locations: at("a", "b") };
    const texan = board(license("Active"), { target: "b", source: "tx_medical_board" });
    expect(says(world({ files: [file(tribal, [board(license("Suspended")), texan])] }))).toEqual({ a: ["on_hold", "2026-12-15", false], b: ["in_network", "2024-01-01", true] });
  });
  it("is about more than words", () => {
    // About something the bills do not hang on, or with strings attached.
    for (const check of [said("dea", license("Suspended"), { source: "dea" }), board(license("On probation")), board(nobody)]) expect(says(world({ files: [file(doctor, [check])] })).a[0], check.requirementId).toBe("in_network");
  });
  it("counts at every other place that needs a license from the same board", () => {
    const at = (id: string) => says(world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", id)], files: [file(doctor, [board(license("Suspended"))])] }))[id];
    expect(at("h")).toEqual(["on_hold", "2026-12-15", false]);
    expect(at("tx")[0], "a license from Texas has a board of its own").toBe("in_network");
    expect(says(world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", "h", { startedOn: "2026-12-20" })], files: [file(doctor, [board(license("Suspended"))])] })).h, "they started there after it").toEqual(["on_hold", "2026-12-20", false]);
  });
  it("counts from the day we heard of it, and one that ran out from the day after", () => {
    const since = (...checks: SourceCheck[]) => says(world({ files: [file(doctor, checks)] })).a;
    expect(since(board(license("Suspended")), board(license("Suspended"), { on: "2026-12-27" }))).toEqual(["on_hold", "2026-12-15", false]);
    expect(since(board(license("Active", "2026-11-30")))).toEqual(["on_hold", "2026-12-01", false]);
    expect(since(board(license("Active", "2026-12-20"))), "it ran out since we asked").toEqual(["on_hold", "2026-12-21", false]);
    expect(says(world({ memberships: [member("dana", "2026-12-10")], files: [file(doctor, [board(license("Active", "2026-11-30"))])] })).a[1], "never before their own first day").toBe("2026-12-10");
  });
  it("is over once the board shows a renewal, and nobody pays for the days in between by accident", () => {
    const after = (...checks: SourceCheck[]) => says(world({ files: [file(doctor, checks)] })).a;
    expect(after(board(license("Active", "2026-11-30")), board(license("Active"), { on: "2026-12-20" }))).toEqual(["in_network", "2026-12-20", true]);
    expect(after(board(license("Active", "2026-12-18")), board(license("Active"), { on: "2026-12-20" })), "nobody ever said that it had run out").toEqual(["in_network", "2024-01-01", true]);
    expect(after(board(license("Active", "2026-11-30")), board(nobody, { on: "2026-12-20" }))[0], "no record is no renewal").toBe("on_hold");
    expect(after(board(license("Active", "2026-11-30")), board({ found: true, expires: "2029-09-30" }, { on: "2026-12-20" }))[0], "neither is a record that does not say").toBe("on_hold");
    expect(after(board(license("Active", "2026-12-18")), board(nobody, { on: "2026-12-20" })), "the last we know is that it ran out").toEqual(["on_hold", "2026-12-19", false]);
  });
  it("stays after a suspension until somebody has decided, whatever the board says by then", () => {
    const checks = [board(license("Suspended")), board(license("Active"), { on: "2026-12-20" })];
    expect(entriesOf(world({ files: [file(doctor, checks)] }))[0]).toMatchObject({ status: "on_hold", since: "2026-12-15", why: expect.stringContaining("It is active again, and the file still needs a decision.") });
    expect(says(world({ files: [file(doctor, checks, { decision: { outcome: "approved", decidedOn: "2026-12-22" } })] })).a, "care before that day is not paid because of it").toEqual(["in_network", "2026-12-22", true]);
  });
  it("counts when it was looked up by hand once a second person has seen the same", () => {
    const by = (who: string, status: string) => board(license(status), { by: who, on: "2026-12-16" });
    const after = (...checks: SourceCheck[]) => says(world({ files: [file(doctor, [board(null), ...checks])] })).a[0];
    expect([after(by("nora", "Suspended")), after(by("nora", "Suspended"), by("nora", "Suspended")), after(by("nora", "Suspended"), by("ike", "Active"))]).toEqual(["in_network", "in_network", "in_network"]);
    expect(after(by("nora", "Suspended"), by("ike", "Suspended"))).toBe("on_hold");
  });
  it("of a hospital leaves nobody in the directory there, and its doctors are paid", () => {
    const files = [file(hospital, [said("facility_license", license("Suspended"), { source: "ok_health_department", target: "h" })])];
    const w = world({ memberships: [member("dana"), member("hosp")], roster: [line("hosp", "h")], files });
    expect([says(w, "hosp").h, says(w).h]).toEqual([["on_hold", "2026-12-15", false], ["in_network", "2025-05-05", false]]);
  });
});

describe("a stop", () => {
  const owned = { ...hospital, owners: [{ id: "victor", name: "Victor Hale", share: 40 }] };
  it.each<[string, Subject, SourceCheck[], Work]>([
    ["someone confirmed on a list", doctor, [said("exclusion", named("2014-09-18"))], { settled: SAME }],
    ["a name nobody has compared", doctor, [said("exclusion", named())], {}],
    ["a suspended license", doctor, [board(license("Suspended"))], {}],
    ["a suspended license, seen by two people", doctor, [board(license("Suspended"), { by: "nora" }), board(license("Suspended"), { by: "ike" })], {}],
    ["a license that ran out", doctor, [board(license("Active", "2026-12-01"))], {}],
    ["an owner confirmed on a list", owned, [said("owner_exclusion", named(), { target: "victor" })], { settled: { "owner_exclusion:victor/possible_match": "same_person" } }],
  ])("does not end because the proof got old: %s", (_, subject, checks, work) => {
    const on = (today: string) => says(world({ today, memberships: [member(subject.id)], files: [file(subject, checks, work)], subjects: new Map([[subject.id, subject]]) }), subject.id);
    const [first] = Object.values(on(TODAY));
    expect(["do_not_pay", "on_hold"]).toContain(first[0]);
    // The day before the limit of 30 or 120 days, the day after, and a year later.
    for (const day of ["2027-01-14", "2027-01-15", "2027-04-14", "2027-04-15", "2027-12-28"]) expect(Object.values(on(day))[0], day).toEqual(first);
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
    expect(changesFor(new Map(), now, TODAY, free)).toEqual(now);
    // The way the database gives it back, with its parts in another order.
    const back = JSON.parse(JSON.stringify(now)).map((e: Entry) => Object.fromEntries(Object.entries(e).reverse())) as Entry[];
    expect(changesFor(told(back), now, TODAY, free)).toEqual([]);
  });
  it("is nothing about someone who is out and was never in", () => {
    const out = now.map((e) => ({ ...e, status: "out" as const }));
    expect(changesFor(new Map(), out, TODAY, free)).toEqual([]);
    expect(changesFor(told(now), out, TODAY, free)).toHaveLength(2);
  });
  it("is an end for whoever is not there any more, once", () => {
    const [gone] = changesFor(told(now), now.slice(1), "2026-12-30", free);
    expect(gone).toMatchObject({ place: { id: "a" }, status: "out", since: "2026-12-30", listed: false });
    expect(changesFor(told([gone, now[1]]), now.slice(1), "2027-01-05", free)).toEqual([]);
  });
  it("is never that somebody nobody may pay is only out, because a list lost them", () => {
    const stop = (since: string) => () => ({ since, source: "oig_exclusions" }) as Confirmed;
    const never = { ...now[0], status: "do_not_pay" as const, since: "2019-01-01", listed: false };
    expect(changesFor(told([never]), [], TODAY, stop("2019-01-01"))).toEqual([]);
    expect(changesFor(told([never]), [], TODAY, free), "and it is over when the list is").toMatchObject([{ status: "out", since: TODAY }]);
    expect(changesFor(told([{ ...now[0], status: "on_hold" }]), [], TODAY, free)).toMatchObject([{ status: "out" }]);
    // Claims was told that they are out, and then somebody confirmed it.
    expect(changesFor(told([never]), [], TODAY, stop("2015-05-05")), "the other person was the one with the later day").toMatchObject([{ status: "do_not_pay", since: "2015-05-05" }]);
    for (const status of ["out", "in_network"] as const) expect(changesFor(told([{ ...now[0], status }]), [], TODAY, stop("2019-01-01"))).toMatchObject([{ status: "do_not_pay", since: "2019-01-01", listed: false }]);
  });
  it("is something for members when they can see a difference", () => {
    const [entry] = now;
    const hidden = { ...entry, listed: false };
    expect([concernsMembers(undefined, entry), concernsMembers(entry, hidden), concernsMembers(hidden, entry), concernsMembers(entry, { ...entry, listing: { ...entry.listing, accepting: true } })]).toEqual([true, true, true, true]);
    expect([concernsMembers(undefined, hidden), concernsMembers(entry, entry), concernsMembers(hidden, { ...hidden, status: "out" }), concernsMembers(entry, { ...entry, status: "on_hold", since: "2026-12-15", why: "A name." })]).toEqual([false, false, false, false]);
  });
  it("leaves alone what claims had without us", () => {
    expect(changesFor(told([{ ...now[0], providerId: null, status: "out", listed: false }]), now.slice(1, 1), TODAY, free)).toEqual([]);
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
  it("finds nothing when both say the same", () => expect(differences(last, [record], free)).toEqual([]));
  it("finds another status, another day, and a line that is missing", () => {
    expect(differences(last, [{ ...record, status: "out" }], free)).toMatchObject([{ claims: { status: "out" }, ours: { status: "in_network" } }]);
    expect(differences(last, [{ ...record, since: "2024-01-02" }], free)).toHaveLength(1);
    expect(differences(last, [], free)).toMatchObject([{ claims: null, ours: { status: "in_network" } }]);
  });
  it("finds a wrong name of the provider or of the place, and says which", () => {
    const [wrong, elsewhere] = [{ name: "Dana Reyes" }, { placeName: "Clinic z" }].map((change) => differences(last, [{ ...record, ...change }], free));
    expect([wrong.length, elsewhere.length]).toEqual([1, 1]);
    expect(sayDifference(wrong[0])).toBe("The claims system has the name Dana Reyes, Clinic a. It should be Dana Q Reyes, Clinic a.");
    expect(sayDifference(differences(last, [{ ...record, status: "out" }], free)[0])).toBe("Claims system: Out of network starting Jan 1, 2024. Should be: Pays for care starting Jan 1, 2024.");
  });
  it("finds somebody whom only claims has, unless it pays them nothing", () => {
    const stranger = { ...record, npi: "1990000934", name: "Someone Else" };
    expect(differences(last, [record, stranger], free)).toMatchObject([{ name: "Someone Else", ours: null }]);
    expect(differences(last, [record, { ...stranger, status: "on_hold" }], free)).toHaveLength(1);
    for (const status of ["out", "do_not_pay"] as const) expect(differences(last, [record, { ...stranger, status }], free), status).toEqual([]);
    // Nobody may pay them for a visit either, and that is not what "out of the network" says.
    const never = (npi: string) => (npi === stranger.npi ? ({ since: "2019-01-01", source: "oig_exclusions" } as Confirmed) : null);
    expect(differences(last, [record, { ...stranger, status: "out" }], never)).toMatchObject([{ name: "Someone Else", ours: { status: "do_not_pay", since: "2019-01-01" } }]);
    expect(differences(last, [record, { ...stranger, status: "do_not_pay" }], never)).toEqual([]);
  });
  it("does not miss a line for someone who is out", () => expect(differences(new Map([[keyOf(entry), { ...entry, status: "out" }]]), [], free)).toEqual([]));
  it("says in words what claims does with a bill", () => {
    expect((["in_network", "on_hold", "do_not_pay", "out"] as const).map((status) => inWords({ status, since: "2025-03-20" }))).toEqual([
      "Pays for care starting Mar 20, 2025", "Holds bills for care starting Mar 20, 2025", "Does not pay for care starting Mar 20, 2025", "Out of network starting Mar 20, 2025",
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
      expect.objectContaining({ npi: "1990000918", type: "Facility", facilityName: "Sample Hospital", facilityType: ["282N00000X"], plans: [expect.objectContaining({ specialty: ["282N00000X"] })] }),
    ]);
    expect(files[1]).not.toHaveProperty("sex");
    expect(problemsIn(files, TODAY)).toEqual([]);
  });
  it.each([
    ["Dana Reyes", { first: "Dana", last: "Reyes" }],
    ["Dr. Dana Q Reyes", { prefix: "Dr.", first: "Dana", middle: "Q", last: "Reyes" }],
    ["Dana Reyes Jr.", { first: "Dana", last: "Reyes", suffix: "Jr." }],
    ["dr Dana Van Reyes, III, MD, FACP", { prefix: "Dr.", first: "Dana", middle: "Van", last: "Reyes", suffix: "III" }],
    ["Dana  Reyes, MD", { first: "Dana", last: "Reyes" }],
    ["Dana Reyes, RN, FNP-C", { first: "Dana", last: "Reyes" }],
    ["Dana Reyes, PA-C", { first: "Dana", last: "Reyes" }],
    ["Dana Reyes, Jr., DDS", { first: "Dana", last: "Reyes", suffix: "Jr." }],
    ["Dana Reyes Jr. MD", { first: "Dana", last: "Reyes", suffix: "Jr." }],
    ["Dana Reyes, Ed.D.", { first: "Dana", last: "Reyes" }],
    ["Dana Reyes, Md", { first: "Dana", last: "Reyes" }],
    ["Lan Thi Do", { first: "Lan", middle: "Thi", last: "Do" }],
    ["Maria del Carmen Reyes", { first: "Maria", middle: "del Carmen", last: "Reyes" }],
    ["Dr. Luca Q d\u2019Angelo Jr.", { prefix: "Dr.", first: "Luca", middle: "Q", last: "d\u2019Angelo", suffix: "Jr." }],
    ["dana q reyes", { first: "dana", middle: "q", last: "reyes" }],
    ["Dana, MD", { first: "Dana", last: "Dana" }],
    ["DANA, MD", { first: "DANA", last: "DANA" }],
    ["Dana, Ph.D.", { first: "Dana", last: "Dana" }],
    // Two words are a first and a last name, whatever they are.
    ["Miss Reyes", { first: "Miss", last: "Reyes" }],
    ["Dana Sr", { first: "Dana", last: "Sr" }],
    ["Dana", { first: "Dana", last: "Dana" }],
  ])("puts each part of %s where Medicare looks for it", (name, parts) => {
    const [entry] = all.filter((one) => one.person);
    expect(directoryOf([{ entry: { ...entry, name }, on: TODAY }])[0].name).toEqual(parts);
  });
  it.each([
    ["Dana Reyes", ["Reyes"]],
    ["Dr. Dana Q. Reyes Jr.", ["Reyes"]],
    ["Dana", []],
    ["Dana Q", ["Q"]],
    ["John Smith V", ["V", "Smith V"]],
    ["Ramesh K. S.", ["S."]],
    ["Maria de la Cruz", ["Cruz", "la Cruz", "de la Cruz"]],
    ["Jos\u00e9 Ortega y Gasset", ["Gasset", "Ortega y Gasset"]],
    ["Dr. Dana Van Reyes, III", ["Reyes", "Van Reyes"]],
  ])("knows what the last name of %s can be", (name, all_) => {
    expect(lastNames(name)).toEqual(all_);
    const [entry] = all.filter((one) => one.person);
    const asks = (lastName?: string) => asksLastName({ ...entry, name, listing: { ...entry.listing, ...(lastName && { lastName }) } });
    expect(asks()).toBe(all_.length > 1);
    for (const one of all_) {
      expect(asks(one)).toBe(false);
      const { first, middle = "", last } = directoryOf([{ entry: { ...entry, name, listing: { ...entry.listing, lastName: one } }, on: TODAY }])[0].name!;
      expect(last).toBe(one);
      expect(name.replaceAll(",", "")).toContain([first, middle, last].filter(Boolean).join(" "));
    }
    // What somebody said about another name does not count for this one.
    expect(asks("Fenwick")).toBe(all_.length > 1);
    expect(asksLastName({ ...entry, person: false, name, listing: entry.listing })).toBe(false);
    expect(directoryOf([{ entry: { ...entry, name, listing: { ...entry.listing, lastName: "Fenwick" } }, on: TODAY }])).toEqual(directoryOf([{ entry: { ...entry, name }, on: TODAY }]));
  });
  it("never says why somebody is on hold", () => {
    const held = entriesOf(world({ files: [file(doctor, [said("exclusion", named(), { on: TODAY })])] }));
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
    ["P1009", "remark", { ...files[1], plans: [{ ...files[1].plans[0], specialty: undefined }] }],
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
    ["A2006", "remark", there({ zip: "74101-1234" })],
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
