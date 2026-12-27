// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import type { Line } from "@/domain/evaluate/line";
import { awaitedOn } from "@/domain/evaluate/requests";
import { fingerprintOf } from "@/domain/hash";
import type { CaseFile, Reading, Resolution, SourceAnswer } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { DEMO_DATE } from "@/seed/world";

/**
 * Sources and applicants can send anything. These tests go through the ways an answer or a form can be wrong, and
 * expect every one of them to stop in front of a person.
 */

const SAMPLES = Object.fromEntries(buildCases().map(({ file }) => [file.record.id, file])) as Record<string, CaseFile>;
/** A fresh copy each time, so a test can change anything. */
const files = () => structuredClone(SAMPLES);
const at = (file: CaseFile) => evaluate(file, DEMO_DATE);
const line = (file: CaseFile, id: string): Line => at(file).lines.find((l) => l.id === id)!;
const kinds = (file: CaseFile, id: string) => line(file, id).findings.map((f) => f.kind).sort();
const reading = (file: CaseFile, field: string): Reading => file.readings.find((r) => r.field === field)!;
/** As if the document said this instead. */
const says = (file: CaseFile, field: string, value: string, quote: string) => Object.assign(reading(file, field), { value, quote });
const answerTo = (file: CaseFile, requirementId: string, change: Partial<SourceAnswer>) => {
  const check = file.checks.find((c) => c.requirementId === requirementId)!;
  check.answer = { ...check.answer!, ...change };
};
const settle = (file: CaseFile, lineId: string, only: (kind: string) => boolean = () => true) => {
  for (const f of line(file, lineId).findings.filter((x) => only(x.kind) && x.settledBy.length > 0)) {
    const settled: Resolution = { id: `s-${f.id}`, findingId: f.id, fingerprint: f.fingerprint, outcome: f.settledBy[0], reason: "Looked at with the source.", identityCheck: null, resolvedBy: "ike", resolvedOn: DEMO_DATE };
    file.resolutions.push(settled);
  }
};

describe("a source answer that is not good enough", () => {
  /** Every way an answer can fall short, tried on every line that has an answer, in every sample file. */
  const WAYS: [string, (a: SourceAnswer) => unknown, (line: Line) => boolean][] = [
    ["is empty", () => ({}), () => true],
    ["has no record", (a) => ({ ...a, found: false, matches: undefined }), (l) => l.requirement.shape !== "list"],
    ["is about someone else", (a) => ({ ...a, name: "Bob Stranger" }), (l) => l.requirement.shape !== "list"],
    ["does not say whose record it is", (a) => ({ ...a, name: undefined }), (l) => l.requirement.shape !== "list"],
    ["gives no status", (a) => ({ ...a, status: undefined }), (l) => ["credential", "identity"].includes(l.requirement.shape)],
    ["gives a status nobody has seen", (a) => ({ ...a, status: "Pending review" }), (l) => ["credential", "identity", "discipline"].includes(l.requirement.shape)],
    ["does not say whether there are any actions", (a) => ({ ...a, actions: undefined }), (l) => ["discipline", "claims"].includes(l.requirement.shape)],
    ["has nothing to read", (a) => ({ ...a, detail: undefined }), (l) => l.requirement.shape === "performance"],
    ["gives another number", (a) => ({ ...a, number: "SOMETHING-ELSE" }), (l) => hasNumber(l)],
    ["gives no number", (a) => ({ ...a, number: undefined }), (l) => hasNumber(l)],
    ...["9/30/2027", "June 30, 2027", "2027-13-45", "2027", "never"].map((expires): [string, (a: SourceAnswer) => unknown, (l: Line) => boolean] => [
      `gives its end date as ${expires}`,
      (a) => ({ ...a, expires }),
      (l) => l.requirement.shape === "credential",
    ]),
    ["ended yesterday", (a) => ({ ...a, expires: addDays(DEMO_DATE, -1) }), (l) => l.requirement.shape === "credential"],
  ];
  const hasNumber = (l: Line) => l.requirement.fields.some((f) => ["npi", "license_number", "dea_number", "registration_number", "ccn"].includes(f));

  it.each(WAYS)("stops the line when it %s", (_, change, concerns) => {
    let tried = 0;
    for (const id of Object.keys(files())) {
      for (const { id: lineId } of at(files()[id]).lines.filter((l) => l.check?.answer && concerns(l))) {
        const file = files()[id];
        const before = line(file, lineId);
        const check = file.checks.find((c) => c.id === before.check!.id)!;
        check.answer = change(check.answer!) as SourceAnswer;
        const after = line(file, lineId);
        expect(after.findings.length, `${id} ${lineId}`).toBeGreaterThan(0);
        expect(["check", "settle", "ask_applicant"], `${id} ${lineId}`).toContain(after.state);
        tried += 1;
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it("accepts the same lines when the answer is complete", () => {
    expect(at(files().fenwick).findings).toEqual([]);
  });

  it("does not count an accreditation that was revoked, whatever date it carries", () => {
    const { redbud } = files();
    answerTo(redbud, "accreditation", { status: "Revoked", expires: "2028-01-01" });
    expect(kinds(redbud, "accreditation")).toEqual(["accreditation_lapsed"]);
    answerTo(redbud, "accreditation", { status: "Active", expires: "2028-01-01" });
    expect(kinds(redbud, "accreditation")).toEqual([]);
    answerTo(redbud, "accreditation", { status: "Active", expires: "01/01/2028" });
    expect(line(redbud, "accreditation").state).toBe("check");
  });

  it("does not let an old or future survey stand in for accreditation", () => {
    for (const on of [addDays(DEMO_DATE, 1), "2023-12-27"]) {
      const { redbud } = files();
      says(redbud, "survey_date", on, `Date survey completed: ${on}`);
      expect(kinds(redbud, "accreditation"), on).toEqual(["missing"]);
    }
  });
});

/**
 * What somebody resolved, and what they asked an applicant, is stored under the words the issue had that day. These are the
 * words of version 0.18. An issue can get better ones on the screen, and what is stored has to count all the same.
 */
describe("what was stored under the words of an earlier version", () => {
  const FORM = 'The application says: "3.3 Has any licensing board, in any state, ever taken action against your license, including a reprimand, fine, probation or loss of the license?  ';
  const yes = (field: string) => (file: CaseFile) => says(file, field, "yes", reading(file, field).quote.replace(/no$/i, "Yes"));
  const nothing = () => {};
  const STORED: [title: string, detail: string, id: string, lineId: string, change: (file: CaseFile) => unknown][] = [
    ["Gap in work history", "Nothing listed from May 2023 to February 2024, 9 months.", "marsh", "work_history", nothing],
    ["The application says there was no discipline", `${FORM}No" The Federation of State Medical Boards shows otherwise.`, "kessler", "discipline", nothing],
    ["Names differ", "The Federation of State Medical Boards has Renata Kessler. This file is for Renata Kessler-Boyd. Confirm they are the same.", "kessler", "discipline", nothing],
    ["Names differ", "The National Practitioner Data Bank has another name. Open the result to compare it with Renata Kessler-Boyd.", "kessler", "claims_history", (file) => answerTo(file, "claims_history", { name: "Bob Stranger" })],
    ["The applicant reports discipline that no board shows", `${FORM}Yes" The Federation of State Medical Boards has nothing. Ask what happened, and where.`, "fenwick", "discipline", yes("discipline_disclosed")],
    ["The applicant reports a limit on doing the work", 'The application says: "3.6 Is there anything that limits your ability to do this work safely, with or without accommodation?  Yes" What they wrote about it is on the form.', "fenwick", "application", yes("work_limits")],
    ["The applicant reports a felony conviction", 'The application says: "3.5 Have you ever been convicted of a felony?  Yes" What they wrote about it is on the form.', "fenwick", "application", yes("felony")],
    ["Malpractice cover is below the plan's minimum", "The document shows $100,000 per claim and $3,000,000 a year.", "fenwick", "malpractice_cover:riverside", (file) => says(file, "per_claim", "$100,000", "Each claim: $100,000")],
    ["State license: numbers differ", "The document says OK-DEMO-20417. The Oklahoma Medical Board says WRONG-1.", "fenwick", "license:riverside", (file) => answerTo(file, "license", { number: "WRONG-1" })],
    ["State license has expired", "The Oklahoma Medical Board shows it ended Jan 1, 2020. If it was renewed, ask again.", "fenwick", "license:riverside", (file) => answerTo(file, "license", { expires: "2020-01-01" })],
    ["Federal tort cover instead of a policy", "Green Country Tribal Health Clinic relies on the Federal Tort Claims Act. It covers employees for work inside the program's federal contract. The plan has to accept it in place of a policy.", "arden", "malpractice_cover:tribal", nothing],
    ["The letter is from another employer", "It covers work at Some Other Clinic. This line is about Green Country Tribal Health Clinic.", "arden", "malpractice_cover:tribal", (file) => says(file, "covered_employer", "Some Other Clinic", "Employer: Some Other Clinic")],
    ["Accreditation has lapsed", 'Accredited until September 30, 2026. The renewal was not completed. A government survey finished Jun 11, 2025, inside the 36-month limit. It says: "No deficiencies were cited."', "redbud", "accreditation", nothing],
    ["Owners differ", "Harold Quill is on the form with 30%, and not in the profile. Carol Winslow is in the profile and not on the form. Everyone on either list is checked against the exclusion list.", "redbud", "facility_application", (file) => says(file, "owner", "Harold Quill, 30%", "Harold Quill, 30%")],
  ];
  it.each(STORED)("%s", (title, detail, id, lineId, change) => {
    const file = files()[id];
    change(file);
    const before = line(file, lineId);
    // Every way to be stored starts with the evidence that was there.
    const evidence = { documents: [...before.documents, ...before.letters].map((d) => d.id), readings: before.readings.map((r) => [r.id, r.field, r.value]), answer: before.check ? [before.check.outcome, before.check.answer] : null };
    const [found, ...more] = before.findings.filter((f) => f.fingerprint === fingerprintOf([evidence, f.kind, detail]));
    expect([found?.kind, more.length]).toEqual([expect.any(String), 0]);

    file.requests = [{ id: "asked", requirementId: before.requirement.id, target: before.target, message: "Please explain.", sentBy: "nora", sentOn: DEMO_DATE, dueOn: DEMO_DATE, about: [`${lineId}/${found.kind}/${title}`] }];
    expect(awaitedOn(file, line(file, lineId))?.id).toBe("asked");

    file.resolutions.push({ id: "stored", findingId: found.id, fingerprint: found.fingerprint, outcome: found.settledBy[0], reason: "Looked at with the source.", identityCheck: null, resolvedBy: "ike", resolvedOn: DEMO_DATE });
    expect(line(file, lineId).findings.find((f) => f.id === found.id)!.resolution?.id).toBe("stored");
    expect(awaitedOn(file, line(file, lineId))).toBeNull();
  });
});

describe("several problems on one line", () => {
  it("raises all of them, so settling one cannot hide another", () => {
    const { fenwick } = files();
    answerTo(fenwick, "license", { status: "On probation", expires: "2020-01-01", number: "WRONG-1", name: "Bob Stranger" });
    expect(kinds(fenwick, "license:riverside")).toEqual(["board_action", "mismatch", "mismatch", "not_in_effect"]);
    const ids = line(fenwick, "license:riverside").findings.map((f) => f.id);
    expect(new Set(ids).size).toBe(4);
  });

  it("makes one problem of each person on a list, and clearing one leaves the other", () => {
    const { calloway } = files();
    const [first] = calloway.checks.find((c) => c.requirementId === "exclusion")!.answer!.matches!;
    answerTo(calloway, "exclusion", { matches: [first, { name: "James Calloway", birthDate: "1978-09-05", text: "Listed in Oklahoma, born 1978." }] });
    const [one, two] = line(calloway, "exclusion").findings;
    expect(two.detail).toContain("born 1978");
    expect(two.id).toMatch(/\/possible_match$/); // The database knows a name match by this ending.
    calloway.resolutions.push({ id: "r", findingId: one.id, fingerprint: one.fingerprint, outcome: "not_the_same_person", reason: "Born 1961, ours 1978.", identityCheck: "OIG page.", resolvedBy: "ike", resolvedOn: DEMO_DATE });
    expect(line(calloway, "exclusion").state).toBe("settle");
    expect(at(calloway).stage).toBe("working");
  });

  it("raises every board action", () => {
    const { kessler } = files();
    const [first] = kessler.checks.find((c) => c.requirementId === "discipline")!.answer!.actions!;
    answerTo(kessler, "discipline", { actions: [first, { on: "2024-02-02", text: "Oklahoma, fine for late records." }] });
    expect(line(kessler, "discipline").findings.filter((f) => f.kind === "board_action").map((f) => f.detail)).toEqual([expect.stringContaining("Texas"), expect.stringContaining("Oklahoma, fine")]);
  });

  it("says how many reports the Data Bank has, and nothing about them", () => {
    const { kessler } = files();
    answerTo(kessler, "claims_history", { actions: [{ on: "2019-09-20", text: "one" }, { on: "2021-01-01", text: "two" }] });
    const [finding] = line(kessler, "claims_history").findings;
    expect(finding.title).toBe("2 Data Bank reports");
    expect(finding.storedAs).toBe("2 reports in the Data Bank"); // An answer given under the first name still counts.
    expect(JSON.stringify(finding)).not.toMatch(/2019|2021|one"|two"/);
  });

  it("raises everything wrong with an insurance certificate", () => {
    const { fenwick } = files();
    says(fenwick, "policy_expires", "2020-07-01", "Policy period: 07/01/2019 to 07/01/2020");
    says(fenwick, "per_claim", "$100,000", "Each claim: $100,000");
    reading(fenwick, "insured_name").value = "Bob Stranger, MD";
    expect(kinds(fenwick, "malpractice_cover:riverside")).toEqual(["expired", "low_cover", "mismatch"]);
  });
});

describe("a license that is not in effect", () => {
  it.each([{ status: "Suspended" }, { expires: "2026-12-27" }, { status: "On probation", expires: "2026-12-27" }])("rules out approval once a person has looked: %o", (change) => {
    const { fenwick } = files();
    answerTo(fenwick, "license", change);
    expect(at(fenwick).barred).toEqual([]);
    settle(fenwick, "license:riverside");
    expect(at(fenwick)).toMatchObject({ stage: "ready", route: "committee" });
    expect(at(fenwick).barred.join(" ")).toMatch(/State license/);
  });
  it("does not rule anyone out over a record that may be someone else's", () => {
    const { fenwick } = files();
    answerTo(fenwick, "license", { status: "Suspended", name: "Bob Stranger" });
    settle(fenwick, "license:riverside", (kind) => kind === "not_in_effect");
    expect(at(fenwick)).toMatchObject({ barred: [], stage: "working" });
  });
});

describe("what the applicant wrote", () => {
  const WRONG: Record<string, string[]> = {
    date: ["June 30, 2027", "07/01/2027", "2027-13-45", "2027-02-30", "2027", "soon"],
    yes_no: ["maybe", "see letter", "n/a"],
    money: ["one million", "$1 million", "plenty"],
  };
  const typeOf = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? "date" : /^(yes|no)$/.test(value) ? "yes_no" : /^\$/.test(value) ? "money" : null);

  it("is read again by a person when the rules cannot use it, in every field that has a format", () => {
    const seen = new Set<string>();
    for (const id of Object.keys(files())) {
      for (const [i, { value, field, documentId }] of files()[id].readings.entries()) {
        const type = typeOf(value);
        if (!type) continue;
        for (const wrong of WRONG[type]) {
          const file = files()[id];
          file.readings[i].value = wrong; // still marked as grounded: the words may well be on the page
          const states = at(file).lines.filter((l) => l.documents.some((d) => d.id === documentId) && l.readings.some((r) => r.field === field)).map((l) => l.state);
          if (states.length === 0) continue; // a document no line relies on
          expect(states, `${id} ${field} ${wrong}`).toContain("read");
          seen.add(field);
        }
      }
    }
    expect([...seen].sort()).toEqual(
      ["accreditation_expires", "agency_action", "aggregate", "attestation_date", "barred_people", "board_certified", "certificate_expires", "completed_on", "dea_expires", "discipline_disclosed", "felony", "illegal_drugs", "license_expires", "per_claim", "policy_expires", "prescribes_controlled", "privileges_lost", "registration_expires", "survey_date", "work_limits"].sort(),
    );
  });

  it.each(["prescribes_controlled", "board_certified"])("only drops a line for %s when the form really says no", (field) => {
    const needs = field === "board_certified" ? ["board_certification"] : ["dea", "state_drug_registration"];
    const has = (file: CaseFile) => needs.every((id) => at(file).lines.some((l) => l.id === id));

    const unread = files().fenwick;
    unread.readings = unread.readings.filter((r) => r.field !== field);
    expect(has(unread)).toBe(true);
    expect(line(unread, "application").state).toBe("read");

    const invented = files().fenwick;
    Object.assign(reading(invented, field), { value: "no", quote: "not on the page", grounded: false });
    expect(has(invented)).toBe(true);
    expect(line(invented, "application").state).toBe("read");

    const wrongQuestion = files().fenwick;
    Object.assign(reading(wrongQuestion, field), { value: "no", quote: "3.4 Is there anything that limits your ability to do this work safely?  No" });
    expect(has(wrongQuestion)).toBe(true);
    expect(line(wrongQuestion, "application").state).toBe("read");

    const saysNo = files().fenwick;
    says(saysNo, field, "no", reading(saysNo, field).quote.replace(/yes$/i, "No"));
    expect(at(saysNo).lines.some((l) => needs.includes(l.id))).toBe(false);
  });

  it.each([
    ["fenwick", "full_name", "application"],
    ["fenwick", "insured_name", "malpractice_cover:riverside"],
    ["redbud", "legal_name", "facility_application"],
    ["redbud", "insured_name", "facility_cover"],
    ["arden", "covered_employer", "malpractice_cover:tribal"],
  ])("is compared with the profile: %s, %s", (id, field, lineId) => {
    const file = files()[id];
    reading(file, field).value = "Bob Stranger";
    expect(kinds(file, lineId)).toContain("mismatch");
  });

  it("is not signed if the signature is dated in the future", () => {
    const { fenwick } = files();
    says(fenwick, "attestation_date", "2031-01-01", "Date signed: January 1, 2031");
    expect(line(fenwick, "application").state).toBe("ask_applicant");
  });

  it("goes to the committee when they report discipline that no board shows", () => {
    const { fenwick } = files();
    says(fenwick, "discipline_disclosed", "yes", reading(fenwick, "discipline_disclosed").quote.replace(/no$/i, "Yes"));
    expect(kinds(fenwick, "discipline")).toEqual(["disclosed"]);
    settle(fenwick, "discipline");
    expect(at(fenwick).route).toBe("committee");
  });
});

describe("owners on the signed form", () => {
  const list = (file: CaseFile, ...owners: string[]) => {
    const like = reading(file, "owner");
    file.readings = [...file.readings.filter((r) => r.field !== "owner"), ...owners.map((value, i) => ({ ...like, id: `o${i}`, value, quote: value }))];
  };

  it("are all checked, even one the profile does not have", () => {
    const { redbud } = files();
    list(redbud, "Carol Winslow, 35%", "Victor Stroud, 35%", "Harold Quill, 30%");
    expect(line(redbud, "facility_application").findings.map((f) => f.detail).join()).toMatch(/Harold Quill/);
    const added = at(redbud).lines.find((l) => l.targetName === "Harold Quill")!;
    expect(added.requirement.id).toBe("owner_exclusion");
    expect(added.state).toBe("check");
  });
  it.each([
    ["one is missing", ["Carol Winslow, 65%"]],
    ["a share changed", ["Carol Winslow, 95%", "Victor Stroud, 5%"]],
    ["the form says that nobody owns it", ["nobody"]],
    ["it names them, and also says that nobody owns it", ["Carol Winslow, 65%", "Victor Stroud, 35%", "nobody"]],
  ])("have to match the profile: %s", (_, owners) => {
    const { redbud } = files();
    list(redbud, ...owners);
    expect(kinds(redbud, "facility_application")).toEqual(["mismatch"]);
    expect(at(redbud).lines.filter((l) => l.requirement.id === "owner_exclusion").length).toBe(2);
  });
  it("may be nobody, when the profile says the same", () => {
    const { redbud } = files();
    list(redbud, "nobody");
    if (redbud.record.subject.kind === "organization") redbud.record.subject.owners = [];
    expect(kinds(redbud, "facility_application")).toEqual([]);
    expect(at(redbud).lines.filter((l) => l.requirement.id === "owner_exclusion")).toEqual([]);
  });
});
