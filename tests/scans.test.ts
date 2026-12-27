// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import { resolutionSteps } from "@/domain/remedy";
import type { Result } from "@/server/context";
import { askApplicant, sendDocument } from "@/server/commands";
import type { Answer, PageReader, Question } from "@/extraction/scan";
import type { Step } from "@/extraction/readers";
import { pageText } from "@/extraction/page-text";
import type { TextRecognition } from "@/extraction/text-recognition";

/** A page on its way into a file: who reads it, who settles what is open, what it may cost, and what is written down. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>(), headers: {} as Record<string, string> }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7", ...browser.headers }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const actions = await import("@/app/actions");
const { Paper } = await import("@/components/paper");
const { valueToReview } = await import("@/components/scans/value-to-review");
const { textOf } = await import("@/domain/page");
const { loadAudit, loadFiles } = await import("@/db/load");
const { evaluate } = await import("@/domain/evaluate");
const { default: recorded } = await import("@/extraction/scans.json");
const { DEMO_DATE, PEOPLE } = await import("@/seed/world");
const scans = await import("@/server/scans");
const { LIMITS, startOver } = await import("@/server/workspace");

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
  browser.headers = {};
  vi.unstubAllGlobals();
  await db.query("delete from credentialing.model_call");
  // One address may open only so many demos a day, and every test opens one.
  await db.query("update credentialing.workspace set opened_from = null");
  await expect(actions.openDemo()).rejects.toThrow("went to /overview");
  ws = browser.cookies.get("desk_workspace")!;
});

const as = (id: string, space = ws) => ({ db, workspaceId: space, person: PEOPLE.find((p) => p.id === id)!, now });
const nora = () => as("nora");
const ok = (result: Result) => expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
const no = (result: Result, message: RegExp) => {
  expect(result.ok).toBe(false);
  expect((result as { error: string }).error).toMatch(message);
};
const page = async (scan: string, space = ws) => (await scans.loadPages(db, space))[scan];
/** Puts a page into the file as someone sees it now. */
const fileIt = async (scan: string, who = nora()) => {
  const { readId, upTo } = await page(scan);
  return scans.fileThePage(who, scan, readId, upTo);
};
const kept = (scan: string, step: Step) => (recorded as unknown as Record<string, Record<Step, Answer>>)[scan][step];
const calls = async () => (await db.query<{ n: number }>("select count(*)::int as n from credentialing.model_call"))[0].n;
const log = async () => (await loadAudit(db, ws)).map((line) => line.summary);

/** A reader that answers what it is told to, and remembers what it was asked. */
function reader(from: string, answer: (question: Question) => Answer["said"] | Error) {
  const asked: Question[] = [];
  const it: PageReader = {
    model: `${from}-model`,
    name: from,
    from,
    price: { in: 1, out: 1 },
    ready: () => true,
    read: async (question) => {
      asked.push(question);
      const said = answer(question);
      if (said instanceof Error) throw said;
      return { said, ms: 1200, tokensIn: 900, tokensOut: 100 };
    },
  };
  return { ...it, asked };
}
const live = (scan: string) => ({ first: reader("One", () => kept(scan, "first").said), second: reader("Two", () => kept(scan, "second").said) });

/** Has the photo read twice and gives back its reading. */
async function readPhoto() {
  ok(await scans.readPage(nora(), "photo"));
  const { readId } = await page("photo");
  ok(await scans.readAgain(nora(), readId));
  return readId;
}

describe("a page the text reader can follow", () => {
  it("needs one AI, and goes into the file with every value and where it stands", async () => {
    ok(await scans.readPage(nora(), "fax"));
    const read = await page("fax");
    expect(read).toMatchObject({ next: "file", second: null, filed: false });
    expect(read.values.map((v) => v.standing)).toEqual(["seen", "seen", "seen", "seen"]);
    const before = evaluate((await loadFiles(db, ws, "marsh"))[0], DEMO_DATE);
    expect(before.lines.find((l) => l.id === "malpractice_cover:okmulgee")!.state).toBe("ask_applicant");

    ok(await fileIt("fax"));
    const [file] = await loadFiles(db, ws, "marsh");
    const line = evaluate(file, DEMO_DATE).lines.find((l) => l.id === "malpractice_cover:okmulgee")!;
    expect(line.state).toBe("review");
    expect(line.readings.map((r) => [r.field, r.value, r.readBy])).toEqual([
      ["insured_name", "Joel Marsh, NP", "ai"],
      ["per_claim", "$1,000,000", "ai"],
      ["aggregate", "$3,000,000", "ai"],
      ["policy_expires", "2027-07-01", "ai"],
    ]);
    expect(await page("fax")).toMatchObject({ filed: true, next: "done" });
    no(await fileIt("fax"), /already in the file/);
    no(await scans.readPage(nora(), "fax"), /already in the file/);
  });
  it("shows the picture itself in the file, with the words marked", async () => {
    ok(await scans.readPage(nora(), "fax"));
    ok(await fileIt("fax"));
    const [file] = await loadFiles(db, ws, "marsh");
    const document = file.documents.find((d) => d.id === "scan/fax")!;
    const html = renderToStaticMarkup(Paper({ document, readings: file.readings.filter((r) => r.documentId === document.id), typed: false }));
    expect(html).toContain("/scans/fax.jpg");
    expect(html.match(/scan-found/g)).toHaveLength(4);
  });
});

describe("a page the text reader cannot follow", () => {
  it("goes to a second AI that is not told it is the second, or what the first one said", async () => {
    const readers = live("missouri");
    ok(await scans.readPage(nora(), "missouri", { readers }));
    const read = await page("missouri");
    expect(read.next).toBe("second");
    ok(await scans.readAgain(nora(), read.readId, { readers }));
    const [first, second] = [readers.first.asked[0], readers.second.asked[0]];
    expect(Object.keys(second).sort()).toEqual(["fields", "height", "jpeg", "width"]);
    expect(second.fields).toEqual(first.fields);
    expect(JSON.stringify(second.fields)).not.toMatch(/Joan|23041/);
    expect(second.jpeg.length).toBeGreaterThan(100_000);
  });
  it("asks the second AI only for what is open", async () => {
    const readers = live("form");
    ok(await scans.readPage(nora(), "form", { readers }));
    ok(await scans.readAgain(nora(), (await page("form")).readId, { readers }));
    expect(Object.keys(readers.second.asked[0].fields)).toEqual(["legal_name", "signer_title", "signed_on"]);
  });
  it("waits for a person even when both AIs agree", async () => {
    await readPhoto();
    const read = await page("photo");
    expect(read.values.map((v) => v.standing)).toEqual(["agree", "agree"]);
    expect(read.next).toBe("person");
    no(await fileIt("photo"), /still need to be reviewed/);
  });
  it("goes into the file once a person has settled every value, under their name", async () => {
    const readId = await readPhoto();
    ok(await scans.sayWhatItSays(nora(), readId, "registration_number", { right: "first" }));
    expect((await page("photo")).next).toBe("person");
    ok(await scans.sayWhatItSays(nora(), readId, "registration_expires", { written: "10/31/2027" }));
    ok(await fileIt("photo"));
    const [file] = await loadFiles(db, ws, "marsh");
    expect(file.readings.filter((r) => r.documentId === "scan/photo").map(({ field, value, quote, readBy, reader }) => [field, value, quote, readBy, reader])).toEqual([
      ["registration_number", "OBN-DEMO-0029", "Registration: OBN-DEMO-0029", "person", "nora"],
      ["registration_expires", "2027-10-31", "Valid until: 10/31/2027", "person", "nora"],
    ]);
    expect(evaluate(file, DEMO_DATE).lines.find((l) => l.id === "state_drug_registration")!.state).toBe("check");
  });
  it("leaves a value out of the file when a person cannot find it", async () => {
    const readId = await readPhoto();
    ok(await scans.sayWhatItSays(nora(), readId, "registration_number", { right: "second" }));
    ok(await scans.sayWhatItSays(nora(), readId, "registration_expires", { absent: true }));
    expect((await page("photo")).values[1].person).toEqual({ value: null, written: "", id: "nora", by: "Nora Pell" });
    ok(await fileIt("photo"));
    const drugs = async () => evaluate((await loadFiles(db, ws, "marsh"))[0], DEMO_DATE).lines.find((l) => l.id === "state_drug_registration")!;
    expect((await drugs()).state).toBe("read");

    // Nobody can read it, so the way on is a clear copy from the applicant.
    ok(await askApplicant(nora(), "marsh", ["state_drug_registration"], "We could not read all of this. Please send a clear copy."));
    const waits = await drugs();
    expect(waits.state).toBe("with_applicant");
    expect(resolutionSteps((await loadFiles(db, ws, "marsh"))[0], waits, (id) => id).map((s) => `${s.stands}: ${s.way}`)).toEqual(["next: read", "now: ask_applicant", "next: ask_colleague"]);
    ok(await sendDocument(as("marsh"), "marsh", "state_drug_registration", null));
    expect((await drugs()).state).toBe("check");
  });
  it("lets a person change their mind until it is filed", async () => {
    const readId = await readPhoto();
    ok(await scans.sayWhatItSays(nora(), readId, "registration_expires", { absent: true }));
    ok(await scans.sayWhatItSays(as("ike"), readId, "registration_expires", { right: "first" }));
    expect((await page("photo")).values[1].person).toMatchObject({ value: "2027-10-31", by: "Ike Sandoval" });
    ok(await scans.sayWhatItSays(nora(), readId, "registration_number", { right: "first" }));
    ok(await fileIt("photo"));
    no(await scans.sayWhatItSays(nora(), readId, "registration_expires", { absent: true }), /already in the file/);
  });
  it("refuses what cannot be right", async () => {
    ok(await scans.readPage(nora(), "photo"));
    const { readId } = await page("photo");
    no(await scans.sayWhatItSays(nora(), readId, "registration_expires", { right: "first" }), /second AI model first/);
    ok(await scans.readAgain(nora(), readId));
    no(await scans.sayWhatItSays(nora(), readId, "registration_expires", { written: "October 13" }), /does not look like the expiry date. Type it exactly as it appears on the page, such as October 31, 2027\./);
    no(await scans.sayWhatItSays(nora(), readId, "registration_number", { written: "987-65-4320" }), /Social Security number/);
    no(await scans.sayWhatItSays(nora(), readId, "salary", { absent: true }), /not needed for this page/);
    no(await scans.readAgain(nora(), readId), /not need a second AI model/);
    ok(await scans.readPage(nora(), "fax"));
    no(await scans.sayWhatItSays(nora(), (await page("fax")).readId, "per_claim", { written: "$9" }), /already found this one/);
  });
  it.each([
    ["photo", "registration_expires", ["Valid until October 31, 2027", "Valid until: 10/31/2027"], "October 31, 2027", /Type the whole line, including the words before the expiry date/],
    ["fax", "policy_expires", ["Policy period 07/01/2026 to 07/01/2027", "policy period to July 1, 2027"], "07/01/2027", /Type the whole line, including the words before the end date/],
  ])("takes the whole line from a person when neither AI found the value on the %s", async (scan, field, lines, bare, asks) => {
    const readers = { first: reader("One", () => []), second: reader("Two", () => []) };
    ok(await scans.readPage(nora(), scan, { readers }));
    const { readId } = await page(scan);
    ok(await scans.readAgain(nora(), readId, { readers }));
    const value = async () => (await page(scan)).values.find((v) => v.field === field)!;
    expect((await value()).ask).toMatch(asks);
    no(await scans.sayWhatItSays(nora(), readId, field, { written: bare }), asks);
    for (const written of lines) {
      ok(await scans.sayWhatItSays(nora(), readId, field, { written }));
      expect((await value()).person?.value).toBe(scan === "photo" ? "2027-10-31" : "2027-07-01");
    }
  });
  it("takes a person's date when the AI copied the words in front of it", async () => {
    const without = kept("fax", "first").said.filter((s) => s.field !== "policy_expires");
    const until = { field: "policy_expires", value: "2027-07-01", label: "Policy period 07/01/2026 to", quote: "07/01/2028", box: null };
    const readers = { first: reader("One", () => [...without, until]), second: reader("Two", () => []) };
    ok(await scans.readPage(nora(), "fax", { readers }));
    const { readId } = await page("fax");
    ok(await scans.readAgain(nora(), readId, { readers }));
    ok(await scans.sayWhatItSays(nora(), readId, "policy_expires", { written: "07/01/2027" }));
    ok(await fileIt("fax"));
    const [file] = await loadFiles(db, ws, "marsh");
    expect(file.readings.find((r) => r.documentId === "scan/fax" && r.field === "policy_expires")).toMatchObject({ value: "2027-07-01", quote: "Policy period 07/01/2026 to 07/01/2027", readBy: "person" });
  });
  it("does not go on with a page that has changed since someone looked", async () => {
    const old = await readPhoto();
    const { upTo } = await page("photo");
    ok(await scans.sayWhatItSays(nora(), old, "registration_number", { right: "first" }));
    ok(await scans.sayWhatItSays(nora(), old, "registration_expires", { right: "first" }));
    no(await scans.fileThePage(as("ike"), "photo", old, upTo), /has changed since you opened it/);
    const settled = (await page("photo")).upTo;
    ok(await scans.readPage(as("ike"), "photo"));
    no(await scans.fileThePage(nora(), "photo", old, settled), /has changed since you opened it/);
    no(await scans.sayWhatItSays(nora(), old, "registration_number", { right: "first" }), /has changed since you opened it/);
    no(await scans.readAgain(nora(), old), /has changed since you opened it/);
    no(await scans.fileThePage(nora(), "fax", old, settled), /has changed since you opened it/);
  });
  it("cannot bring in a reader that did not answer", async () => {
    const readers = { ...live("missouri"), first: reader("One", () => []) };
    ok(await scans.readPage(nora(), "missouri", { readers }));
    const { readId } = await page("missouri");
    ok(await scans.readAgain(nora(), readId, { readers }));
    no(await scans.sayWhatItSays(nora(), readId, "holder", { right: "first" }), /did not find it/);
  });
});

describe("when an AI cannot be asked", () => {
  it("shows the earlier answer and says so, on the page and in the log", async () => {
    const readers = { first: reader("One", () => new Error("overloaded")), second: reader("Two", () => []) };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    ok(await scans.readPage(nora(), "fax", { readers }));
    quiet.mockRestore();
    expect((await page("fax")).first).toMatchObject({ how: "recorded", name: "Claude Haiku 5.5", from: "Anthropic" });
    expect((await log())[0]).toMatch(/\(a recorded result\)/);
  });
  it("says live only for an answer that is", async () => {
    ok(await scans.readPage(nora(), "fax", { readers: live("fax") }));
    expect((await page("fax")).first).toMatchObject({ how: "live", seconds: 1.2 });
    expect((await log())[0]).not.toMatch(/recorded/);
  });
  it("does not take an answer to something nobody asked", async () => {
    const readers = { ...live("fax"), first: reader("One", () => [...kept("fax", "first").said, { field: "salary", value: "1", label: "", quote: "1", box: null }]) };
    ok(await scans.readPage(nora(), "fax", { readers }));
    const [{ said }] = await db.query<{ said: Answer["said"] }>("select said from credentialing.page_answer where workspace_id = $1", [ws]);
    expect(said.map((s) => s.field)).not.toContain("salary");
  });
});

describe("text recognition", () => {
  /** The saved words of the fax, but the policy number has other digits than the AI read. */
  const other: TextRecognition = async () => pageText("fax").map((line) => line.map(([word, ...box]) => [word.replace(/\d/g, "7"), ...box]));
  const same: TextRecognition = async () => pageText("fax");
  const values = async () => (await page("fax")).values.map((v) => v.standing);

  it("runs live, and the page and the log say so", async () => {
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: same }));
    expect((await page("fax")).text).toEqual({ how: "live", seconds: expect.any(Number) });
    expect((await loadAudit(db, ws))[0]).toMatchObject({ summary: expect.stringMatching(/It copied 4 values\. The text recognition tool found 4 of them on the page\.$/), detail: { textRecognition: "live" } });
  });
  it("gets the picture of this page and its size", async () => {
    const asked = vi.fn<TextRecognition>(same);
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: asked }));
    const [jpeg, size] = asked.mock.calls[0];
    expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(size).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
  });
  it("decides with the words it found this time, also in the file", async () => {
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: same }));
    expect(new Set(await values())).toEqual(new Set(["seen"]));
    ok(await fileIt("fax"));
    const [{ body }] = await db.query<{ body: string }>("select body from credentialing.document where workspace_id = $1 and id like 'scan/%'", [ws]);
    expect(body).toBe(textOf(pageText("fax")));
  });
  it("does not confirm a value from the saved words if it read something else this time", async () => {
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: other }));
    expect(await values()).toContain("one");
    expect((await log())[0]).not.toContain("found 4 of them");
  });
  it("uses the saved words when it fails, and says so", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: async () => Promise.reject(new Error("no memory")) }));
    expect(quiet).toHaveBeenCalledWith("Text recognition did not read the page.", "no memory");
    quiet.mockRestore();
    expect((await page("fax")).text).toEqual({ how: "recorded", seconds: null });
    expect((await loadAudit(db, ws))[0]).toMatchObject({ summary: expect.stringContaining("The text recognition tool was not available."), detail: { textRecognition: "recorded" } });
    expect(new Set(await values())).toEqual(new Set(["seen"]));
  });
  it("has its own count, so it takes nothing from what the AI may do", async () => {
    const count = (model: string, n: number) => db.query("insert into credentialing.model_call (workspace_id, model) select $1::uuid, $2 from generate_series(1, $3::int)", [ws, model, n]);
    await count("tesseract", scans.READ_LIMITS.perDesk);
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: same }));
    expect(await page("fax")).toMatchObject({ first: { how: "live" }, text: { how: "recorded" } });
    await db.query("delete from credentialing.model_call");
    await count("a-model", scans.READ_LIMITS.perDesk);
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: same }));
    expect(await page("fax")).toMatchObject({ first: { how: "recorded" }, text: { how: "live" } });
  });
  it("is the real program when a person presses the button", { timeout: 40_000 }, async () => {
    expect(await actions.readWithFirstModel("photo")).toMatchObject({ ok: true, page: { text: { how: "live" } } });
  });
  it("still shows a page that was read before it ran live", async () => {
    ok(await scans.readPage(nora(), "fax", { readers: live("fax") }));
    await db.query("alter table credentialing.page_answer disable trigger add_only");
    await db.query("delete from credentialing.page_answer where step = 'text'");
    await db.query("alter table credentialing.page_answer enable trigger add_only");
    expect((await page("fax")).text).toBeNull();
    expect(new Set(await values())).toEqual(new Set(["seen"]));
  });
});

describe("what it may cost", () => {
  const fill = (n: number, column: "workspace_id" | "opened_from" | null, value: string) =>
    db.query(`insert into credentialing.model_call (${column ? `${column}, ` : ""}model) select ${column ? `$2${column === "workspace_id" ? "::uuid" : ""}, ` : ""}'m' from generate_series(1, $1::int)`, column ? [n, value] : [n]);

  it.each([
    ["one desk", scans.READ_LIMITS.perDesk, "workspace_id"],
    ["one address in a day", scans.READ_LIMITS.perAddressADay, "opened_from"],
    ["everyone in a day", scans.READ_LIMITS.fromEveryoneADay, null],
  ] as const)("stops calling after the limit for %s, and shows the earlier answer", async (_, limit, column) => {
    const readers = live("fax");
    const outside = { readers, openedFrom: "mark" };
    await fill(limit - 1, column, column === "workspace_id" ? ws : "mark");
    ok(await scans.readPage(nora(), "fax", outside));
    expect((await page("fax")).first.how).toBe("live");
    ok(await scans.readPage(nora(), "fax", outside));
    expect((await page("fax")).first.how).toBe("recorded");
    expect(readers.first.asked).toHaveLength(1);
    expect(await calls()).toBe(limit);
  });
  it("counts a call that failed, and keeps counting after the desk is gone", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    ok(await scans.readPage(nora(), "fax", { readers: { ...live("fax"), first: reader("One", () => new Error("no")) }, openedFrom: "mark" }));
    quiet.mockRestore();
    await startOver(db, ws, null);
    expect(await db.query("select workspace_id, opened_from from credentialing.model_call")).toEqual([{ workspace_id: null, opened_from: "mark" }]);
  });
  it("does not pay for an answer that a used-up desk could not keep", async () => {
    const readers = live("fax");
    await db.query("insert into credentialing.audit_event (workspace_id, at, actor, action, summary) select $1, $2, 'nora', 'filed', 'x' from generate_series(1, $3::int)", [ws, now.toISOString(), LIMITS.changes]);
    no(await scans.readPage(nora(), "fax", { readers }), /limit of 2000 changes/);
    expect(readers.first.asked).toHaveLength(0);
    expect(await calls()).toBe(0);
  });
  it("does not pay for reading a page that is in the file already, or keep what came back too late", async () => {
    ok(await scans.readPage(nora(), "fax"));
    const { first } = live("fax");
    const readers = { ...live("fax"), first: { ...first, read: async (question: Question) => (ok(await fileIt("fax", as("ike"))), first.read(question)) } };
    no(await scans.readPage(nora(), "fax", { readers }), /already in the file/);
    expect(first.asked).toHaveLength(1);
    const later = live("fax");
    no(await scans.readPage(nora(), "fax", { readers: later }), /already in the file/);
    expect(later.first.asked).toHaveLength(0);
    expect((await page("fax")).first.how).toBe("recorded");
  });
  it("is not called, or counted, without a way in", async () => {
    ok(await scans.readPage(nora(), "fax"));
    expect(await calls()).toBe(0);
  });
});

describe("who may, and what stays", () => {
  it("is for a coordinator, and a refusal is in the log for compliance", async () => {
    const readId = await readPhoto();
    for (const who of ["ruth", "brandt", "osei", "tessa", "marsh"]) {
      no(await scans.readPage(as(who), "fax"), /Your role does not have permission/);
      no(await scans.readAgain(as(who), readId), /Your role does not have permission/);
      no(await scans.sayWhatItSays(as(who), readId, "registration_number", { right: "first" }), /Your role does not have permission/);
      no(await scans.fileThePage(as(who), "photo", readId, 1), /Your role does not have permission/);
      no(await scans.fileThePage(as(who), "missouri", readId, 1), /Your role does not have permission/);
    }
    const refused = await db.query<{ n: number }>("select count(*)::int as n from credentialing.access_event where workspace_id = $1 and what = 'refused'", [ws]);
    expect(refused[0].n).toBe(25);
  });
  it("reads only the pages of the demo", async () => {
    for (const other of ["../../package.json", "fax.jpg", "", "constructor"]) no(await scans.readPage(nora(), other), /page was not found/);
  });
  it("keeps desks apart", async () => {
    const readId = await readPhoto();
    browser.cookies.clear();
    await expect(actions.openDemo()).rejects.toThrow("went to /overview");
    const other = browser.cookies.get("desk_workspace")!;
    expect(await page("photo", other)).toBeUndefined();
    no(await scans.readAgain(as("nora", other), readId), /has changed/);
    no(await scans.sayWhatItSays(as("nora", other), readId, "registration_number", { right: "first" }), /has changed/);
    no(await scans.fileThePage(as("nora", other), "photo", readId, 1), /has changed/);
  });
  it("writes down every step", async () => {
    const readId = await readPhoto();
    ok(await scans.sayWhatItSays(nora(), readId, "registration_number", { right: "first" }));
    ok(await scans.sayWhatItSays(nora(), readId, "registration_expires", { absent: true }));
    ok(await fileIt("photo"));
    const [file, absent, said, second, first] = await loadAudit(db, ws);
    expect([file.summary, absent.summary, said.summary, second.summary, first.summary]).toEqual([
      'Added the page "Drug registration, photographed on a desk" to the file. The AI read 0 values, and a person read 1. One value could not be read.',
      'Reviewed "Drug registration, photographed on a desk" and could not find or read the expiry date.',
      'Reviewed "Drug registration, photographed on a desk": the registration number is OBN-DEMO-0029.',
      'Had a second AI read 2 values on "Drug registration, photographed on a desk" (a recorded result). The two agree on 2.',
      'Had the AI read the page "Drug registration, photographed on a desk" (a recorded result). It copied 2 values. The text recognition tool was not available. The app found 0 of them in the words that the tool found on this page earlier.',
    ]);
  });
  it("lets nobody change an answer, or give the same one twice", async () => {
    const readId = await readPhoto();
    await expect(db.query("update credentialing.page_answer set how = 'live' where read_id = $1::uuid", [readId])).rejects.toThrow();
    await expect(db.query("truncate credentialing.page_answer")).rejects.toThrow();
    await expect(
      db.query("insert into credentialing.page_answer (workspace_id, read_id, scan, step, reader, how, said, at) select workspace_id, read_id, scan, step, reader, how, said, at from credentialing.page_answer where read_id = $1::uuid and step = 'second'", [readId]),
    ).rejects.toThrow();
  });
});

describe("the page itself", () => {
  const show = async () => {
    const { default: ScansPage } = await import("@/app/(desk)/scans/page");
    return renderToStaticMarkup((await ScansPage()) as ReactNode).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
  };

  it("takes one step after the other from the browser", async () => {
    const first = await actions.readWithFirstModel("photo");
    expect(first).toMatchObject({ ok: true, page: { scan: "photo", next: "second" } });
    const { readId } = (first as { page: { readId: string } }).page;
    expect(await actions.putInFile("photo", readId, 1)).toMatchObject({ ok: false, page: { scan: "photo", next: "second" } });
    expect(await actions.askSecondReader("photo", readId)).toMatchObject({ ok: true, page: { next: "person" } });
    expect(await actions.confirmValue({ scan: "photo", readId, field: "registration_number", right: "first" })).toMatchObject({ ok: true });
    expect(await actions.confirmValue({ scan: "photo", readId, field: "registration_expires", written: "October 31, 2027" })).toMatchObject({ ok: true, page: { next: "file" } });
    expect(await actions.putInFile("photo", readId, (await page("photo")).upTo)).toMatchObject({ ok: true, page: { filed: true } });
  });
  it("keeps what is on a page from people who cannot open it", async () => {
    await actions.readWithFirstModel("photo");
    const { readId } = await page("photo");
    for (const who of ["marsh", "tessa"]) {
      browser.cookies.set("desk_person", who);
      for (const answer of [actions.readWithFirstModel("photo"), actions.askSecondReader("photo", readId), actions.putInFile("photo", readId, 1)]) expect(await answer).toEqual({ ok: false, error: "Your role does not have permission to do this." });
    }
    browser.cookies.set("desk_person", "ruth");
    expect(await actions.readWithFirstModel("photo")).toMatchObject({ ok: false, page: { scan: "photo" } });
  });
  it("refuses a request that was tampered with", async () => {
    const odd = { toString: () => "fax" } as unknown as string;
    for (const answer of [actions.readWithFirstModel(odd), actions.askSecondReader("fax", "1 or 1"), actions.putInFile("fax", "x", 1), actions.putInFile("fax", crypto.randomUUID(), "1" as never), actions.confirmValue(null as never), actions.confirmValue({ scan: "fax", readId: "x", field: "y" })])
      expect(await answer).toMatchObject({ ok: false });
  });
  it("signs in to the second reader with what this request brought, and keeps none of it", async () => {
    await actions.readWithFirstModel("photo");
    const { readId } = await page("photo");
    const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"readings": []}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })));
    vi.stubGlobal("fetch", sent);
    browser.headers = { "x-vercel-oidc-token": "short-lived" };
    expect(await actions.askSecondReader("photo", readId)).toMatchObject({ ok: true, page: { second: { how: "live" } } });
    expect(new Headers(sent.mock.calls[0][1].headers).get("authorization")).toBe("Bearer short-lived");
    expect(JSON.stringify(await db.query("select * from credentialing.page_answer")) + JSON.stringify(await db.query("select * from credentialing.model_call"))).not.toContain("short-lived");
    const [{ opened_from }] = await db.query<{ opened_from: string }>("select opened_from from credentialing.model_call");
    expect(opened_from).toBeTruthy();
    expect(opened_from).not.toContain("203.0.113.7");
  });
  it("offers every page, and says who made the real ones", async () => {
    const html = await show();
    for (const title of ["Insurance certificate, by fax", "Medical license from 1945", "Pharmacy certificate from 1897"]) expect(html).toContain(title);
    expect(html).toContain("Read this page");
    expect(html).toContain("Created for this demo.");
  });
  it("asks about the license number first, and then goes from the top", async () => {
    await actions.readWithFirstModel("copy");
    const { readId } = await page("copy");
    await actions.askSecondReader("copy", readId);
    // The page opens with its first sample, so this one is shown on its own.
    const { default: ScansPage } = await import("@/app/(desk)/scans/page");
    const asked = async () => {
      const reader = (await ScansPage()).props.children.at(-1) as ReactElement<{ samples: { id: string }[] }>;
      const html = renderToStaticMarkup(cloneElement(reader, { samples: reader.props.samples.filter((s) => s.id === "copy") }));
      return html.split("<li ").filter((item) => item.includes("What is the value on the page?"));
    };
    expect(await asked()).toEqual([expect.stringContaining(">license number<")]);
    expect(await actions.confirmValue({ scan: "copy", readId, field: "license_number", written: "23041" })).toMatchObject({ ok: true });
    expect(await asked()).toEqual([expect.stringContaining(">name<")]);
  });
  it("lets a person review a value again that already has an answer", async () => {
    await actions.readWithFirstModel("copy");
    const { readId } = await page("copy");
    await actions.askSecondReader("copy", readId);
    await actions.confirmValue({ scan: "copy", readId, field: "license_number", written: "2304" });
    expect(valueToReview((await page("copy")).values, "license_number")).toMatchObject({ field: "license_number", person: { written: "2304" } });
    expect(await actions.confirmValue({ scan: "copy", readId, field: "license_number", written: "23041" })).toMatchObject({ ok: true });
    const { values } = await page("copy");
    expect(valueToReview(values, "license_number")?.person?.written).toBe("23041");
    // The answer counts, so the next question is about something else. A value that the text recognition tool found has no question.
    expect(valueToReview(values, null)?.field).toBe("holder");
    expect(values.filter((v) => v.standing === "seen").map((v) => valueToReview(values, v.field)?.field === v.field)).not.toContain(true);
  });
  it("says that an answer is an earlier one", async () => {
    await actions.readWithFirstModel("fax");
    expect(await show()).toContain("The AI model is not available right now, so this is a recorded result.");
  });
  it("says whether text recognition ran live", async () => {
    const line = async () => (await show()).split("<li").find((item) => item.includes("<strong>Tesseract</strong>"))!;
    ok(await scans.readPage(nora(), "fax", { readers: live("fax"), recognize: async () => pageText("fax") }));
    expect(await line()).toContain("looked for those values next to their labels on the page. It found all of them.");
    expect(await line()).toMatch(/Live\. It took \d+\.\d seconds\./);
    ok(await scans.readPage(nora(), "fax", { readers: live("fax") }));
    expect(await line()).toContain("is not available right now. The app looked for those values in the words that Tesseract found on this page earlier. It found all of them.");
    expect(await line()).not.toContain("Live.");
  });
  it("shows everyone on the staff the pages, and only a coordinator the way to have one read", async () => {
    browser.cookies.set("desk_person", "ruth");
    const html = await show();
    expect(html).not.toContain("Read this page");
    expect(html).toContain("Switch to Nora Pell");
    browser.cookies.set("desk_person", "tessa");
    await expect(show()).rejects.toThrow("went to /invitations");
    browser.cookies.set("desk_person", "marsh");
    await expect(show()).rejects.toThrow("went to /cases/marsh");
  });
});
