// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { loadAudit, loadFiles, loadPeople } from "@/db/load";
import { ORGANIZATION_STATEMENT, SAMPLE_ORGANIZATIONS, sampleAnswers, sampleOrganization } from "@/domain/application";
import { evaluate } from "@/domain/evaluate";
import { addTo, chooseApplicant, fillInSample, loadDraft } from "@/server/applications";
import { runChecks } from "@/server/commands";
import { NOW, REAL, TODAY, applicant, here, openForApplicants, organization, person, someone, sql } from "./support/applicants";

/** A hospital, a clinic or an agency that applies by itself: what the registry fills in, who signs, and what arrives. */

openForApplicants();

const WREN = sampleOrganization();
const officer = async () => {
  const dana = await someone();
  await chooseApplicant(here.site.db, dana.id, "organization", NOW);
  return dana;
};
const fill = async (change: Parameters<Awaited<ReturnType<typeof someone>>["save"]>[] = []) => {
  const dana = await someone();
  await fillInSample(here.site.db, dana.id, NOW, "organization");
  for (const [step, typed] of change) expect(await dana.save(step, typed)).toMatchObject({ ok: true });
  return dana;
};

describe("the number of an organization", () => {
  it("fills in the legal name and what it is", async () => {
    here.registry = () => organization();
    const dana = await officer();
    expect(await dana.save("number", { orgNpi: REAL })).toEqual({ ok: true, next: "organization" });
    expect(await dana.draft()).toMatchObject({ orgNpi: REAL, orgName: "Red Bed Plains Hospital LLC", orgType: "Hospital", npi: "", name: "" });
  });

  it.each([
    ["282NC0060X", "Hospital"],
    ["251E00000X", "Home health agency"],
    ["314000000X", "Skilled nursing facility"],
    ["261QA1903X", "Surgery center"],
    ["251G00000X", "Hospice"],
    ["261QE0700X", ""], // a dialysis center cannot apply here yet, so nothing is chosen for it
    ["333600000X", ""],
    ["", ""],
  ])("knows the code %j as %j", async (code, type) => {
    here.registry = () => organization({ taxonomies: [{ code, desc: "Something", primary: true }] });
    const dana = await officer();
    await dana.save("number", { orgNpi: REAL });
    expect((await dana.draft()).orgType).toBe(type);
  });

  it("is not the number of a person, and the other way round", async () => {
    here.registry = () => person();
    const dana = await officer();
    expect(await dana.save("number", { orgNpi: REAL })).toMatchObject({ ok: false, problems: [{ field: "orgNpi", text: expect.stringContaining("belongs to a person") }] });
    here.registry = () => organization();
    await chooseApplicant(here.site.db, dana.id, "person", NOW);
    expect(await dana.save("npi", { npi: REAL })).toMatchObject({ ok: false, problems: [{ field: "npi", text: expect.stringContaining("belongs to an organization") }] });
    expect(await dana.draft()).toMatchObject({ npi: "", orgNpi: "" });
  });

  it("can be typed when the registry is down, and is asked again later", async () => {
    here.registry = () => new Response("down", { status: 503 });
    const dana = await officer();
    expect(await dana.save("number", { orgNpi: REAL })).toEqual({ ok: true, next: "organization" });
    expect((await loadDraft(here.site.db, dana.id)).registry).toEqual({ npi: REAL, askedOn: TODAY, outcome: "down", answer: null });
  });

  it("does not lend its answer to the other applicant", async () => {
    here.registry = () => organization();
    const dana = await officer();
    await dana.save("number", { orgNpi: REAL });
    const registry = async () => (await loadDraft(here.site.db, dana.id)).registry;
    expect(await registry()).toMatchObject({ outcome: "answered" });
    await chooseApplicant(here.site.db, dana.id, "person", NOW);
    expect(await registry()).toBeNull();
  });

  it("belongs to one application, whoever sends it", async () => {
    const dana = await fill();
    expect(await dana.sign()).toMatchObject({ ok: true });
    await chooseApplicant(here.site.db, dana.id, "organization", NOW);
    expect(await dana.save("number", { orgNpi: WREN.orgNpi })).toMatchObject({ ok: false, problems: [{ text: expect.stringContaining("already sent") }] });
    // The next made-up one is another organization, so somebody can show it twice.
    await fillInSample(here.site.db, dana.id, NOW, "organization");
    expect((await dana.draft()).orgNpi).toBe(SAMPLE_ORGANIZATIONS[1].orgNpi);
  });
});

describe("whoever signs for it", () => {
  it("signs with their own name, and not with that of the organization", async () => {
    const dana = await fill();
    for (const typedName of [WREN.orgName, "", "Somebody Else"]) {
      expect(await dana.sign({ typedName }), typedName).toMatchObject({ ok: false, error: "Type your name as it appears on the application: Marian Oakes." });
    }
    expect(await dana.sign({ typedName: "marian oakes" })).toMatchObject({ ok: true });
    expect(await dana.signed()).toMatchObject([{ about: WREN.orgName, organization: true, typedName: "marian oakes", statement: `${ORGANIZATION_STATEMENT.says} ${ORGANIZATION_STATEMENT.agrees}`, intact: true }]);
  });

  it("is refused while a part is open", async () => {
    const dana = await fill();
    await sql("update credentialing.application_draft set answers = answers - 'barred' where account_id = $1", [dana.id]);
    expect(await dana.sign()).toMatchObject({ ok: false, error: "One question is still open: Convictions and exclusions." });
  });

  it("is the applicant on the file, and in its log", async () => {
    const { workspaceId, caseId, people } = await applicant("organization");
    expect(people.find((one) => one.id === caseId)).toMatchObject({ name: "Marian Oakes", role: "applicant", caseId });
    expect(await loadAudit(here.site.db, workspaceId, caseId)).toMatchObject([{ actor: caseId, action: "received", summary: "Signed the application and sent it." }]);
  });
});

describe("the file that arrives", () => {
  it("is about the organization, with its places and owners, and says what they said", async () => {
    const dana = await fill();
    await dana.sign();
    await fillInSample(here.site.db, dana.id, NOW, "organization");
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const files = await loadFiles(here.site.db, workspaceId);
    const about = (name: string) => files.find((file) => file.record.subject.name === name)!;
    expect(about(WREN.orgName).record).toMatchObject({
      reason: "initial", receivedOn: TODAY, assignedTo: "ike",
      subject: { kind: "organization", npi: WREN.orgNpi, facilityType: "Hospital", owners: [], staff: [], locations: [{ name: "Wren Hollow main hospital", city: "Shawnee", state: "OK" }, { name: "Wren Hollow outpatient surgery", city: "Tecumseh" }] },
    });
    expect(about("Ashgrove Home Health").record.subject).toMatchObject({ facilityType: "Home health agency", owners: [{ name: "Delia Farrow", share: 60 }, { name: "Prairie Lantern Holdings LLC", share: 40 }] });
    for (const { record, readings } of files) for (const reading of readings) expect(reading, reading.field).toMatchObject({ grounded: true, readBy: "person", reader: record.id });
  });

  it("has nothing left to read, and asks for the papers of every place", async () => {
    const { file } = await applicant("organization");
    const { lines } = evaluate(file, TODAY);
    expect(lines.map((line) => line.state)).not.toContain("read");
    expect(lines.filter((line) => line.state === "ask_applicant").map((line) => line.id.split(":")[0])).toEqual(["facility_license", "facility_license", "medicare_agreement", "accreditation", "facility_cover"]);
  });

  it("sends what an agency has done to the committee, in their own words", async () => {
    const { file } = await applicant("organization");
    const state = evaluate(file, TODAY);
    expect(state.findings.filter((f) => f.kind === "declared")).toMatchObject([{ title: "The applicant reports action by an agency or an accreditor", settledBy: ["for_committee"] }]);
    expect(state.route).toBe("committee");
    expect(file.documents[0].body).toContain("fined us $1,500 for late fire drills");
  });

  it("raises each yes on its own", async () => {
    const dana = await fill([["barred", { barred: "yes", barredNote: "Our first owner was convicted of false billing in 2003." }]]);
    await dana.sign();
    const [{ workspaceId }] = await dana.signed();
    const { findings } = evaluate((await loadFiles(here.site.db, workspaceId))[0], TODAY);
    expect(findings.filter((f) => f.kind === "declared").map((f) => f.title)).toEqual(["The applicant reports action by an agency or an accreditor", "The applicant reports a conviction, or a ban from a federal program"]);
  });

  it("looks up every owner it names, and nobody when it says that nobody owns it", async () => {
    const owners = async (dana: Awaited<ReturnType<typeof someone>>) => {
      await dana.sign();
      const [{ workspaceId, caseId }] = await dana.signed();
      return evaluate((await loadFiles(here.site.db, workspaceId, caseId))[0], TODAY).lines.filter((line) => line.requirement.id === "owner_exclusion").map((line) => line.targetName);
    };
    expect(await owners(await fill())).toEqual([]);
    const other = await fill();
    await addTo(here.site.db, other.id, "owners", { name: "Victor Stroud", share: "40" }, NOW);
    expect(await owners(other)).toEqual(["Victor Stroud"]);
  });
});

describe("asking sources about it", () => {
  it("gets simulated answers for a made-up one, on every line that needs no paper", async () => {
    const { as, caseId, workspaceId } = await applicant("organization");
    expect(await runChecks(as("ike"), caseId, null)).toMatchObject({ ok: true });
    const [file] = await loadFiles(here.site.db, workspaceId, caseId);
    expect(file.checks.map((c) => c.requirementId).sort()).toEqual(["facility_exclusion", "facility_identity", "facility_preclusion"]);
    expect(here.asked).toEqual([]);
  });

  /** Applied with a number that can be real, while the registry gave this reply. */
  async function real(reply: typeof here.registry) {
    here.registry = reply;
    const dana = await fill();
    await dana.save("number", { orgNpi: REAL });
    await dana.sign();
    const [{ workspaceId, caseId }] = await dana.signed();
    const ike = (await loadPeople(here.site.db, workspaceId)).find((one) => one.id === "ike")!;
    const file = async () => (await loadFiles(here.site.db, workspaceId, caseId))[0];
    const line = async () => evaluate(await file(), TODAY).lines.find((one) => one.id === "facility_identity")!;
    return { file, line, check: (lineId: string | null) => runChecks({ db: here.site.db, workspaceId, person: ike, now: NOW }, caseId, lineId) };
  }
  const down = () => new Response("down", { status: 503 });

  it("has the registry's real answer from the start, and makes nothing up about the rest", async () => {
    const { file, line, check } = await real(() => organization());
    expect((await file()).checks).toMatchObject([{ requirementId: "facility_identity", source: "nppes", outcome: "answered", answer: { found: true, name: "Red Bed Plains Hospital LLC", number: REAL, status: "Active" } }]);
    expect((await line()).state).toBe("review");
    for (const id of [null, "facility_exclusion"]) expect(await check(id)).toMatchObject({ ok: false, error: expect.stringContaining("can belong to a real") });
    expect((await file()).checks).toHaveLength(1);
  });

  it("asks the registry again when it did not answer the first time", async () => {
    const { file, check } = await real(down);
    expect((await file()).checks).toMatchObject([{ requirementId: "facility_identity", outcome: "down", answer: null }]);
    here.registry = () => organization();
    expect(await check("facility_identity")).toMatchObject({ ok: true });
    expect((await file()).checks.at(-1)).toMatchObject({ outcome: "answered", checkedBy: "ike", answer: { name: "Red Bed Plains Hospital LLC" } });
  });

  it("says so when the number turns out to be that of a person, and not that nobody answered", async () => {
    const { file, line, check } = await real(down);
    here.registry = () => person();
    expect(await check("facility_identity")).toMatchObject({ ok: true });
    expect((await file()).checks.at(-1)).toMatchObject({ outcome: "answered", answer: { found: false } });
    expect((await line()).findings).toMatchObject([{ kind: "not_found", detail: expect.stringContaining("The registry has this number for a person.") }]);
  });
});

it("keeps both sets of answers, and sends only those of the one who applies", async () => {
  const dana = await someone();
  await fillInSample(here.site.db, dana.id, NOW);
  await chooseApplicant(here.site.db, dana.id, "organization", NOW);
  await dana.save("number", { orgNpi: WREN.orgNpi });
  await chooseApplicant(here.site.db, dana.id, "person", NOW);
  expect(await dana.draft()).toEqual({ ...sampleAnswers(TODAY), orgNpi: WREN.orgNpi });
  await dana.sign();
  const [{ document }] = await dana.signed();
  expect(document).not.toContain(WREN.orgNpi);
});

it("takes no answer to a question of the other application, whatever the browser sends", async () => {
  here.registry = () => organization();
  const other = { ok: false, problems: [{ text: "This question is not on your application. Reload the page." }] };
  const dana = await officer();
  expect(await dana.save("npi", { npi: "1990000300" })).toMatchObject(other);
  expect(await dana.save("number", { orgNpi: WREN.orgNpi })).toMatchObject({ ok: true });
  await chooseApplicant(here.site.db, dana.id, "person", NOW);
  expect(await dana.save("number", { orgNpi: WREN.orgNpi })).toMatchObject(other);
  expect(await dana.draft()).toMatchObject({ npi: "", orgNpi: WREN.orgNpi });
});
