// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { addDays, addMonths } from "@/domain/dates";
import { cannotDecide, refuseDecision, type DecisionInput } from "@/domain/decide";
import { evaluate, peopleWhoWorkedOn } from "@/domain/evaluate";
import type { Finding } from "@/domain/evaluate/line";
import { awaitedOn, problemOf } from "@/domain/evaluate/requests";
import { findGaps } from "@/domain/gaps";
import { evidenceHash, evidenceRecord, stillMatches } from "@/domain/evidence";
import { SETTLED_BY } from "@/domain/policy";
import { takesLetter } from "@/domain/remedy";
import type { ApplicantRequest, CaseFile, FindingKind, Person } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { DEMO_DATE, PEOPLE } from "@/seed/world";

const SAMPLES = Object.fromEntries(buildCases().map(({ file }) => [file.record.id, file])) as Record<string, CaseFile>;
/** A fresh copy each time, so a test can change anything. */
const files = () => structuredClone(SAMPLES);
const at = (file: CaseFile, today = DEMO_DATE) => evaluate(file, today);
const line = (file: CaseFile, id: string, today = DEMO_DATE) => at(file, today).lines.find((l) => l.id === id)!;
const kinds = (file: CaseFile, id: string) => line(file, id).findings.map((f) => f.kind);
const person = (id: string): Person => PEOPLE.find((p) => p.id === id)!;
const nobody = new Set<string>();
const sign = (file: CaseFile) => {
  // A real copy, as the database would keep. Sharing objects with the file would change both at once.
  const evidence = structuredClone(evidenceRecord(file, at(file)));
  file.decision = { outcome: "approved", route: "medical_director", decidedBy: "brandt", decidedOn: DEMO_DATE, reason: "In order.", grounds: null, reviewInMonths: 36, votesFor: null, votesAgainst: null, fairnessReviewer: null, evidence, evidenceHash: evidenceHash(evidence) };
};
/** Ike settles everything still open, in the first way the policy allows. */
const settleAll = (file: CaseFile) => {
  for (const f of at(file).findings.filter((x) => !x.resolution)) {
    file.resolutions.push({ id: f.id, findingId: f.id, fingerprint: f.fingerprint, outcome: f.settledBy[0], reason: "Looked at with the source.", identityCheck: null, resolvedBy: "ike", resolvedOn: DEMO_DATE });
  }
};

it("does not ask for a certificate that they do without, although it was revoked", () => {
  const { fenwick } = files();
  const check = fenwick.checks.find((c) => c.requirementId === "dea")!;
  check.answer = { ...check.answer!, status: "Revoked" };
  fenwick.documents = fenwick.documents.filter((d) => d.kind !== "dea_certificate");
  // Without it they cannot be approved as long as they prescribe controlled drugs.
  expect(kinds(fenwick, "dea")).toEqual(["missing"]);
  const answer = fenwick.readings.find((r) => r.field === "prescribes_controlled")!;
  Object.assign(answer, { value: "no", quote: answer.quote.replace("Yes", "No") });
  expect(kinds(fenwick, "dea")).toEqual(["board_action"]);
});

it("counts what a source said for whatever follows from a file, also when nobody can read the paper", () => {
  const { fenwick } = files();
  const check = fenwick.checks.find((c) => c.requirementId === "dea")!;
  check.answer = { ...check.answer!, status: "Revoked" };
  fenwick.readings.find((r) => r.field === "dea_expires")!.grounded = false;
  const said = (ignoreAge: boolean) => evaluate(fenwick, DEMO_DATE, { ignoreAge }).lines.find((l) => l.id === "dea")!.findings.map((f) => f.kind);
  // On the file itself the paper comes first. The next file and the claims system hear the rest as well.
  expect([said(false), said(true)]).toEqual([["unreadable"], ["unreadable", "board_action"]]);
});

describe("a clean file", () => {
  it("is ready for the medical director", () => {
    const result = at(files().fenwick);
    expect(result.stage).toBe("ready");
    expect(result.findings).toEqual([]);
    expect(result.route).toBe("medical_director");
  });

  it("stops being ready when a check gets too old", () => {
    const { fenwick } = files();
    const checked = fenwick.checks.find((c) => c.requirementId === "exclusion")!.checkedOn;
    expect(at(fenwick, addDays(checked, 30)).stage).toBe("ready");
    const late = at(fenwick, addDays(checked, 31));
    expect(late.stage).toBe("working");
    expect(late.findings.map((f) => f.kind)).toContain("out_of_date");
  });

  it("still reads the same years after it was signed", () => {
    const { fenwick } = files();
    sign(fenwick);
    const later = at(fenwick, "2029-12-01");
    expect(later.findings).toEqual([]);
    expect(evidenceHash(evidenceRecord(fenwick, later))).toBe(fenwick.decision!.evidenceHash);
  });

  it("stops being ready when the license ends before the decision", () => {
    const { fenwick } = files();
    const check = fenwick.checks.find((c) => c.requirementId === "license")!;
    check.answer = { ...check.answer!, expires: addDays(DEMO_DATE, -1) };
    expect(kinds(fenwick, "license:riverside")).toEqual(["not_in_effect"]);
    expect(at(fenwick).stage).toBe("working");
  });

  it.each(["Inactive", "Lapsed", "On probation", "A word we have never seen", undefined])("does not pass a license whose status is %s", (status) => {
    const { fenwick } = files();
    const check = fenwick.checks.find((c) => c.requirementId === "license")!;
    check.answer = { ...check.answer!, status };
    expect(kinds(fenwick, "license:riverside")).toEqual([status === undefined ? "unclear" : status === "On probation" ? "board_action" : "not_in_effect"]);
    expect(at(fenwick).stage).toBe("working");
  });

  it.each([
    ["Suspended", true],
    ["Inactive", true],
    ["A word we have never seen", true],
    ["On probation", false],
  ])("after a review, a license that is %s rules out approval: %s", (status, ruledOut) => {
    const { fenwick } = files();
    const check = fenwick.checks.find((c) => c.requirementId === "license")!;
    check.answer = { ...check.answer!, status };
    settleAll(fenwick);
    expect(at(fenwick).stage).toBe("ready");
    expect(at(fenwick).route).toBe("committee");
    expect(at(fenwick).barred.length > 0).toBe(ruledOut);
  });

  it.each(["facility_license", "medicare_agreement"])("rules out a facility without an active %s", (requirementId) => {
    const { redbud } = files();
    const check = redbud.checks.find((c) => c.requirementId === requirementId)!;
    check.answer = { ...check.answer!, status: "Revoked" };
    settleAll(redbud);
    expect(at(redbud).barred.join(" ")).toContain("revoked");
  });

  it("drops a review when the evidence under it changes", () => {
    const { fenwick } = files();
    expect(line(fenwick, "license:riverside").state).toBe("done");
    const check = fenwick.checks.find((c) => c.requirementId === "license")!;
    fenwick.checks.push({ ...check, id: "again", answer: { ...check.answer!, detail: "Address updated." } });
    expect(line(fenwick, "license:riverside").state).toBe("review");
  });

  it("does not pass an expired copy because the board left out the end date", () => {
    const { fenwick } = files();
    const license = fenwick.checks.find((c) => c.requirementId === "license")!;
    delete license.answer!.expires;
    expect(kinds(fenwick, "license:riverside")).toEqual([]);
    const copy = fenwick.readings.find((r) => r.field === "license_expires")!;
    Object.assign(copy, { value: "2020-06-30", quote: "Expires June 30, 2020" });
    expect(line(fenwick, "license:riverside")).toMatchObject({ state: "check", findings: [{ kind: "unclear", detail: expect.stringContaining("ended Jun 30, 2020") }] });
  });

  it("sends cover below the plan's minimum to the committee, whatever a coordinator thinks of it", () => {
    const { fenwick } = files();
    Object.assign(fenwick.readings.find((r) => r.field === "per_claim")!, { value: "$500,000", quote: "Each claim $500,000" });
    const id = at(fenwick).lines.find((l) => l.requirement.shape === "cover")!.id;
    expect(kinds(fenwick, id)).toEqual(["low_cover"]);
    expect(line(fenwick, id).findings[0].settledBy).toEqual(["for_committee"]);
    settleAll(fenwick);
    expect(at(fenwick)).toMatchObject({ stage: "ready", route: "committee" });
  });

  it("does not count an application signed more than 120 days ago", () => {
    const { fenwick } = files();
    fenwick.readings = fenwick.readings.map((r) => (r.field === "attestation_date" ? { ...r, value: addDays(DEMO_DATE, -121), quote: `Date signed: ${addDays(DEMO_DATE, -121)}` } : r));
    expect(kinds(fenwick, "application")).toEqual(["out_of_date"]);
    // A new signature can only come from the applicant.
    expect(line(fenwick, "application").state).toBe("ask_applicant");
  });
});

describe("problems", () => {
  it("asks the applicant only for what is missing", () => {
    const result = at(files().marsh);
    expect(result.lines.filter((l) => l.state === "ask_applicant").map((l) => l.id)).toEqual(["state_drug_registration", "malpractice_cover:okmulgee"]);
    expect(kinds(files().marsh, "work_history")).toEqual(["gap"]);
  });

  it("can only be settled in the ways the policy allows", () => {
    const { kessler, calloway, arden } = files();
    const ways = (file: CaseFile, kind: string) => at(file).findings.find((f) => f.kind === kind)!.settledBy;
    expect(ways(kessler, "board_action")).toEqual(["for_committee"]);
    expect(ways(kessler, "not_disclosed")).toEqual(["for_committee"]);
    expect(ways(kessler, "claims_history")).toEqual(["for_committee"]);
    expect(ways(calloway, "possible_match")).toEqual(["not_the_same_person", "same_person"]);
    expect(ways(arden, "license_exemption")).toEqual(["accepted_alternative", "for_committee"]);
    calloway.checks.find((c) => c.requirementId === "license")!.answer!.status = "Suspended";
    expect(ways(calloway, "not_in_effect")).toEqual(["for_committee"]);
  });

  it("sends anything the monthly check found to the committee, even a small thing someone explained", () => {
    const { fenwick } = files();
    fenwick.record.reason = "monitoring";
    fenwick.checks = fenwick.checks.filter((c) => c.requirementId === "license");
    expect(at(fenwick)).toMatchObject({ route: "medical_director", findings: [] });
    fenwick.checks[0].answer!.name = "Alice Fenwick-Bell";
    settleAll(fenwick);
    expect(at(fenwick)).toMatchObject({ route: "committee", stage: "ready", routeReasons: ["The committee decides on new findings about approved providers."] });
  });

  it("remembers everyone who had a hand in a file", () => {
    const { fenwick } = files();
    fenwick.reviews = [];
    expect([...peopleWhoWorkedOn(fenwick)]).toEqual([]);
    fenwick.checks[0].checkedBy = "checked";
    fenwick.requests.push({ id: "r", requirementId: "dea", target: null, message: "", sentBy: "asked", sentOn: DEMO_DATE, dueOn: DEMO_DATE });
    fenwick.readings[0] = { ...fenwick.readings[0], readBy: "person", reader: "read" };
    expect([...peopleWhoWorkedOn(fenwick)].sort()).toEqual(["asked", "checked", "read"]);
  });

  it("waits for a clear copy only once somebody has asked for one", () => {
    const { marsh } = files();
    const asked = (about: string[] | null) => {
      marsh.requests = [{ id: "r", requirementId: "board_certification", target: null, message: "", sentBy: "nora", sentOn: DEMO_DATE, dueOn: DEMO_DATE, about }];
      return line(marsh, "board_certification").state;
    };
    expect(line(marsh, "board_certification").state).toBe("read");
    expect(asked(["board_certification/missing"])).toBe("read");
    expect(asked(["board_certification/unreadable"])).toBe("with_applicant");
    // One from before anybody kept what a request was about.
    expect(asked(null)).toBe("with_applicant");
  });

  it("waits for an answer while what it was about is open, or something may hide it", () => {
    const { marsh } = files();
    const at = line(marsh, "board_certification");
    const shows = (kind: FindingKind, title: string = kind, sameAs = title) =>
      ({ id: `board_certification/${kind}`, lineId: "board_certification", kind, title, storedAs: title, sameAs, settledBy: SETTLED_BY[kind] ?? [], resolution: null }) as unknown as Finding;
    const settled = (finding: Finding) => ({ ...finding, resolution: {} }) as Finding;
    const waits = (about: Finding, ...findings: Finding[]) => {
      marsh.requests = [{ id: "r", requirementId: "board_certification", target: null, message: "", sentBy: "nora", sentOn: DEMO_DATE, dueOn: DEMO_DATE, about: [problemOf(about)] }];
      return awaitedOn(marsh, { ...at, findings }) !== null;
    };
    const [name, number, down, copy] = [shows("mismatch", "Names differ"), shows("mismatch", "Numbers differ"), shows("source_down"), shows("unreadable")];
    expect([waits(name), waits(name, name), waits(name, settled(name))]).toEqual([false, true, false]);
    // A source that is down says nothing about the name it had before. A settled problem stays settled all the same.
    expect([waits(name, down), waits(name, settled(name), down)]).toEqual([true, false]);
    // It is about this one, wherever it stands, and not about another of its kind.
    expect([waits(name, settled(number), name), waits(name, settled(name), number), waits(name, number)]).toEqual([true, false, false]);
    // The source has yet another name now. That is still the same question. Another yes on the form is not.
    expect(waits(name, shows("mismatch", "Names differ", "yet another"))).toBe(true);
    // Neither is an amount that somebody has read again and written in another way.
    expect(waits(shows("low_cover", "Cover is too low", "$500,000"), shows("low_cover", "Cover is too low", "500,000"))).toBe(true);
    expect(waits(shows("taken_back", "It was yes before", "felony"), shows("taken_back", "It was yes before", "drugs"))).toBe(false);
    // Somebody has read the paper manually. Nobody needs a clear copy, whatever the source says.
    expect([waits(copy, down), waits(copy, copy)]).toEqual([false, true]);
  });

  it("takes a letter when they were asked to explain something, and not in place of a paper", () => {
    const { marsh } = files();
    const at = { ...line(marsh, "board_certification"), state: "settle" as const, findings: [{ kind: "mismatch", resolution: null }] as unknown as Finding[] };
    const request = (about: string[] | null) => ({ about }) as ApplicantRequest;
    // The names differ, and what they were asked for is the paper.
    expect([takesLetter(request(["board_certification/missing"]), at), takesLetter(request(["board_certification/mismatch/Names differ"]), at)]).toEqual([false, true]);
    expect(takesLetter(request(["facility_application/owner_gone/a1b2"]), { ...at, state: "check", findings: [] })).toBe(true);
    // One from before anybody kept what a request was about goes by what is open now.
    expect([takesLetter(request(null), at), takesLetter(request(null), { ...at, findings: [] })]).toEqual([true, false]);
  });

  it("does not ask a source until the document side is in order", () => {
    const { fenwick } = files();
    fenwick.documents = fenwick.documents.filter((d) => d.kind !== "dea_certificate");
    fenwick.checks = fenwick.checks.filter((c) => c.requirementId !== "dea");
    expect(line(fenwick, "dea").state).toBe("ask_applicant");
  });

  it("finds an action in another state, the wrong answer about it, and the old name", () => {
    expect(kinds(files().kessler, "discipline")).toEqual(["board_action", "not_disclosed", "mismatch"]);
    expect(at(files().kessler).route).toBe("committee");
  });

  it("treats a source that is down as no answer, never as a pass or a fail", () => {
    const { tillery } = files();
    expect(kinds(tillery, "license:muskogee")).toEqual(["source_down"]);
    expect(line(tillery, "license:muskogee").findings[0].settledBy).toEqual([]);
    expect(at(tillery).stage).toBe("working");
  });

  it("never clears or confirms a name match by itself", () => {
    const { calloway } = files();
    expect(kinds(calloway, "exclusion")).toEqual(["possible_match"]);
    expect(at(calloway).barred).toEqual([]);
    expect(at(calloway).stage).toBe("working");
  });

  it("checks every owner, not only the facility", () => {
    const { redbud } = files();
    expect(kinds(redbud, "facility_exclusion")).toEqual([]);
    expect(kinds(redbud, "facility_preclusion")).toEqual([]);
    expect(kinds(redbud, "owner_exclusion:winslow")).toEqual([]);
    expect(kinds(redbud, "owner_exclusion:stroud")).toEqual(["possible_match"]);
  });

  it("applies the tribal license exemption at the tribal clinic and nowhere else", () => {
    const { arden } = files();
    expect(kinds(arden, "license:tribal")).toEqual(["license_exemption"]);
    expect(kinds(arden, "license:bristow")).toEqual(["missing"]);
  });

  it("does not stretch the exemption to someone the tribal clinic does not employ", () => {
    const { arden } = files();
    const subject = arden.record.subject;
    subject.locations = subject.locations.map((l) => ({ ...l, employed: false }));
    expect(kinds(arden, "license:tribal")).toEqual(["missing"]);
  });

  it("skips training and work history at a three-year review, and looks at the record with the plan", () => {
    const ids = at(files().calloway).lines.map((l) => l.requirement.id);
    expect(ids).not.toContain("training");
    expect(ids).not.toContain("work_history");
    expect(ids).toContain("performance");
    expect(at(files().fenwick).lines.map((l) => l.requirement.id)).not.toContain("performance");
  });

  it("does not trust a reading whose quote does not show the value", () => {
    expect(kinds(files().marsh, "board_certification")).toEqual(["unreadable"]);
    expect(line(files().marsh, "board_certification").state).toBe("read");
  });
});

describe("gaps in work history", () => {
  const today = "2026-12-28";
  it("allows six months and stops at seven", () => {
    expect(findGaps(["2024-07 to present at B", "2018-01 to 2024-01 at A"], today)).toEqual([]);
    expect(findGaps(["2024-08 to present at B", "2018-01 to 2024-01 at A"], today)).toMatchObject([{ months: 7 }]);
  });
  it("sees a gap at the start of the five years and at the end", () => {
    expect(findGaps(["2023-01 to present at A"], today)).toMatchObject([{ from: "2021-12" }]);
    expect(findGaps(["2018-01 to 2026-04 at A"], today)).toMatchObject([{ to: "2026-12", months: 8 }]);
  });
  it("sees every gap, not only the first", () => {
    expect(findGaps(["2025-06 to 2026-04 at C", "2024-01 to 2024-08 at B", "2018-01 to 2023-04 at A"], today)).toEqual([
      { from: "2023-04", to: "2024-01", months: 9 },
      { from: "2024-08", to: "2025-06", months: 10 },
      { from: "2026-04", to: "2026-12", months: 8 },
    ]);
  });
  it("is not fooled by jobs that overlap", () => {
    expect(findGaps(["2020-01 to present at A", "2022-01 to 2022-03 at B"], today)).toEqual([]);
  });
  it("asks for a person when a date cannot be read", () => {
    expect(findGaps(["sometime in 2020 at A"], today)).toBe("unreadable");
  });
});

describe("who may decide, and what a decision needs", () => {
  const yes: DecisionInput = {
    outcome: "approved",
    reason: "Everything was checked at the source and nothing is open.",
    grounds: null,
    reviewInMonths: 36,
    votesFor: null,
    votesAgainst: null,
    noConflicts: false,
    fairnessReviewer: null,
  };

  const refuse = (state: ReturnType<typeof at>, input: DecisionInput, who: string, worked = nobody) => refuseDecision(state, input, person(who), worked, PEOPLE, null);

  it("lets the medical director sign a clean file", () => {
    expect(refuse(at(files().fenwick), yes, "brandt", new Set(["nora"]))).toBeNull();
  });
  it("keeps coordinators, compliance and applicants from deciding", () => {
    for (const id of ["nora", "ruth", "marsh"]) expect(cannotDecide(at(files().fenwick), person(id), nobody, null)).toMatch(/Only the medical director/);
  });
  it("keeps anyone who worked on the file from deciding it", () => {
    expect(cannotDecide(at(files().fenwick), person("brandt"), new Set(["brandt"]), null)).toMatch(/You worked on this file/);
  });
  it("refuses while anything is open", () => {
    expect(cannotDecide(at(files().tillery), person("brandt"), nobody, null)).toBe("1 item is still open.");
  });

  const settled = (id: string, outcomes: Record<string, "same_person" | "accepted_alternative">) => {
    const file = files()[id];
    file.resolutions = at(file)
      .findings.filter((f) => outcomes[f.id])
      .map((f, i) => ({ id: `s${i}`, findingId: f.id, fingerprint: f.fingerprint, outcome: outcomes[f.id], reason: "Compared with the source record.", identityCheck: null, resolvedBy: "ike", resolvedOn: DEMO_DATE }));
    return file;
  };

  it("cannot approve a facility with an excluded owner, even with every vote", () => {
    const redbud = at(settled("redbud", { "owner_exclusion:stroud/possible_match": "same_person" }));
    expect(redbud.stage).toBe("ready"); // It can be declined even though accreditation is still open.
    const vote = { ...yes, votesFor: 5, votesAgainst: 0, noConflicts: true };
    expect(refuse(redbud, vote, "osei")).toMatch(/cannot be approved/);
  });

  it("asks a decline for grounds and a second reviewer, and never accepts board certification alone", () => {
    const redbud = at(settled("redbud", { "owner_exclusion:stroud/possible_match": "same_person" }));
    const no: DecisionInput = { ...yes, outcome: "declined", reviewInMonths: null, votesFor: 0, votesAgainst: 5, noConflicts: true };
    const decline = (input: Partial<DecisionInput>, worked = nobody) => refuse(redbud, { ...no, ...input }, "osei", worked);
    expect(decline({})).toMatch(/Choose the reason category/);
    expect(decline({ grounds: "board_certification_only", fairnessReviewer: "lund" })).toMatch(/36 O.S. 4405.1/);
    for (const reason of ["", "   ", "No.", "Not a good fit"]) expect(decline({ grounds: "conduct", fairnessReviewer: "lund", reason }), reason).toMatch(/Write the reason in a full sentence/);
    expect(decline({ grounds: "excluded" })).toMatch(/second reviewer/);
    expect(decline({ grounds: "excluded", fairnessReviewer: "nobody-here" })).toMatch(/Choose the second reviewer/);
    for (const id of ["osei", "nora", "ruth", "kessler"]) expect(decline({ grounds: "excluded", fairnessReviewer: id }), id).toMatch(/must be a medical director or committee chair who did not decide/);
    expect(decline({ grounds: "excluded", fairnessReviewer: "lund" }, new Set(["lund"]))).toMatch(/did not decide/);
    expect(decline({ grounds: "excluded", fairnessReviewer: "lund" })).toBeNull();
  });

  it("leaves declining to the committee, with a vote, even when the file is clean", () => {
    const no: DecisionInput = { ...yes, outcome: "declined", reviewInMonths: null, grounds: "standards", fairnessReviewer: "lund" };
    expect(refuse(at(files().fenwick), no, "brandt")).toMatch(/Only the committee can decline/);
    expect(refuse(at(files().fenwick), no, "osei")).toMatch(/Record the committee's vote/);
    expect(refuse(at(files().fenwick), { ...no, votesFor: 1, votesAgainst: 4, noConflicts: true }, "osei")).toBeNull();
  });

  it("asks the committee for a vote that matches and a statement about conflicts", () => {
    const redbud = settled("redbud", { "accreditation/accreditation_lapsed": "accepted_alternative" });
    redbud.checks = redbud.checks.map((c) => (c.target === "stroud" ? { ...c, answer: { found: false } } : c));
    redbud.reviews.push({ id: "v", lineId: "owner_exclusion:stroud", fingerprint: line(redbud, "owner_exclusion:stroud").fingerprint, reviewedBy: "ike", reviewedOn: DEMO_DATE });
    const ready = at(redbud);
    expect(ready.stage).toBe("ready");
    expect(refuse(ready, yes, "brandt")).toMatch(/needs a committee decision/);
    expect(refuse(ready, yes, "osei")).toMatch(/Record the committee's vote/);
    expect(refuse(ready, { ...yes, votesFor: 2, votesAgainst: 3, noConflicts: true }, "osei")).toMatch(/does not match/);
    expect(refuse(ready, { ...yes, votesFor: 4, votesAgainst: 1 }, "osei")).toMatch(/competes/);
    expect(refuse(ready, { ...yes, votesFor: 4, votesAgainst: 1, noConflicts: true }, "osei")).toBeNull();
  });

  it.each([
    ["arden", "federal tort cover and a license from another state", ["Federal tort coverage instead of a policy.", "Licensed in Texas, working in Oklahoma."]],
    ["kessler", "discipline and a Data Bank report", ["Board action against a license.", "Data Bank report."]],
  ])("sends %s to the committee for %s", (id, _, reasons) => {
    expect(at(files()[id])).toMatchObject({ route: "committee", routeReasons: expect.arrayContaining(reasons) });
  });
});

describe("the evidence behind a signature", () => {
  /** Each of these changes one thing that was in front of the person who signed. */
  const CHANGES: [string, (file: CaseFile) => void][] = [
    ["the words of a document", (f) => (f.documents[0].body += " ")],
    ["the quote behind a value", (f) => (f.readings[0].quote = "something else")],
    ["a value", (f) => (f.readings[0].value = "Someone Else")],
    ["who reviewed a line", (f) => (f.reviews[0].reviewedBy = "ike")],
    ["when a line was reviewed", (f) => (f.reviews[0].reviewedOn = "2026-12-01")],
    ["what a source said", (f) => (f.checks[0].answer!.detail = "Something new.")],
    ["what the Data Bank said", (f) => (f.checks.find((c) => c.source === "npdb")!.answer!.detail = "Something new.")],
    ["when a source was asked", (f) => (f.checks[0].checkedOn = "2026-12-13")],
    ["the profile", (f) => (f.record.subject.npi = "1990000999")],
  ];
  it.each(CHANGES)("gets another fingerprint when someone changes %s", (_, change) => {
    const { fenwick } = files();
    const before = evidenceHash(evidenceRecord(fenwick, at(fenwick)));
    change(fenwick);
    expect(evidenceHash(evidenceRecord(fenwick, at(fenwick)))).not.toBe(before);
  });
  // The profile moves on after a decision. The signed copy keeps it as it was.
  it.each(CHANGES.filter(([what]) => what !== "the profile"))("no longer matches once someone changes %s after the signature", (_, change) => {
    const { fenwick } = files();
    sign(fenwick);
    expect(stillMatches(fenwick)).toBe(true);
    change(fenwick);
    expect(stillMatches(fenwick)).toBe(false);
  });
  it("no longer matches once someone changes how a problem was settled, or removes a row", () => {
    const { arden } = files();
    settleAll(arden);
    sign(arden);
    expect(stillMatches(arden)).toBe(true);
    const reworded = structuredClone(arden);
    reworded.resolutions[0].reason = "A better reason.";
    expect(stillMatches(reworded)).toBe(false);
    for (const rows of ["checks", "readings", "documents", "resolutions"] as const) {
      const without = structuredClone(arden);
      without[rows].splice(0);
      expect(stillMatches(without), rows).toBe(false);
    }
  });
  it("is compared again when the file is opened later", () => {
    const { fenwick } = files();
    expect(stillMatches(fenwick)).toBe(false); // nothing is signed yet
    sign(fenwick);
    expect(stillMatches(fenwick)).toBe(true);

    const document = structuredClone(fenwick);
    document.documents[0].body += " ";
    expect(stillMatches(document)).toBe(false);
    const dataBank = structuredClone(fenwick);
    dataBank.checks.find((c) => c.source === "npdb")!.answer!.actions = [{ on: "2020-01-01", text: "added later" }];
    expect(stillMatches(dataBank)).toBe(false);
    const record = structuredClone(fenwick);
    record.decision!.evidence.lines[0].review!.reviewedBy = "ike";
    expect(stillMatches(record)).toBe(false);
    // Conclusions have no row of their own to compare with. Only the hash covers them.
    const conclusion = structuredClone(fenwick);
    conclusion.decision!.evidence.routeReasons = ["Nothing to see here."];
    expect(stillMatches(conclusion)).toBe(false);
  });
  it("does not hold a second copy of what the Data Bank said", () => {
    const { kessler } = files();
    expect(JSON.stringify(kessler.checks)).toContain("bile duct");
    expect(JSON.stringify(evidenceRecord(kessler, at(kessler)))).not.toMatch(/bile duct|185,000/);
    // Nor on the next file, where it is a copy.
    kessler.checks = kessler.checks.map((c) => ({ ...c, copyOf: "before" }));
    const next = evidenceRecord(kessler, at(kessler));
    expect(next.lines.find((line) => line.id === "claims_history")!.earlier).toHaveLength(1);
    expect(JSON.stringify(next)).not.toMatch(/bile duct|185,000/);
  });
});

describe("clocks and dates", () => {
  it("counts the ten days to tell the applicant", () => {
    expect(at(files().marsh).clock).toEqual({ label: "Notify the applicant of missing items", dueOn: "2026-12-31", daysLeft: 3 });
    expect(at(files().marsh, "2027-01-02").clock!.daysLeft).toBe(-2);
  });
  it("gives nobody more time for asking a source again", () => {
    const { fenwick } = files();
    const due = at(fenwick).clock;
    expect(due).toMatchObject({ label: "Make a decision" });
    const again = fenwick.checks.find((c) => c.requirementId === "license")!;
    fenwick.checks.push({ ...again, id: "again", checkedOn: DEMO_DATE });
    expect(at(fenwick).clock).toEqual(due);
  });
  it("adds months without running past the end of a short month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-28", 36)).toBe("2029-12-28");
  });
});
