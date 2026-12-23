// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Membership } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { entriesOf, momentOf, type Place, type World } from "@/domain/feed";
import type { Colleague, RosterLine } from "@/domain/roster";
import type { CaseFile, Organization, Outcome, Practitioner, SourceAnswer, SourceCheck, SourceId, Subject } from "@/domain/types";

/** One doctor in the network with a file or two, a hospital and a group. No database. */

export const TODAY = "2026-12-28";
/** All in Oklahoma, apart from "tx". */
export const place = (id: string): Place => ({ id, name: `Clinic ${id}`, street: "12 Sample Street", city: "Tulsa", state: id === "tx" ? "TX" : "OK", zip: "74101", phone: "9185550100" });
export const at = (...ids: string[]) => ids.map((id) => ({ id, name: `Clinic ${id}`, city: "Tulsa", state: "OK", tribalProgram: false, employed: true }));
export const doctor: Practitioner = { kind: "practitioner", id: "dana", name: "Dana Q Reyes", npi: "1990000900", profession: "MD", specialty: "Cardiology", formerNames: [], birthDate: "1980-01-01", locations: at("a", "b") };
export const hospital: Organization = { kind: "organization", id: "hosp", name: "Sample Hospital", npi: "1990000918", facilityType: "Hospital", owners: [], staff: [], locations: at("h") };
export const group: Organization = { ...hospital, id: "group", name: "Sample Group", npi: "1990000926", facilityType: "Medical group", locations: at("b", "g") };

export const member = (providerId: string, since = "2024-01-01", endedOn: string | null = null): Membership => ({ providerId, status: endedOn ? "ended" : "active", since, nextReviewOn: null, endedOn });
export const line = (organizationId: string, locationId: string, more: Partial<RosterLine> = {}): RosterLine => ({ id: `${organizationId} ${locationId}`, organizationId, npi: doctor.npi, name: doctor.name, profession: "MD", locationId, worksAs: "independent", listed: true, startedOn: "2025-05-05", addedOn: "2025-05-05", endedOn: null, endedWhy: null, ...more });

/** What one source said on one day. */
export interface Said {
  on?: string;
  target?: string | null;
  source?: SourceId;
  /** Somebody looked it up by hand. */
  by?: string;
}
let made = 0;
export const said = (requirementId: string, answer: SourceAnswer | null, { on = "2026-12-15", target = null, source = "oig_exclusions", by }: Said = {}): SourceCheck => ({
  id: `check-${++made}`, requirementId, target, source, outcome: answer ? "answered" : "down", answer, checkedOn: on, method: by ? "by_hand" : "automatic", reference: by ? "Looked at the page of the board." : null, checkedBy: by ?? "nora",
});
export const named = (...since: (string | undefined)[]): SourceAnswer => ({ found: true, matches: since.map((day, i) => ({ name: `Dana Reyes ${i + 1}`, text: "Nurse, Reno.", since: day })) });
export const nobody: SourceAnswer = { found: false };
/** For what is new: nobody is on a list. */
export const free = () => null;
export const license = (status: string, expires = "2029-09-30"): SourceAnswer => ({ found: true, name: doctor.name, number: "OK-1", status, expires });
export const board = (answer: SourceAnswer | null, more: Said = {}) => said("license", answer, { source: "ok_medical_board", target: "a", ...more });

export interface Work {
  /** Why there is a file. Most here come from the monthly check. */
  reason?: CaseFile["record"]["reason"];
  settled?: Record<string, Outcome>;
  settledOn?: string;
  decision?: { outcome: "approved" | "declined"; decidedOn: string };
}
/** A file the monthly check opened. Problems are settled the way a person does it, so each has the fingerprint of what was on the page. */
export function file(subject: Subject, checks: SourceCheck[], { reason = "monitoring", settled = {}, settledOn = "2026-12-20", decision }: Work = {}): CaseFile {
  const record = { id: `${subject.id}-${++made}`, reason, receivedOn: "2026-12-15", assignedTo: "nora", subject };
  const one: CaseFile = { record, documents: [], readings: [], checks, reviews: [], resolutions: [], requests: [], escalations: [], decision: null };
  for (const [findingId, outcome] of Object.entries(settled)) {
    const { fingerprint, sameAs } = evaluate(one, settledOn, { ageless: true }).findings.find((f) => f.id === findingId)!;
    one.resolutions.push({ id: `r-${++made}`, findingId, fingerprint, sameAs, outcome, reason: "Compared it with the source.", identityCheck: "Compared the number.", resolvedBy: "nora", resolvedOn: settledOn });
  }
  return { ...one, decision: decision ? ({ ...decision, evidence: { record } } as CaseFile["decision"]) : null };
}
export const SAME = { "exclusion/possible_match": "same_person" } as const;

/** One doctor in the network. Everything else is said by the test. */
export function world({ memberships = [member("dana")], roster = [], files = [], today = TODAY, not = null, ...more }: Partial<Omit<World, "moments">> & { files?: CaseFile[]; not?: string | null } = {}): World {
  const works = roster.filter((l) => l.endedOn === null);
  return {
    subjects: new Map<string, Subject>([doctor, hospital, group].map((s) => [s.id, s])),
    today, memberships, roster,
    moments: files.map((one) => momentOf(one, today)),
    colleagues: new Map([...Map.groupBy(works, (l) => l.organizationId)].map(([id, lines]) => [id, [{ npi: doctor.npi, lines: lines.map((l) => ({ ...l, not: l.startedOn > today ? "Starts later." : not })) } as Colleague]])),
    places: new Map(["a", "b", "h", "g", "tx"].map((id) => [id, place(id)])),
    listings: new Map(),
    ...more,
  };
}
export const says = (w: World, id = doctor.id) => Object.fromEntries(entriesOf(w).filter((e) => e.providerId === id).map((e) => [e.place.id, [e.status, e.since, e.listed]]));
