// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate, openEmbedded, type Db } from "@/db/client";
import type { FormState } from "@/app/actions";

/** A failed line as people see it, from the first silence of a source to the signature. Every step goes through the same forms as in the browser. */

const browser = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {}, after: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/problems",
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
  cookies: async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
    set: (name: string, value: string) => browser.cookies.set(name, value),
  }),
}));
vi.mock("@/db/client", async (load) => ({ ...(await load<object>()), getDb: async () => browser.db }));

const actions = await import("@/app/actions");

let db: Db;
beforeAll(async () => {
  db = await openEmbedded();
  await migrate(db);
  browser.db = db;
});
beforeEach(async () => {
  browser.cookies.clear();
  await expect(actions.openDemo()).rejects.toThrow("went to /overview");
});

const be = (person: string) => void browser.cookies.set("desk_person", person);
const send = async (who: string, action: (state: FormState, form: FormData) => Promise<FormState>, fields: Record<string, string>) => {
  be(who);
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  const result = await action(null, data);
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
};
const PAGES = {
  "case": () => import("@/app/(desk)/cases/[id]/page"),
  problems: () => import("@/app/(desk)/problems/page"),
  queue: () => import("@/app/(desk)/queue/page"),
};
const page = async (who: string, name: keyof typeof PAGES, params: Record<string, string> = {}, search: Record<string, string> = {}) => {
  be(who);
  const Page = (await PAGES[name]()).default as (props: object) => Promise<ReactNode>;
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(search) }));
  return html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
};
/** The words on a page, without the tags. */
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const part = (html: string, from: string, to?: string) => {
  const start = html.indexOf(from);
  expect(start, `no "${from}" on the page`).toBeGreaterThan(-1);
  const end = to ? html.indexOf(to, start) : -1;
  return html.slice(start, end < 0 ? undefined : end);
};

const LICENSE = "license:muskogee";
const line = { caseId: "tillery", lineId: LICENSE };
const file = (who: string) => page(who, "case", { id: "tillery" }, { line: LICENSE });
const phoned = { ...line, name: "Owen Tillery", number: "DO-DEMO-5512", status: "Active", expires: "2027-06-30", reference: "Phoned the board, licensing desk, 10:40 AM" };
const resolutionSteps = (html: string) => part(html, 'id="ways-out"', "</section>");

it("says who decides about a file, and why", async () => {
  expect(words(await file("nora"))).toContain("Medical director decision So far, this file does not need a committee decision. ");
  expect(words(await page("nora", "case", { id: "kessler" }))).toMatch(/Committee decision needed \S/);
});

describe("a source that never answers", () => {
  it("goes from failed to passed on the screen, one step after the other", async () => {
    expect(words(resolutionSteps(await file("ike")))).toMatch(/How to resolve this .*Check the Oklahoma Board of Osteopathic Examiners again We checked once and got no response\./);
    await send("ike", actions.askSources, line);
    const twice = words(resolutionSteps(await file("ike")));
    expect(twice).toMatch(/Done: Check the .* again We checked twice and got no response\./);
    expect(twice).toContain("Verify it manually by phone or on the source's website");
    // A status that is already chosen would be recorded by whoever forgets the list.
    expect(await file("ike")).toMatch(/<select name="status"[^>]*required=""[^>]*><option value="" selected="">Choose the status<\/option>/);

    await send("ike", actions.recordHandCheck, phoned);
    expect(words(await file("ike"))).toContain("You did the first check, so a colleague has to do this one.");
    expect(words(await file("nora"))).toContain("Ike Sandoval recorded the result. It is hidden until a second person has done the same check.");

    await send("nora", actions.recordHandCheck, { ...phoned, reference: "Looked it up on the board's website" });
    const both = await file("nora");
    expect(both).not.toContain('id="ways-out"');
    expect(words(both)).toContain("by Ike Sandoval and Nora Pell");
    const fingerprint = /name="fingerprint" value="([0-9a-f]+)"/.exec(both)![1];
    await send("nora", actions.review, { ...line, fingerprint });

    const done = words(await file("nora"));
    expect(done).toContain("How this issue was resolved");
    const fixed = words(part(await page("nora", "problems"), "Resolved</h2>"));
    expect(fixed).toMatch(/Owen Tillery, DO .* was checked twice and did not respond\. Ike Sandoval and Nora Pell each verified it manually and recorded the same result\./);
  });
});

describe("two checks by hand", () => {
  it("are shown side by side when they differ, and only then", async () => {
    await send("ike", actions.recordHandCheck, { ...phoned, expires: "2027-06-03" });
    for (const html of [await file("nora"), await file("ike"), await page("nora", "problems")]) expect(words(html)).not.toContain("Jun 3, 2027");
    await send("nora", actions.recordHandCheck, phoned);
    const html = words(await file("ike"));
    for (const shown of ["Jun 3, 2027", "Jun 30, 2027", "Check again, because the two manual checks differ", "They have different values for the end date."]) expect(html).toContain(shown);
  });
});

describe("a question to a colleague", () => {
  const question = { caseId: "kessler", lineId: "discipline", to: "ruth", question: "Does our policy want her answer in writing?" };
  const kessler = (who: string, search: Record<string, string> = { line: "discipline" }) => page(who, "case", { id: "kessler" }, search);

  it("stands on top for whoever was asked, who can answer right there", async () => {
    await send("nora", actions.askColleague, question);
    expect(words(await page("ruth", "queue"))).toMatch(/Questions for you .*Renata Kessler-Boyd/);
    expect(words(await page("ruth", "problems"))).toMatch(/Assigned to you .*Answer Nora Pell's question/);
    expect(words(await page("ike", "queue"))).not.toContain("Questions for you");

    const html = await kessler("ruth", {});
    expect(words(html)).toContain("Nora Pell asked you Does our policy want her answer in writing?");
    expect(words(html)).toContain("you will not be able to approve or decline this provider");
    const escalationId = /name="escalationId" value="([^"]+)"/.exec(html)![1];
    expect(await kessler("ike")).toContain("Withdraw the question");
    expect(await kessler("brandt")).not.toContain("Send my answer");

    await send("ruth", actions.answerColleague, { caseId: "kessler", escalationId, answer: "Yes. Ask for a short letter first." });
    expect(words(await kessler("nora"))).toContain("Yes. Ask for a short letter first. Ruth Adair, Dec 28, 2026");
    expect(words(await page("ruth", "queue"))).not.toContain("Questions for you");
  });

  it("is not shown to a coordinator who may not open the Data Bank result it is about", async () => {
    const report = { line: "claims_history" };
    const [hers, his] = [await kessler("nora", report), await kessler("ike", report)];
    for (const shown of [">Open the result<", "Resolve and sign", "Send the question", "Try again"]) {
      expect(hers).toContain(shown);
      expect(his).not.toContain(shown);
    }
    expect(words(his)).toContain("Only the coordinator who is assigned to this file can open this result");
    await send("nora", actions.askColleague, { caseId: "kessler", lineId: "claims_history", to: "brandt", question: "Is this report about the same operation?" });
    expect(words(await kessler("brandt", report))).toContain("Is this report about the same operation?");
    const asked = words(await kessler("ike", report));
    expect(asked).not.toContain("the same operation");
    expect(asked).toContain("It is visible only to people who can open the result.");
  });

  it("and a clean Data Bank result can only be requested and reviewed on the page of its own coordinator", async () => {
    const marsh = (who: string) => page(who, "case", { id: "marsh" }, { line: "claims_history" });
    const count = (html: string) => Number(/Check all (\d+) sources/.exec(html)![1]);
    const [hers, his] = [await marsh("nora"), await marsh("ike")];
    expect(count(hers)).toBe(count(his) + 1);
    expect(hers).toMatch(/<button[^>]*>Check the source</);
    expect(his).not.toMatch(/<button[^>]*>Check the source</);
    expect(words(his)).toContain("Not checked yet. Only the coordinator who is assigned to this file can request this result.");
    await send("nora", actions.askSources, { caseId: "marsh", lineId: "claims_history" });
    expect(await marsh("nora")).toContain("Mark as reviewed");
    expect(await marsh("ike")).not.toContain("Mark as reviewed");
  });

  it("stays on the page when its item is not on the file any more, until somebody closes it", async () => {
    const [desk] = await db.query<{ id: string }>("select id from credentialing.workspace order by created_at desc limit 1");
    const ask = (to: string, lineId: string, says: string) =>
      db.query("insert into credentialing.escalation (workspace_id, id, case_id, line_id, to_person, question, asked_by, asked_on, due_on) values ($1, gen_random_uuid(), 'fenwick', $2, $3, $4, 'nora', '2026-12-28', '2026-12-31')", [desk.id, lineId, to, says]);
    const fenwick = (who: string) => page(who, "case", { id: "fenwick" });
    expect(await fenwick("nora")).not.toContain("Open questions about removed items");
    await ask("ruth", "license:closed", "Did they ever work at this address?");
    await ask("brandt", "claims_history:old", "Is a settlement of 90,000 dollars usual here?");

    const hers = await fenwick("ruth");
    expect(words(hers)).toMatch(/Open questions about removed items .*State license Nora Pell asked you Did they ever work at this address\?/);
    expect(words(hers)).not.toContain("90,000");
    expect(hers).not.toContain("Withdraw the question");
    expect(words(await page("ruth", "queue"))).toMatch(/Questions for you .*Alice Fenwick/);
    expect(words(await fenwick("lund"))).toContain("A question to a colleague is still open.");

    const escalationId = /name="escalationId" value="([^"]+)"/.exec(hers)![1];
    await send("ruth", actions.answerColleague, { caseId: "fenwick", escalationId, answer: "No, they moved before they applied." });
    const left = await fenwick("nora");
    expect(words(left)).not.toContain("Did they ever work at this address?");
    await send("nora", actions.takeBackQuestion, { caseId: "fenwick", escalationId: /name="escalationId" value="([^"]+)"/.exec(left)![1] });
    expect(await fenwick("nora")).not.toContain("Open questions about removed items");
    expect(words(await fenwick("lund"))).not.toContain("A question to a colleague is still open.");
  });

  it("still says who it was about when they are not an item of the file any more", async () => {
    const [desk] = await db.query<{ id: string }>("select id from credentialing.workspace order by created_at desc limit 1");
    // This member of the network works there and is checked elsewhere, so the file of the hospital has no item for them.
    const [them] = await db.query<{ npi: string; name: string }>("select npi, name from credentialing.provider where workspace_id = $1 and id = 'lindqvist'", [desk.id]);
    await db.query("insert into credentialing.escalation (workspace_id, id, case_id, line_id, to_person, question, asked_by, asked_on, due_on) values ($1, gen_random_uuid(), 'persimmon', $2, 'ruth', 'Did they leave this hospital?', 'nora', '2026-12-28', '2026-12-31')", [desk.id, `staff_exclusion:${them.npi}`]);
    const hers = await page("ruth", "case", { id: "persimmon" });
    expect(words(hers)).toContain(`Exclusion list, each person on the roster ${them.name} Nora Pell asked you Did they leave this hospital?`);
    await send("ruth", actions.answerColleague, { caseId: "persimmon", escalationId: /name="escalationId" value="([^"]+)"/.exec(hers)![1], answer: "No, they still work there two days a week." });
    const [said] = await db.query<{ summary: string }>("select summary from credentialing.audit_event where workspace_id = $1 and action = 'colleague_answered'", [desk.id]);
    expect(said.summary).toContain(them.name);
  });

  it("about a Data Bank result is not shown to compliance", async () => {
    await send("nora", actions.askColleague, { ...question, lineId: "claims_history", to: "brandt", question: "Is a settlement of 210,000 dollars usual here?" });
    expect(words(await kessler("brandt", { line: "claims_history" }))).toContain("210,000");
    const html = words(await kessler("ruth", { line: "claims_history" }));
    expect(html).toContain("It is visible only to people who can open the result.");
    expect(html).not.toContain("210,000");
  });

  it("nor is the reason someone gave when they settled one", async () => {
    const [, findingId, fingerprint] = /name="findingId" value="(claims_history[^"]+)".*?name="fingerprint" value="([^"]+)"/.exec(await kessler("nora", { line: "claims_history" }))!;
    await send("nora", actions.settle, { caseId: "kessler", findingId, fingerprint, outcome: "for_committee", reason: "One settlement of 185,000 dollars after surgery." });
    for (const who of ["nora", "brandt", "osei"]) expect(words(await kessler(who, { line: "claims_history" }))).toContain("185,000");
    for (const who of ["ruth", "ike"]) {
      const html = words(await kessler(who, { line: "claims_history" }));
      expect(html).toContain("The reason is visible only to people who can open this result.");
      expect(html).not.toContain("185,000");
    }
  });

  it("can only go to someone who may see the line, and starts with whoever most likely knows", async () => {
    const choices = (html: string) => [...part(html, 'name="to"', "</select>").matchAll(/<option value="([^"]+)"( selected="")?/g)].map(([, id, chosen]) => id + (chosen ? "*" : ""));
    expect(choices(await kessler("nora", { line: "claims_history" }))).toEqual(["brandt*", "lund"]);
    expect(choices(await file("nora"))).toEqual(["ike", "brandt", "lund", "ruth*"]);
    await send("nora", actions.askColleague, { ...question, to: "brandt" });
    expect(choices(await kessler("nora", { line: "claims_history" }))).toEqual(["brandt*"]);
  });
});

describe("a problem the applicant can explain", () => {
  it("gets a letter from them, typed on their own page", async () => {
    await send("nora", actions.askApplicant, { caseId: "kessler", line: "discipline", message: "Please explain your answer to question 3.3." });
    const html = await page("kessler", "case", { id: "kessler" });
    expect(html).toContain("Send");
    await send("kessler", actions.writeLetter, { caseId: "kessler", requirementId: "discipline", target: "", letter: "The probation ended in 2021. I did not think that I had to list it, and I should have." });
    expect(words(await page("nora", "case", { id: "kessler" }, { line: "discipline" }))).toContain("The probation ended in 2021.");
  });
});

it("shows nobody a form who cannot use it", async () => {
  for (const who of ["brandt", "ruth", "osei"]) {
    const html = await file(who);
    expect(html).toContain('id="ways-out"');
    expect(resolutionSteps(html)).not.toContain("<form");
  }
});
