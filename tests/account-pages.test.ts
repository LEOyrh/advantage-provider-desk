// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trialPassword, type Account, type Activity } from "@/server/accounts";

/** What the account pages show in each state. The rules behind them are stood in for, and tested elsewhere. */

const state = vi.hoisted(() => ({ open: true, account: null as unknown, activity: [] as unknown[] }));
vi.mock("server-only", () => ({}));
// As in a browser: the part after the # is there, and no server ever saw it.
vi.mock("react", async (load) => ({ ...(await load<object>()), useSyncExternalStore: (_: unknown, inBrowser: () => unknown) => inBrowser() }));
vi.stubGlobal("window", { location: { hash: "#the-code" } });
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("@/server/desk", () => ({ accountsOpen: () => state.open, currentAccount: async () => state.account, getDesk: async () => ({ secret: "a-secret" }) }));
vi.mock("@/server/session", () => ({ currentInvitation: async () => null }));
vi.mock("@/server/accounts", async (load) => ({ ...(await load<object>()), recentActivity: async () => state.activity }));

const page = async (name: string, search: Record<string, string> = {}) => {
  const { default: Page } = await import(`../src/app/(account)/${name}/page.tsx`);
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(search), params: Promise.resolve({}) }));
};
const layout = async (children: ReactNode) => {
  const { default: Layout } = await import("@/app/(account)/layout");
  return renderToStaticMarkup(await Layout({ children, params: Promise.resolve({}) }));
};
const DANA: Account = { id: "1", name: "Dana Whitfield", email: "dana@example.com", signedInAt: new Date(), sessionId: "s1" };

beforeEach(() => Object.assign(state, { open: true, account: null, activity: [] }));

it("shows no form while accounts are closed", async () => {
  const inside = createElement("form", null, "the form");
  expect(await layout(inside)).toContain("the form");
  state.open = false;
  expect(await layout(inside)).toContain("Accounts are not open yet");
  expect(await layout(inside)).not.toContain("the form");
});

it("asks people to leave out anything private, where they enter their own details", async () => {
  expect(await layout(null)).toContain("Please do not enter private information");
});

describe("who gets which page", () => {
  it("sends someone who is not signed in to sign in", async () => await expect(page("account")).rejects.toThrow("went to /sign-in"));
  it.each(["sign-in", "sign-up"])("sends someone who is signed in from %s to their application", async (name) => {
    state.account = DANA;
    await expect(page(name)).rejects.toThrow("went to /apply");
  });
});

describe("the forms", () => {
  it.each([
    ["sign-up", "new"],
    ["sign-in", "current"],
    ["confirm", "current"],
    ["reset", "new"],
  ])("%s hides the password and tells a password manager it is the %s one", async (name, which) => {
    const html = await page(name);
    const [input] = /<input[^>]*name="password"[^>]*>/.exec(html)!;
    expect(input).toContain('type="password"');
    expect(input).toContain(`autoComplete="${which}-password"`);
    for (const [, id] of html.matchAll(/<input id="([^"]+)"/g)) expect(html).toContain(`for="${id}"`);
  });

  it.each([
    ["confirm", "/sign-in"],
    ["reset", "/forgot"],
  ])("%s sends the code from the link along, and offers a way on when it is too old", async (name, way) => {
    const html = await page(name);
    expect(html).toContain('<input type="hidden" name="token" value="the-code"/>');
    expect(html).toMatch(new RegExp(`Has the link expired\\? <a href="${way}"`));
  });

  it("says that an account was deleted, and nothing else from the address bar", async () => {
    expect(await page("sign-in", { note: "deleted" })).toContain("Your account is deleted.");
    expect(await page("sign-in", { note: "Call this number" })).not.toContain("Call this number");
    expect(await page("sign-in", { note: "constructor" })).not.toContain("role=\"status\"");
  });
});

describe("someone who only looks around", () => {
  const GUEST: Account = { ...DANA, name: "Looking around", email: "0b9c@trial.invalid" };

  it("is told that it will not last, and sees no email that is not one", async () => {
    state.account = GUEST;
    const html = await page("account");
    expect(html).toContain("You are using a guest account");
    expect(html).toContain("you cannot sign in to it again");
    expect(html).not.toContain("trial.invalid");
    expect(html).not.toContain('href="/forgot"');
    expect(html).toContain(`value="${trialPassword("a-secret", GUEST)}"`);
  });

  it("is not what a person sees", async () => {
    state.account = DANA;
    const html = await page("account");
    expect(html).toContain("dana@example.com");
    expect(html).toContain('href="/forgot"');
    expect(html).not.toContain("looking around");
    expect(html).not.toMatch(/name="password"[^>]* value="[^"]/);
  });

  it("can start from the page for signing up", async () => expect(await page("sign-up")).toContain("Look around without an account"));
});

it("has words for everything that can happen to an account", async () => {
  const what: Record<Activity, string> = {
    sign_up_asked: "Someone signed up with this email",
    link_asked: "Asked for a new confirmation link",
    reset_asked: "Someone asked to reset the password",
    refused: "Refused after too many attempts",
    confirmed: "Confirmed your email",
    signed_in: "Signed in",
    signed_out: "Signed out",
    timed_out: "Signed out after inactivity",
    password_changed: "Changed the password", password_confirmed: "Entered your password to sign",
    wrong_password: "Someone entered a wrong password",
  };
  for (const [kind, words] of Object.entries(what)) {
    Object.assign(state, { account: DANA, activity: [{ id: 1, at: new Date("2026-12-22T15:00:00Z"), what: kind }] });
    const html = await page("account");
    expect(html).toContain(`<span>${words}</span>`);
    expect(html).toContain("Dec 22, 2026, 9:00");
  }
});
