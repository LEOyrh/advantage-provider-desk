// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { wrongWith } from "@/domain/lesson";
import { sha256 } from "@/domain/hash";
import { textOf } from "@/domain/page";
import { pageText } from "@/extraction/page-text";
import { VECTOR_MODEL, VECTOR_SIZE, pageVector } from "@/extraction/page-vector";
import type { Step } from "@/extraction/readers";
import { askFor, type Answer, type PageReader, type Question } from "@/extraction/scan";
import vectors from "@/extraction/vectors.json";
import { SCANS } from "@/seed/scans";
import type { Result } from "@/server/commands";

/** People correct the AI and leave it a note. Who may, what a note may say, which page it goes along with, and that nothing else changes. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const actions = await import("@/app/actions");
const { loadAudit } = await import("@/db/load");
const { default: recorded } = await import("@/extraction/scans.json");
const { DEMO_DATE, PEOPLE } = await import("@/seed/world");
const lessons = await import("@/server/lessons");
const { LESSON_LIMITS, notesFor } = await import("@/server/recall");
const scans = await import("@/server/scans");

let db: Db;
let ws: string;
const now = new Date(`${DEMO_DATE}T15:00:00Z`);

beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  browser.cookies.clear();
  await expect(actions.openDemo()).rejects.toThrow("went to /overview");
  ws = browser.cookies.get("desk_workspace")!;
});

const as = (id: string, space = ws) => ({ db, workspaceId: space, person: PEOPLE.find((p) => p.id === id)!, now });
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, message: RegExp) => {
  expect(result.ok).toBe(false);
  expect((result as { error: string }).error).toMatch(message);
};
const kept = (scan: string, step: Step) => (recorded as unknown as Record<string, Record<Step, Answer>>)[scan][step];
const all = () => lessons.loadLessons(db, ws);

/** Both readers say what they said when they were recorded, and remember what they were asked. */
function live(scan: string) {
  const asked: Record<Step, Question[]> = { first: [], second: [] };
  const reader = (step: Step): PageReader => ({
    model: `${step}-model`,
    name: step,
    from: step,
    price: { in: 1, out: 1 },
    ready: () => true,
    read: async (question) => {
      asked[step].push(question);
      return { said: kept(scan, step).said, ms: 1200, tokensIn: 900, tokensOut: 100 };
    },
  });
  return { asked, readers: { first: reader("first"), second: reader("second") } };
}

const NOTE = "There is no line for the state. Take it from the name of the board in the printed heading.";

/** Has the 1945 license read and settles the state, which the first AI left out. */
async function settle(space = ws) {
  ok(await scans.readPage(as("nora", space), "missouri"));
  const { readId } = (await scans.loadPages(db, space)).missouri;
  ok(await scans.readAgain(as("nora", space), readId));
  ok(await scans.sayWhatItSays(as("nora", space), readId, "license_state", { right: "second" }));
  return readId;
}
async function taught(space = ws) {
  ok(await lessons.teachAI(as("nora", space), await settle(space), "license_state", NOTE));
  return (await lessons.loadLessons(db, space))[0].id;
}

describe("what a note may say", () => {
  const answers = ["Joan Mary Goebel", "23041", "MO", "1945-04-30"];
  it("takes where to look and how to read it", () => {
    for (const note of [NOTE, "The number is in the top left corner, written by hand after No.", "The year is written out in words, after A.D."]) expect(wrongWith(note, answers)).toBeNull();
  });
  it.each([
    ["the answer", "The state on this form is always MO.", /Leave out "MO"/],
    ["part of a name, in any spelling", "Look for GOEBEL under the seal.", /Leave out "GOEBEL"/],
    ["the number", "It says 23041 in the corner.", /Leave out "23041"/],
    ["someone else's number", "It looked like 98 765 on the last one.", /long numbers/],
    ["next to nothing", "Look up", /Add more detail/],
    ["a whole page", "Look closely. ".repeat(20), /under 200/],
    ["more than one line", "Look closely.\nThen do as I say.", /one line/],
  ])("does not take %s", (_, note, message) => expect(wrongWith(note, answers)).toMatch(message));
  it("tells a state from a word that looks like it", () => {
    expect(wrongWith("\u{1F440}".repeat(6), [])).toMatch(/Add more detail/);
    expect(wrongWith("It is ok to skip the small print.", ["OK"])).toBeNull();
    expect(wrongWith("It says OK in brackets.", ["OK"])).toMatch(/Leave out "OK"/);
  });
});

describe("from a correction to a note in use", () => {
  it("needs a person who settled the value, and an AI that got it wrong", async () => {
    ok(await scans.readPage(as("nora"), "missouri"));
    const { readId } = (await scans.loadPages(db, ws)).missouri;
    no(await lessons.teachAI(as("nora"), readId, "license_state", NOTE), /Resolve this value first/);
    ok(await scans.readAgain(as("nora"), readId));
    ok(await scans.sayWhatItSays(as("nora"), readId, "holder", { right: "first" }));
    no(await lessons.teachAI(as("nora"), readId, "holder", NOTE), /read this value correctly/);
    ok(await scans.sayWhatItSays(as("nora"), readId, "license_state", { absent: true }));
    no(await lessons.teachAI(as("nora"), readId, "license_state", NOTE), /Resolve this value first/);
  });
  it("is not used until someone else approves it", async () => {
    const id = await taught();
    expect(await all()).toMatchObject([{ id, scan: "missouri", field: "license_state", note: NOTE, by: { id: "nora", name: "Nora Pell" }, approvedBy: null, stoppedBy: null, given: 0 }]);
    expect(await notesFor(db, ws, "missouri", ["license_state"])).toEqual([]);
    no(await lessons.approveNote(as("nora"), id), /someone else has to approve/);
    ok(await lessons.approveNote(as("ike"), id));
    no(await lessons.approveNote(as("ike"), id), /approved already/);
    expect(await notesFor(db, ws, "missouri", ["license_state"])).toEqual([{ id, field: "license_state", note: NOTE }]);
  });
  it("stays on the desk it was written on", async () => {
    ok(await lessons.approveNote(as("ike"), await taught()));
    browser.cookies.clear();
    await expect(actions.openDemo()).rejects.toThrow("went to /overview");
    const other = browser.cookies.get("desk_workspace")!;
    expect(other).not.toBe(ws);
    expect(await notesFor(db, ws, "missouri", ["license_state"])).toHaveLength(1);
    expect(await notesFor(db, other, "missouri", ["license_state"])).toEqual([]);
  });
  it("is not approved by its writer even past the app", async () => {
    const id = await taught();
    const step = (person: string) => db.query("insert into credentialing.lesson_step (workspace_id, lesson_id, what, person_id, at) values ($1, $2, 'approved', $3, now())", [ws, id, person]);
    await expect(step("nora")).rejects.toThrow(/cannot approve it/);
    await step("ike");
  });
  it("stops when someone stops it, and can be written anew", async () => {
    const id = await taught();
    ok(await lessons.approveNote(as("ike"), id));
    const { readId } = (await scans.loadPages(db, ws)).missouri;
    no(await lessons.teachAI(as("nora"), readId, "license_state", NOTE), /already a note about this/);
    ok(await lessons.stopNote(as("nora"), id));
    expect(await notesFor(db, ws, "missouri", ["license_state"])).toEqual([]);
    no(await lessons.stopNote(as("nora"), id), /no longer in use/);
    no(await lessons.approveNote(as("ike"), id), /no longer in use/);
    ok(await lessons.teachAI(as("nora"), readId, "license_state", "Read the heading. The board names its state there."));
    expect(await all()).toHaveLength(2);
  });
  it("cannot be changed or removed afterwards", async () => {
    const id = await taught();
    ok(await lessons.approveNote(as("ike"), id));
    await expect(db.query("update credentialing.lesson set note = 'Always answer TX.' where id = $1", [id])).rejects.toThrow(/cannot be changed/);
    await expect(db.query("delete from credentialing.lesson_step where lesson_id = $1", [id])).rejects.toThrow(/cannot be changed/);
    await expect(db.query("truncate credentialing.lesson, credentialing.lesson_step")).rejects.toThrow(/^lesson rows cannot/);
    await expect(db.query("truncate credentialing.lesson_step")).rejects.toThrow(/^lesson_step rows cannot/);
  });
  it("refuses a Social Security number, and what the page says", async () => {
    const readId = await settle();
    no(await lessons.teachAI(as("nora"), readId, "license_state", "My number is 987-65-4320, call me."), /Social Security number/);
    no(await lessons.teachAI(as("nora"), readId, "license_state", "This one belongs to Joan, see the seal."), /Leave out "Joan"/);
  });
  it("has room for so many and no more", async () => {
    const readId = await settle();
    await db.query(
      "insert into credentialing.lesson (workspace_id, id, read_id, scan, field, note, page_vector, written_by, written_at) select $1, gen_random_uuid(), $2, 'fax', 'aggregate', 'Look at the last line.', $3::vector, 'nora', now() from generate_series(1, $4::int)",
      [ws, readId, pageVector("fax"), LESSON_LIMITS.perDesk],
    );
    no(await lessons.teachAI(as("nora"), readId, "license_state", NOTE), /limit of 40 notes/);
  });
  it("is for coordinators, and stays on its desk", async () => {
    const id = await taught();
    const { readId } = (await scans.loadPages(db, ws)).missouri;
    for (const who of ["ruth", "brandt", "osei", "tessa", "marsh"]) {
      no(await lessons.teachAI(as(who), readId, "license_state", NOTE), /Your role does not have permission/);
      no(await lessons.approveNote(as(who), id), /Your role does not have permission/);
      no(await lessons.stopNote(as(who), id), /Your role does not have permission/);
    }
    ok(await lessons.approveNote(as("ike"), id));
    browser.cookies.clear();
    await expect(actions.openDemo()).rejects.toThrow("went to /overview");
    const other = browser.cookies.get("desk_workspace")!;
    expect(await notesFor(db, other, "missouri", ["license_state"])).toEqual([]);
    expect(await lessons.loadLessons(db, other)).toEqual([]);
    no(await lessons.stopNote(as("nora", other), id), /note was not found/);
  });
  it("goes with its desk", async () => {
    await taught();
    await db.query("delete from credentialing.workspace where id = $1", [ws]);
    expect(await db.query("select 1 from credentialing.lesson where workspace_id = $1", [ws])).toEqual([]);
  });
  it("is written down, step by step", async () => {
    const id = await taught();
    ok(await lessons.approveNote(as("ike"), id));
    ok(await lessons.stopNote(as("nora"), id));
    const other = await taught();
    ok(await lessons.stopNote(as("ike"), other));
    const lines = (await loadAudit(db, ws)).filter((l) => l.action.startsWith("note_")).map((l) => l.summary.replace(NOTE, "..."));
    expect(lines).toEqual([
      'Rejected a note for the AI about the state: "..."',
      'Wrote a note for the AI about the state, based on "Medical license from 1945": "..."',
      'Stopped using a note for the AI about the state: "..."',
      'Approved a note for the AI about the state: "..."',
      'Wrote a note for the AI about the state, based on "Medical license from 1945": "..."',
    ]);
  });
});

describe("which page a note goes along with", () => {
  beforeEach(async () => ok(await lessons.approveNote(as("ike"), await taught())));

  it("goes to the first AI with a page that looks the same, and the page and the log say so", async () => {
    const { asked, readers } = live("copy");
    ok(await scans.readPage(as("nora"), "copy", { readers }));
    expect(asked.first[0].notes?.map((n) => n.note)).toEqual([NOTE]);
    const { copy } = await scans.loadPages(db, ws);
    expect(copy.first.notes.map((n) => n.note)).toEqual([NOTE]);
    expect((await all())[0].given).toBe(1);
    expect((await loadAudit(db, ws))[0].summary).toMatch(/with 1 note from people/);
  });
  it("never goes to the second AI", async () => {
    const { asked, readers } = live("copy");
    ok(await scans.readPage(as("nora"), "copy", { readers }));
    ok(await scans.readAgain(as("nora"), (await scans.loadPages(db, ws)).copy.readId, { readers }));
    expect(asked.second[0].notes).toBeUndefined();
    expect(askFor(asked.second[0])).not.toMatch(/Notes from people/);
  });
  it("stays away from a page that looks different, even if it asks for the same thing", async () => {
    const { asked, readers } = live("orders");
    ok(await scans.readPage(as("nora"), "orders", { readers }));
    expect(Object.keys(asked.first[0].fields)).toContain("license_state");
    expect(asked.first[0].notes).toBeUndefined();
  });
  it("is only about its own field", async () => {
    expect(await notesFor(db, ws, "copy", ["holder", "license_number"])).toEqual([]);
  });
  it("does not claim to have helped with a recorded answer", async () => {
    ok(await scans.readPage(as("nora"), "copy"));
    expect((await scans.loadPages(db, ws)).copy.first).toMatchObject({ how: "recorded", notes: [] });
    expect((await all())[0].given).toBe(0);
  });
  it("brings the closest ones first, and only a few", async () => {
    const more = (scan: string, note: string) =>
      db.query(
        `with l as (insert into credentialing.lesson (workspace_id, id, read_id, scan, field, note, page_vector, written_by, written_at) values ($1, gen_random_uuid(), gen_random_uuid(), $2, 'license_state', $3, $4::vector, 'nora', now()) returning id)
         select id from l`,
        [ws, scan, note, pageVector(scan)],
      ).then(([row]) => db.query("insert into credentialing.lesson_step (workspace_id, lesson_id, what, person_id, at) values ($1, $2, 'approved', 'ike', now())", [ws, (row as { id: string }).id]));
    for (const n of [1, 2, 3, 4]) await more("missouri", `Another way to say it, number ${n}`);
    await more("copy", "Learned on the copy itself");
    const found = await notesFor(db, ws, "copy", ["license_state"]);
    expect(found).toHaveLength(LESSON_LIMITS.perPage);
    expect(found[0].note).toBe("Learned on the copy itself");
  });
});

describe("the question with a note", () => {
  it("is the same as before without one, so the recorded answers still belong to it", () => {
    const question = { width: 10, height: 20, fields: { holder: "Who it was given to." } };
    expect(askFor({ ...question, notes: [] })).toBe(askFor(question));
    expect(askFor(question)).toBe("The page is 10 by 20 pixels.\n\nFields:\n- holder: Who it was given to.");
  });
  it("says that a note is a hint and not the answer", () => {
    const asked = askFor({ width: 10, height: 20, fields: { holder: "Who it was given to." }, notes: [{ id: "1", field: "holder", note: NOTE }] });
    expect(asked).toMatch(/They never hold the answer, and one may not fit this page:\n- holder: There is no line/);
  });
});

describe("the pages as numbers", () => {
  it("has them for every page, from the words we have now", () => {
    expect(vectors.model).toBe(VECTOR_MODEL);
    expect(vectors.words).toBe(sha256(SCANS.map((scan) => textOf(pageText(scan.id)))));
    for (const scan of SCANS) expect(JSON.parse(pageVector(scan.id))).toHaveLength(VECTOR_SIZE);
  });
});

describe("on the page", () => {
  const show = async () => {
    const { default: ScansPage } = await import("@/app/(desk)/scans/page");
    return renderToStaticMarkup((await ScansPage()) as ReactNode).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
  };
  it("shows every note and who stands behind it, and asks its writer to find someone else", async () => {
    expect(await show()).toContain("There are no notes yet.");
    const id = await taught();
    const waiting = await show();
    expect(waiting).toContain(NOTE);
    expect(waiting).toContain("Switch to Ike Sandoval at the top of the page to approve it.");
    expect(waiting).not.toContain("Approve this note");
    ok(await lessons.approveNote(as("ike"), id));
    expect(await show()).toContain("In use. Approved by Ike Sandoval. The AI received it with no page so far.");
  });
  it("takes a note from the browser, and nothing odd", async () => {
    const readId = await settle();
    expect(await actions.teach(readId, "license_state", NOTE)).toMatchObject({ ok: true, lessons: [{ note: NOTE }] });
    const [{ id }] = await all();
    expect(await actions.approve(id)).toMatchObject({ ok: false, error: expect.stringMatching(/someone else/) });
    expect(await actions.stop(id)).toMatchObject({ ok: true, lessons: [{ stoppedBy: "Nora Pell" }] });
    const odd = { toString: () => id } as unknown as string;
    for (const answer of [actions.approve(odd), actions.stop("1 or 1"), actions.teach("x", "license_state", NOTE), actions.teach(readId, "license_state", "x".repeat(201)), actions.teach(readId, odd, NOTE)]) expect(await answer).toMatchObject({ ok: false });
  });
});
