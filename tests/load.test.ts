// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, expect, it } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { loadFileNames, loadFiles, loadSubjects } from "@/db/load";
import { evaluate } from "@/domain/evaluate";
import { evidenceHash, evidenceRecord } from "@/domain/evidence";
import type { Outcome } from "@/domain/types";
import { DEMO_DATE, PEOPLE } from "@/seed/world";
import { decide, runMonthly, settleFinding } from "@/server/commands";
import { confirmDecline } from "@/server/declines";
import { createWorkspace } from "@/server/workspace";

/**
 * One file read alone has to be the same as that file read with all the others. Commands read one and pages read all, and
 * a provider with something missing could be approved.
 */

let db: Db;
let ws: string;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  ws = await createWorkspace(db, null);
});

const DAY = `${DEMO_DATE}T15:00:00Z`;
const as = (id: string) => ({ db, workspaceId: ws, person: PEOPLE.find((p) => p.id === id)!, now: new Date(DAY) });

async function everyFileIsTheSameAlone() {
  const all = await loadFiles(db, ws);
  const subjects = await loadSubjects(db, ws);
  for (const file of all) {
    const { id } = file.record;
    expect(await loadFiles(db, ws, id), id).toStrictEqual([file]);
    const alone = await loadSubjects(db, ws, id);
    expect([...alone.keys()], id).toHaveLength(1);
    for (const [key, subject] of alone) expect(subject, id).toStrictEqual(subjects.get(key));
  }
  return all;
}

/** A file about a medical group, where the list has two names like that of one of its doctors. */
async function openGroupFile() {
  await db.query(
    "insert into credentialing.credential_case (workspace_id, id, provider_id, reason, received_on, assigned_to) values ($1, 'group-file', 'cottonwood', 'monitoring', '2026-12-20', 'nora')",
    [ws],
  );
  await db.query(
    `insert into credentialing.source_check (workspace_id, id, case_id, requirement_id, target, source, outcome, answer, checked_on, method, checked_by)
     values ($1, gen_random_uuid(), 'group-file', 'staff_exclusion', '1990000011', 'oig_exclusions', 'answered', $2::text::jsonb, $3::date, 'automatic', 'nora')`,
    [ws, JSON.stringify({ found: true, matches: [{ name: "Alice Fenwick", text: "Tulsa.", since: "2021-04-20" }, { name: "Alice Fenwick", text: "Reno.", since: "2009-05-05" }] }), DEMO_DATE],
  );
}

async function settleNext(outcome: Outcome) {
  const [file] = await loadFiles(db, ws, "group-file");
  const finding = evaluate(file, DEMO_DATE).findings.find((f) => f.id.startsWith("staff_exclusion:1990000011/") && !f.resolution)!;
  const { id: findingId, fingerprint } = finding;
  const said = { findingId, fingerprint, outcome, reason: "Compared it with what the source has.", identityCheck: "Compared the number online." };
  expect(await settleFinding(as("nora"), "group-file", said)).toMatchObject({ ok: true });
}

it("reads each file alone as it reads it among all of them, also when another file says something about the provider", async () => {
  expect((await everyFileIsTheSameAlone()).length).toBeGreaterThan(5);

  await openGroupFile();
  await everyFileIsTheSameAlone();
  await settleNext("not_the_same_person");
  await everyFileIsTheSameAlone();
  await settleNext("same_person");
  const files = await everyFileIsTheSameAlone();

  // What the group's file says about the doctor is on the doctor's own file, and the group has its people.
  const [doctor] = files.filter((file) => file.record.id === "fenwick").map((file) => file.record.subject);
  expect(doctor).toMatchObject({
    confirmed: [{ line: "exclusion", over: null }],
    namedAtWork: [{ ruledOut: [{ on: DEMO_DATE }] }],
  });
  const [group] = files.filter((file) => file.record.id === "group-file").map((file) => file.record.subject);
  expect(group.kind === "organization" && group.staff.find((one) => one.id === "1990000011")).toMatchObject({ excluded: true, confirmedOn: DEMO_DATE });

  expect(await runMonthly(as("ruth"))).toMatchObject({ ok: true });
  expect((await everyFileIsTheSameAlone()).length).toBeGreaterThan(files.length);
});

it("gives two owners with the same share the same order alone and among all", async () => {
  await db.query("delete from credentialing.owner where workspace_id = $1 and provider_id = 'cottonwood'", [ws]);
  for (const id of ["second", "third", "first"])
    await db.query("insert into credentialing.owner (workspace_id, provider_id, id, name, share) values ($1, 'cottonwood', $2, $2, 25)", [ws, id]);
  await everyFileIsTheSameAlone();
});

it("knows whom each file is about, under the name it was decided under", async () => {
  ws = await createWorkspace(db, null);
  const namesOf = async () => (await loadFiles(db, ws)).map(({ record }) => [record.id, record.subject.name]);
  expect([...(await loadFileNames(db, ws))]).toEqual(await namesOf());

  const [file] = await loadFiles(db, ws, "fenwick");
  const state = evaluate(file, DEMO_DATE);
  const signed = await decide(as("osei"), "fenwick", {
    ...{ outcome: "declined", reason: "The committee does not accept the explanation.", grounds: "conduct", reviewInMonths: null },
    ...{ votesFor: 1, votesAgainst: 4, noConflicts: true, fairnessReviewer: "lund" },
    fingerprint: evidenceHash(evidenceRecord(file, state)),
  });
  expect(signed).toMatchObject({ ok: true });
  const [{ proposedDeclines }] = await loadFiles(db, ws, "fenwick");
  expect(await confirmDecline(as("lund"), "fenwick", proposedDeclines[0].id)).toMatchObject({ ok: true });
  await db.query("update credentialing.provider set name = name || ' Jr.' where workspace_id = $1", [ws]);

  const names = await loadFileNames(db, ws);
  expect([...names]).toEqual(await namesOf());
  expect(names.get("fenwick")).toBe(file.record.subject.name);
  expect(names.get("kessler")).toMatch(/ Jr\.$/);
});

it("finds nothing for a file that is not there", async () => {
  expect(await loadFiles(db, ws, "nobody")).toEqual([]);
});
