// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STOPS } from "@/guide/stops";
import { ORGANIZATION_STATEMENT, ORGANIZATION_STEPS, PERSON_STEPS, STATEMENT, STEPS, sampleAnswers, sampleOrganization, stepsFor, type StepId } from "@/domain/application";
import { FACILITY_QUESTIONS, NOBODY_OWNS, QUESTIONS } from "@/domain/form";
import { dayIn } from "@/domain/dates";
import { loadDraft, loadSigned, shownMark } from "@/server/applications";
import { createWorkspace } from "@/server/workspace";
import { trialPassword } from "@/server/accounts";
import { PASSWORD, SECRET, openSite } from "./support/accounts";

/** The pages and forms of the guided application, on top of real accounts and a real database. */

type Site = Awaited<ReturnType<typeof openSite>>;
const browser = vi.hoisted(() => ({ open: true, visitor: null as unknown, db: null as unknown, cookies: new Map<string, string>(), renewed: [] as string[][], delivered: 0 }));
const visitor = () => browser.visitor as ReturnType<Site["visitor"]> | null;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: (...what: string[]) => browser.renewed.push(what) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/queue",
  notFound: () => {
    throw new Error("not found");
  },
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
vi.mock("@/server/desk", () => ({ accountsOpen: () => browser.open, currentAccount: async () => visitor()?.who() ?? null, getDesk: async () => visitor()!.desk(), deliverSoon: () => void (browser.delivered += 1) }));

const actions = await import("@/app/(apply)/actions");
const demo = await import("@/app/actions");
const { findSession } = await import("@/server/session");

let site: Site;
let dana: ReturnType<Site["visitor"]>;
let sam: ReturnType<Site["visitor"]>;
let id: string;

beforeAll(async () => {
  site = await openSite();
  browser.db = site.db;
  dana = await site.member("dana@example.com");
  sam = await site.member("sam@example.com");
  id = (await dana.who())!.id;
});
beforeEach(() => {
  Object.assign(browser, { open: true, visitor: dana });
  browser.cookies.clear();
  browser.renewed.length = 0;
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const answers = async () => (await loadDraft(site.db, id)).answers;
const PAGES = {
  "": () => import("@/app/(apply)/apply/page"),
  "[step]/": () => import("@/app/(apply)/apply/[step]/page"),
  "check/": () => import("@/app/(apply)/apply/check/page"),
  "sign/": () => import("@/app/(apply)/apply/sign/page"),
  "sent/[id]/": () => import("@/app/(apply)/apply/sent/[id]/page"),
};
const page = async (path: keyof typeof PAGES, params: Record<string, string> = {}) => {
  const Page = (await PAGES[path]()).default as (props: object) => Promise<ReactNode>;
  return renderToStaticMarkup(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) })).replaceAll("&#x27;", "'");
};
const step = (name: string) => page("[step]/", { step: name });
const save = (fields: Record<string, string>) => actions.saveAnswers(null, form(fields));
const addJob = (fields: Record<string, string>) => save({ step: "work", add: "job", ...fields });
const asDoctor = () => expect(actions.useMadeUp(form({ as: "person" }))).rejects.toThrow("went to /apply/check");
const asHospital = () => expect(actions.useMadeUp(form({ as: "organization" }))).rejects.toThrow("went to /apply/check");
/** Fills in everything for the one who is asked this. */
const fillInFor = (name: string) => (ORGANIZATION_STEPS.some((s) => s.id === name) ? asHospital() : asDoctor());
const signForm = async (change: Record<string, string> = {}) => {
  const now = await answers();
  return form({ typedName: now.applicant === "organization" ? now.officer : now.name, password: PASSWORD, agreed: "yes", shown: shownMark(now), ...change });
};

describe("without an account", () => {
  beforeEach(() => void (browser.visitor = null));

  it("shows what to expect, and how to start", async () => {
    const html = await page("");
    expect(html).toContain('href="/sign-up"');
    expect(html).toContain("This is a prototype, not a real plan,");
    expect(html).toContain("Look around without an account");
    expect(html).toContain(`A practitioner has ${PERSON_STEPS.length} and an organization has ${ORGANIZATION_STEPS.length}.`);
    expect(html).not.toContain("Use a sample doctor");
  });
  it.each(["check/", "sign/"] as const)("asks to sign in before %s", async (path) => await expect(page(path)).rejects.toThrow("went to /sign-in?note=ended"));
  it("asks to sign in before a question or a receipt", async () => {
    await expect(step("npi")).rejects.toThrow("went to /sign-in?note=ended");
    await expect(page("sent/[id]/", { id: "x" })).rejects.toThrow("went to /sign-in?note=ended");
  });
  it("accepts nothing", async () => {
    const calls = [save({ step: "npi", npi: "1990000300" }), addJob({}), actions.removeItem(form({})), actions.useMadeUp(form({})), actions.startAs(form({ as: "organization" })), actions.signApplication(null, form({})), actions.openFile(form({}))];
    for (const call of calls) await expect(call).rejects.toThrow("went to /sign-in?note=ended");
  });
  it("is closed while accounts are", async () => {
    browser.open = false;
    const { default: Layout } = await import("@/app/(apply)/layout");
    const html = renderToStaticMarkup(await Layout({ children: "the application" as ReactNode, params: Promise.resolve({}) }));
    expect(html).toContain("Accounts are not open yet");
    expect(html).not.toContain("the application<");
  });
});

describe("filling it in", () => {
  it("can start with a sample doctor", async () => expect(await page("")).toContain("Use a sample doctor"));
  it("puts a date together from its parts, and goes on to the next open question", async () => {
    await expect(save({ step: "npi", npi: "1990000300" })).rejects.toThrow("went to /apply/you");
    await expect(save({ step: "you", name: " Dana Whitfield ", birthDateMonth: "05", birthDateDay: "7", birthDateYear: "1984", profession: "MD", specialty: "Surgery" })).rejects.toThrow("went to /apply/place");
    expect(await answers()).toMatchObject({ name: "Dana Whitfield", birthDate: "1984-05-07", profession: "MD" });
  });
  it.each([
    [{}],
    [{ birthDateMonth: "02", birthDateDay: "30", birthDateYear: "1984" }],
    [{ birthDateMonth: "05", birthDateDay: "7", birthDateYear: "84" }],
  ])("does not make up a date from %j", async (parts) => {
    expect(await save({ step: "you", name: "Dana Whitfield", profession: "MD", specialty: "Surgery", ...(parts as Record<string, string>) })).toEqual({
      problems: [{ field: "birthDate", text: expect.stringMatching(/^(Enter your date of birth|That date does not exist)/) }],
    });
  });

  describe("on the way to another part", () => {
    const you = { step: "you", birthDateMonth: "05", birthDateDay: "7", birthDateYear: "1984", profession: "DO", specialty: "Surgery" };

    it("keeps what was right and leaves out what was not", async () => {
      await expect(save({ ...you, name: "Dana 123-45-6789", to: "npi" })).rejects.toThrow("went to /apply/npi");
      expect(await answers()).toMatchObject({ name: "Dana Whitfield", profession: "DO" });
      await expect(save({ ...you, name: "Dana Whitfield", profession: "MD", to: "check" })).rejects.toThrow("went to /apply/check");
      expect(await answers()).toMatchObject({ profession: "MD" });
    });
    it("changes nothing when nothing was typed", async () => {
      const before = await answers();
      await expect(save({ step: "npi", npi: "", to: "you" })).rejects.toThrow("went to /apply/you");
      await expect(save({ step: "felony", to: "work" })).rejects.toThrow("went to /apply/work");
      expect(await answers()).toEqual(before);
    });
    it("goes only to a part of this application", async () => {
      for (const to of ["start", "https://example.com", "//example.com", "../queue", "sign"]) await expect(save({ step: "felony", to }), to).rejects.toThrow(/^went to \/apply$/);
    });
    it("adds a whole job, and leaves out half a one", async () => {
      const { jobs } = await answers();
      await expect(save({ step: "work", place: "On the way", fromMonth: "03", fromYear: "2008", toMonth: "04", toYear: "2009", to: "board" })).rejects.toThrow("went to /apply/board");
      expect((await answers()).jobs).toHaveLength(jobs.length + 1);
      await expect(save({ step: "work", place: "Half a job", to: "board" })).rejects.toThrow("went to /apply/board");
      expect((await answers()).jobs).toHaveLength(jobs.length + 1);
      await expect(actions.removeItem(form({ step: "work", item: "2008-03 to 2009-04 at On the way" }))).rejects.toThrow("went to /apply/work");
    });
    it("keeps a yes without its sentence, and asks for the sentence later", async () => {
      await expect(save({ step: "limits", limits: "yes", limitsNote: "", to: "npi" })).rejects.toThrow("went to /apply/npi");
      expect(await answers()).toMatchObject({ limits: "yes", limitsNote: "" });
      expect(await page("check/")).toContain('href="/apply/limits"');
      await expect(save({ step: "limits", limits: "no" })).rejects.toThrow("went to");
    });
  });
  it("adds a job, with or without an end, and removes it again", async () => {
    await expect(addJob({ place: "A clinic", fromMonth: "05", fromYear: "2019", still: "on", toMonth: "01", toYear: "2020" })).rejects.toThrow("went to /apply/work");
    await expect(addJob({ place: "Another", fromMonth: "01", fromYear: "2016", toMonth: "04", toYear: "2019" })).rejects.toThrow("went to /apply/work");
    expect((await answers()).jobs).toEqual([{ from: "2019-05", to: "present", place: "A clinic" }, { from: "2016-01", to: "2019-04", place: "Another" }]);
    expect(await addJob({ place: "Third", fromMonth: "05", fromYear: "2019" })).toEqual({ problems: [{ field: "jobs", part: "to", text: "Choose the month and enter the year it ended, or check the box that says you still work there." }] });
    await expect(actions.removeItem(form({ step: "work", item: "2016-01 to 2019-04 at Another" }))).rejects.toThrow("went to /apply/work");
    expect((await answers()).jobs).toHaveLength(1);
  });
  it("adds a job that was typed, whichever button was pressed", async () => {
    await expect(save({ step: "work", place: "Typed in", fromMonth: "03", fromYear: "2012", toMonth: "04", toYear: "2014" })).rejects.toThrow("went to /apply/place");
    expect((await answers()).jobs.map((job) => job.place)).toContain("Typed in");
    expect(await save({ step: "work", place: "Half a job" })).toMatchObject({ problems: [{ part: "from" }, { part: "to" }] });
    await expect(save({ step: "work", place: "", fromMonth: "", fromYear: "", toMonth: "", toYear: "" })).rejects.toThrow("went to /apply/place");
    expect((await answers()).jobs).toHaveLength(2);
  });
  it("tells the browser to forget the pages it keeps for its back button", async () => {
    await expect(save({ step: "felony", felony: "no" })).rejects.toThrow("went to");
    expect(browser.renewed).toEqual([["/(apply)", "layout"]]);
    expect(await save({ step: "felony", felony: "maybe" })).toMatchObject({ problems: [{ field: "felony" }] });
    expect(browser.renewed).toHaveLength(1);
  });
  it("ignores a step that does not exist", async () => {
    await expect(save({ step: "everything", npi: "1" })).rejects.toThrow("went to /apply");
    await expect(step("everything")).rejects.toThrow("not found");
  });
  it("does not trip over something no browser sends", async () => {
    expect(await save({ step: "npi", npi: "19900\0" })).toMatchObject({ problems: [{ field: "npi" }] });
    expect(await save({ step: "npi", npi: "1".repeat(10_000) })).toMatchObject({ problems: [{ field: "npi" }] });
    const { jobs } = await answers();
    expect(jobs.length).toBeGreaterThan(0);
    await expect(save({ step: "work", jobs: "x" })).rejects.toThrow("went to /apply/");
    expect((await answers()).jobs).toEqual(jobs);
  });
});

describe("the questions on the screen", () => {
  beforeEach(asDoctor);

  it.each(STEPS.map((s) => s.id))("%s has a heading, a form, the answer so far and a way back", async (name) => {
    await fillInFor(name);
    const steps = stepsFor(await answers()).map((s) => s.id as StepId);
    const html = await step(name);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(`<input type="hidden" name="step" value="${name}"/>`);
    expect(html).toContain('aria-current="step"');
    const back = steps[steps.indexOf(name) - 1] ?? "start";
    expect(html).toMatch(new RegExp(`<form id="part"[^>]*>`));
    const [away] = /<button [^>]*>Back</.exec(html)!;
    for (const part of ['type="submit"', 'form="part"', 'name="to"', `value="${back}"`]) expect(away).toContain(part);
    // The first button of a form is the one the Enter key presses. It must never be the one that leads away.
    expect(/<button (?!type="button")[^>]*>/.exec(html.slice(html.indexOf('<form id="part"')))![0]).not.toContain('name="to"');
    expect(html.indexOf('<form id="part"')).toBeLessThan(html.indexOf('name="to"'));
    const ways = [...html.matchAll(/<button [^>]*name="to"[^>]*>/g)].filter(([tag]) => tag.includes('form="part"')).map(([tag]) => / value="(\w+)"/.exec(tag)![1]);
    // Every other part of this application, and none of the other one.
    expect(new Set(ways)).toEqual(new Set([back, ...steps.filter((other) => other !== name), "check"]));
    for (const [, inputId] of html.matchAll(/<(?:input|textarea) (?:id="([^"]+)")/g)) expect(html).toContain(`for="${inputId}"`);
  });

  it.each([...QUESTIONS, ...FACILITY_QUESTIONS].map((q) => q.answer))("asks about %s in the words that get signed", async (answer) => {
    const { id: name } = STEPS.find((s) => (s.fields as readonly string[]).includes(answer))!;
    await fillInFor(name);
    const text = [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => q.answer === answer)!.text;
    expect(await step(name)).toContain(`<h1>${text}</h1>`);
    const check = await page("check/");
    expect(check).toContain(text);
    expect(check).toContain(`href="/apply/${name}"`);
  });

  it("does not favor an answer before there is one", async () => {
    await site.db.query("update credentialing.application_draft set answers = answers - 'felony' where account_id = $1", [id]);
    const buttons = [...(await step("felony")).matchAll(/<button [^>]*>(?=Yes|No)/g)].map(([tag]) => /class="([^"]+)"/.exec(tag)![1]);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toBe(buttons[1]);
  });

  it.each(STEPS.filter((s) => [...QUESTIONS, ...FACILITY_QUESTIONS].some((q) => q.answer === s.fields[0])).map((s) => [s.id, s.fields[0]]))("sends yes for Yes and no for No in %s", async (name, answer) => {
    await fillInFor(name);
    const sent = [...(await step(name)).matchAll(/<button ([^>]*)>(Yes|No)</g)].map(([, tag, word]) => [/ name="(\w+)"/.exec(tag)![1], / value="(\w+)"/.exec(tag)![1], word].join(" "));
    expect(sent).toEqual([`${answer} yes Yes`, `${answer} no No`]);
  });

  it("asks what happened after a yes, and keeps it", async () => {
    await expect(save({ step: "felony", felony: "yes", felonyNote: "Tax fraud in Texas in 2009." })).rejects.toThrow("went to /apply/check");
    expect(await step("felony")).toContain(">Tax fraud in Texas in 2009.</textarea>");
    expect(await step("limits")).not.toContain("<textarea");
  });

  it("asks about a gap by its months, and not when there is none", async () => {
    expect(await step("work")).toMatch(/What did you do from \w+ \d{4} to \w+ \d{4}\?/);
    const { jobs } = await answers();
    const between = { place: "In between", fromMonth: jobs[1].to.slice(5), fromYear: jobs[1].to.slice(0, 4), toMonth: jobs[0].from.slice(5), toYear: jobs[0].from.slice(0, 4) };
    await expect(addJob({ ...between, gapNote: "I looked after a parent then." })).rejects.toThrow("went to /apply/work");
    expect(await step("work")).not.toContain("What did you do from");
    expect((await answers()).gapNote).toBe("");
  });

  it("keeps a sentence about a gap that was typed beside a job", async () => {
    await expect(addJob({ place: "Long ago", fromMonth: "01", fromYear: "2009", toMonth: "02", toYear: "2010", gapNote: "I looked after a parent then." })).rejects.toThrow("went to /apply/work");
    expect(await answers()).toMatchObject({ gapNote: "I looked after a parent then." });
    expect(await addJob({ place: "Longer ago", fromMonth: "01", gapNote: "My number is 123-45-6789, really." })).toMatchObject({ problems: [{ field: "jobs" }, { field: "jobs" }] });
    expect(await answers()).toMatchObject({ gapNote: "I looked after a parent then." });
  });

  it.each<[string, object | null, string]>([
    ["1990000300", null, "is not a valid NPI number"],
    ["1234567893", null, "We could not look up this number"],
    ["1234567893", { npi: "1234567893", outcome: "down", answer: null }, "did not respond"],
    ["1234567893", { npi: "1234567893", outcome: "answered", answer: { found: false } }, "has no provider with the number"],
    ["1234567893", { npi: "1234567893", outcome: "answered", answer: { found: true } }, "Is this you?"],
  ])("says what came of looking up %s: %j", async (npi, registry, words) => {
    await site.db.query("update credentialing.application_draft set registry = $2::text::jsonb, answers = answers || jsonb_build_object('npi', $3::text) where account_id = $1", [id, registry && JSON.stringify(registry), npi]);
    expect(await step("you")).toContain(words);
  });

  it("shows nothing to sign while a question is open", async () => {
    await site.db.query("update credentialing.application_draft set answers = answers - 'drugs' where account_id = $1", [id]);
    expect(await page("check/")).toContain("This part is not complete: Illegal drug use.");
    expect(await page("check/")).not.toContain('href="/apply/sign"');
    await expect(page("sign/")).rejects.toThrow("went to /apply/check");
    expect(await page("")).toContain("10 of 11 parts for Robin Ashby are done.");
  });
});

describe("signing and after", () => {
  it("shows the statement and the whole form that gets signed", async () => {
    await asDoctor();
    const html = await page("sign/");
    expect(html).toContain(STATEMENT.says);
    expect(html).toContain(STATEMENT.agrees);
    expect(html).toContain("Not signed yet.");
    for (const { text } of QUESTIONS) expect(html).toContain(text);
    expect(html).toContain(shownMark(sampleAnswers(dayIn(new Date()))));
  });

  it("fills in the password only for someone who looks around", async () => {
    const field = (html: string) => /<input[^>]*name="password"[^>]*>/.exec(html)![0];
    await asDoctor();
    const own = await page("sign/");
    expect(field(own)).not.toContain("value=");
    expect(own).not.toContain("guest accounts");
    const guest = site.visitor();
    await guest.tryOut();
    browser.visitor = guest;
    await asDoctor();
    const html = await page("sign/");
    const password = trialPassword(SECRET, (await guest.who())!)!;
    expect(field(html)).toContain(`value="${password}"`);
    expect(html).toContain("This is filled in automatically for guest accounts.");
    const { answers: now } = await loadDraft(site.db, (await guest.who())!.id);
    await expect(actions.signApplication(null, form({ typedName: now.name, password, agreed: "yes", shown: shownMark(now) }))).rejects.toThrow("went to /apply/sent/application-");
  });

  it("says what is wrong and keeps the answers", async () => {
    await asDoctor();
    expect(await actions.signApplication(null, await signForm({ agreed: "" }))).toMatchObject({ ok: false, error: expect.stringContaining("Check the box") });
    expect(await actions.signApplication(null, await signForm({ shown: "x" }))).toMatchObject({ ok: false });
    expect(await loadSigned(site.db, id)).toEqual([]);
  });

  describe("once it is signed", () => {
    let caseId: string;
    let workspaceId: string;
    beforeAll(async () => {
      browser.visitor = dana;
      await asDoctor();
      await expect(actions.signApplication(null, await signForm())).rejects.toThrow("went to /apply/sent/application-");
      [{ caseId, workspaceId }] = await loadSigned(site.db, id);
    });
    const copy = async () => (await import("@/app/(apply)/apply/sent/[id]/copy/route")).GET(new Request("https://desk.example"), { params: Promise.resolve({ id: caseId }) });

    it("gives a receipt and a copy to keep", async () => {
      const html = await page("sent/[id]/", { id: caseId });
      expect(html).toContain("Signed by Robin Ashby");
      expect(html).toContain("It has not changed since you signed");
      const answer = await copy();
      expect(answer.headers.get("content-disposition")).toMatch(/^attachment; filename="application-\d{4}-\d\d-\d\d\.txt"$/);
      expect(answer.headers.get("cache-control")).toBe("private, no-store");
      const [{ document, hash }] = await loadSigned(site.db, id);
      expect(await answer.text()).toContain(document);
      expect(await (await copy()).text()).toContain(hash);
      expect(await page("")).toContain(`href="/apply/sent/${caseId}"`);
    });

    it("opens the file as the applicant, or as the plan", async () => {
      await expect(actions.openFile(form({ application: caseId, as: "applicant" }))).rejects.toThrow(`went to /cases/${caseId}`);
      expect(await findSession()).toMatchObject({ workspaceId, owned: true, person: { id: caseId, role: "applicant" } });
      await expect(actions.openFile(form({ application: caseId, as: "plan" }))).rejects.toThrow(`went to /cases/${caseId}`);
      expect(await findSession()).toMatchObject({ person: { id: "nora" } });
      expect(await site.db.query("select person_id as who, what, summary from credentialing.access_event where workspace_id = $1", [workspaceId])).toEqual([{ who: caseId, what: "acted_as", summary: "Switched to Nora Pell." }]);
    });

    it("stays closed to everyone else, even with the right cookie", async () => {
      browser.cookies.set("desk_workspace", workspaceId);
      expect(await findSession()).not.toBeNull();
      for (const other of [sam, null]) {
        browser.visitor = other;
        expect(await findSession()).toBeNull();
        expect((await copy()).status).toBe(404);
      }
      browser.visitor = sam;
      await expect(page("sent/[id]/", { id: caseId })).rejects.toThrow("not found");
      await expect(actions.openFile(form({ application: caseId }))).rejects.toThrow("went to /apply");
      expect(browser.cookies.get("desk_person")).toBeUndefined();
    });

    it("cannot be started over, and the sample files open beside it", async () => {
      browser.cookies.set("desk_workspace", workspaceId);
      await expect(demo.startOver()).rejects.toThrow("went to /queue");
      expect(browser.cookies.get("desk_workspace")).toBe(workspaceId);
      expect(await loadSigned(site.db, id)).toHaveLength(1);
      // The tour is about the sample files. Here it goes nowhere and switches to nobody.
      const before = browser.cookies.get("desk_person");
      for (const [i] of STOPS.entries()) await expect(demo.showStop(i)).resolves.toBeUndefined();
      for (const { id: someone } of (await findSession())!.people) await expect(demo.leaveTour(someone)).resolves.toBeUndefined();
      expect(browser.cookies.get("desk_person")).toBe(before);
      await expect(demo.openDemo()).rejects.toThrow("went to /overview");
      expect(browser.cookies.get("desk_workspace")).not.toBe(workspaceId);
      expect(await findSession()).toMatchObject({ owned: false });
    });

    it("writes no switch on either desk when someone goes from one to the other", async () => {
      browser.cookies.set("desk_workspace", workspaceId);
      browser.cookies.set("desk_person", caseId);
      const switches = async () => (await site.db.query("select seq from credentialing.access_event where what = 'acted_as'")).length;
      const before = await switches();
      await expect(demo.openDemo()).rejects.toThrow("went to /overview");
      expect(await findSession()).toMatchObject({ owned: false, person: { id: "nora" } });
      expect(await switches()).toBe(before);
    });

    it("offers the right ways out of the desk", async () => {
      const { default: Layout } = await import("@/app/(desk)/layout");
      const frame = async () => renderToStaticMarkup(await Layout({ children: null, params: Promise.resolve({}) }));
      browser.cookies.set("desk_workspace", workspaceId);
      expect(await frame()).toContain("Back to your application");
      expect(await frame()).not.toContain("Reset the demo");
      expect(await frame()).not.toContain("made up");
      browser.cookies.set("desk_workspace", await createWorkspace(site.db, null));
      expect(await frame()).toContain("Reset the demo");
      expect(await frame()).not.toContain("Back to your application");
    });

    it("shows the applicant their own words, and what the plan asked for", async () => {
      await expect(actions.openFile(form({ application: caseId, as: "plan" }))).rejects.toThrow();
      const asked = form({ caseId, message: "Please send a copy of your license." });
      asked.append("line", `license:${caseId}-place`);
      expect(await demo.askApplicant(null, asked)).toMatchObject({ ok: true });
      await expect(actions.openFile(form({ application: caseId, as: "applicant" }))).rejects.toThrow();
      const { default: Case } = await import("@/app/(desk)/cases/[id]/page");
      const html = renderToStaticMarkup(await Case({ params: Promise.resolve({ id: caseId }), searchParams: Promise.resolve({}) }));
      expect(html).toContain("Please send a copy of your license.");
      expect(html).toContain("Send a good copy");
      expect(html).toContain("Filled in and signed on this site.");
      expect(html).not.toMatch(/Send the sample document|Sample document created/);
    });
  });
});

it("has something to say for every step", async () => {
  const titles = new Set<string>();
  for (const { id: name } of STEPS) {
    await fillInFor(name);
    titles.add(/<h1>([^<]+)/.exec(await step(name))![1]);
  }
  expect(titles.size).toBe(STEPS.length);
});

describe("an organization", () => {
  beforeEach(async () => {
    browser.visitor = sam;
    id = (await sam.who())!.id;
    await site.db.query("delete from credentialing.application_draft where account_id = $1", [id]);
  });

  it("is the other of two ways to start, and both keep what was typed", async () => {
    const start = await page("");
    expect(start).toContain("I am a doctor or a nurse practitioner");
    expect(start).toContain("I am applying for an organization");
    await expect(actions.startAs(form({ as: "organization" }))).rejects.toThrow("went to /apply/number");
    await expect(save({ step: "number", orgNpi: "1990 000 359" })).rejects.toThrow("went to /apply/organization");
    await expect(actions.startAs(form({ as: "person" }))).rejects.toThrow("went to /apply/npi");
    await expect(save({ step: "npi", npi: "1990000300" })).rejects.toThrow("went to /apply/you");
    await expect(actions.startAs(form({ as: "organization" }))).rejects.toThrow("went to /apply/organization");
    expect(await answers()).toMatchObject({ applicant: "organization", orgNpi: "1990000359", npi: "1990000300" });
    expect(await page("")).toContain("Apply for yourself instead");
  });

  it("is not asked what is for a person, and the other way round", async () => {
    await asHospital();
    await expect(step("felony")).rejects.toThrow("went to /apply");
    expect(await page("check/")).not.toContain("Hospital privileges");
    await asDoctor();
    await expect(step("owners")).rejects.toThrow("went to /apply");
  });

  it("fills in its places and owners one at a time, and takes them off again", async () => {
    await asHospital();
    const html = await step("owners");
    expect(html).toMatch(/<input[^>]*name="noOwners"[^>]*checked=""/);
    await expect(save({ step: "owners", add: "owner", ownerName: "Delia Farrow", ownerShare: "60 %" })).rejects.toThrow("went to /apply/owners");
    expect(await answers()).toMatchObject({ noOwners: "", owners: [{ name: "Delia Farrow", share: "60" }] });
    expect(await step("owners")).toContain("Delia Farrow, 60%");
    expect(await save({ step: "owners", add: "owner", ownerName: "A cousin", ownerShare: "3" })).toEqual({ problems: [{ field: "owners", part: "ownerShare", text: "Only list owners with 5% or more." }] });
    await expect(actions.removeItem(form({ step: "owners", item: "Delia Farrow, 60%" }))).rejects.toThrow("went to /apply/owners");
    expect(await save({ step: "owners" })).toMatchObject({ problems: [{ field: "owners", text: expect.stringContaining("check the box that says nobody does") }] });
    await expect(save({ step: "sites", add: "site", siteName: "North clinic", siteCity: "Prague" })).rejects.toThrow("went to /apply/sites");
    await expect(actions.removeItem(form({ step: "sites", item: "North clinic, Prague, Oklahoma" }))).rejects.toThrow("went to /apply/sites");
    expect((await answers()).sites).toHaveLength(2);
    await expect(save({ step: "owners", noOwners: "yes" })).rejects.toThrow("went to /apply/check");
  });

  it("is signed by the officer it names, and gets a receipt about the organization", async () => {
    await asHospital();
    const shown = await page("sign/");
    expect(shown).toContain(ORGANIZATION_STATEMENT.says);
    expect(shown).not.toContain(STATEMENT.says);
    expect(shown).toContain(NOBODY_OWNS);
    const { orgName, officer } = sampleOrganization();
    expect(await actions.signApplication(null, await signForm({ typedName: orgName }))).toMatchObject({ ok: false, error: `Type your name as it appears on the application: ${officer}.` });
    await expect(actions.signApplication(null, await signForm())).rejects.toThrow("went to /apply/sent/application-");
    const [{ caseId }] = await loadSigned(site.db, id);
    const receipt = await page("sent/[id]/", { id: caseId });
    expect(receipt).toContain(orgName);
    expect(receipt).toContain(`Signed by ${officer}`);
    expect(await page("")).toContain(`<strong>${orgName}</strong>, signed by ${officer}`);
  });
});
