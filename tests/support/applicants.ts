// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { beforeAll, beforeEach, expect, vi } from "vitest";
import { loadFiles, loadPeople } from "@/db/load";
import { aboutWhom, type Applicant } from "@/domain/application";
import { fillInSample, loadDraft, loadSigned, saveStep, shownMark, sign } from "@/server/applications";
import { PASSWORD, openSite } from "./accounts";

/** People who fill in an application, on real accounts and a real database. The NPI registry is stood in for. */

export const NOW = new Date("2026-12-28T18:00:00Z");
export const TODAY = "2026-12-28";
/** The example number CMS prints in its own rules. It passes the check digit, so it counts as a real one. */
export const REAL = "1234567893";

export const person = (change: Record<string, unknown> = {}) =>
  Response.json({
    result_count: 1,
    results: [
      {
        number: REAL,
        enumeration_type: "NPI-1",
        basic: { first_name: "DANA", middle_name: "", last_name: "O'BRIEN-REED", credential: "M.D.", status: "A" },
        taxonomies: [{ desc: "Internal Medicine", primary: false }, { desc: "Family Medicine", primary: true }],
        addresses: [{ address_purpose: "MAILING", city: "DALLAS", state: "TX" }, { address_purpose: "LOCATION", city: "BROKEN ARROW", state: "OK" }],
        ...change,
      },
    ],
  });

export const organization = (change: Record<string, unknown> = {}) =>
  person({
    enumeration_type: "NPI-2",
    basic: { organization_name: "RED BED PLAINS HOSPITAL LLC", status: "A" },
    taxonomies: [{ code: "282N00000X", desc: "General Acute Care Hospital", primary: true }],
    ...change,
  });

export const here = {
  site: null as unknown as Awaited<ReturnType<typeof openSite>>,
  /** What the registry says next. */
  registry: (() => person()) as () => Response | Promise<Response>,
  asked: [] as string[],
};

async function open() {
  here.site = await openSite();
  const leaks = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string | URL, options?: RequestInit) => {
    if (!String(url).includes("npiregistry")) return leaks(url, options);
    here.asked.push(String(url));
    return here.registry();
  });
}

export function openForApplicants() {
  beforeAll(open);
  beforeEach(async () => {
    // The site stops sending mail after so many in a day. These files sign up more people than that.
    if (here.site.inbox.length > 40) await open();
    here.asked = [];
    here.registry = () => person();
  });
}

let count = 0;
/** Someone with a confirmed account, signed in. */
export async function someone() {
  const visitor = here.site.visitor();
  const email = `person-${(count += 1)}@example.com`;
  await visitor.signUp(email);
  await visitor.confirm();
  const { id, email: whose } = (await visitor.who())!;
  expect(whose).toBe(email); // without a new email, the last link would sign in the person before
  const draft = async () => (await loadDraft(here.site.db, id)).answers;
  return {
    ...visitor,
    id,
    draft,
    save: (step: Parameters<typeof saveStep>[2], typed: Parameters<typeof saveStep>[3]) => saveStep(here.site.db, id, step, typed, NOW),
    sign: async (change: Partial<Parameters<typeof sign>[1]> = {}) => {
      const answers = await draft();
      return sign(visitor.desk(), { typedName: aboutWhom(answers).signer, password: PASSWORD, agreed: true, shown: shownMark(answers), ...change }, NOW);
    },
    signed: () => loadSigned(here.site.db, id),
  };
}
/** Someone who used the made-up doctor, or the made-up hospital, and signed. */
export async function applicant(which: Applicant = "person") {
  const dana = await someone();
  await fillInSample(here.site.db, dana.id, NOW, which);
  const result = await dana.sign();
  if (!result.ok) throw new Error(result.error);
  const [{ workspaceId }] = await dana.signed();
  const [file] = await loadFiles(here.site.db, workspaceId, result.caseId);
  const people = await loadPeople(here.site.db, workspaceId);
  const as = (id: string) => ({ db: here.site.db, workspaceId, person: people.find((p) => p.id === id)!, now: NOW });
  return { ...dana, caseId: result.caseId, workspaceId, file, people, as };
}
export const sql = (text: string, params: unknown[] = []) => here.site.db.query(text, params);
