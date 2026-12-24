// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewForm, type ReviewFormProps } from "@/components/review-form";
import type { Known } from "@/domain/review";
import type { Organization, Practitioner } from "@/domain/types";

/** The form of the full review in something close to a browser. What it sends is looked at again by the server. */

const server = vi.hoisted(() => ({ sent: [] as FormData[], says: null as unknown }));
vi.mock("@/app/actions", () => {
  const sent = (button: string) => async (_: unknown, form: FormData) => {
    form.set("button", button);
    server.sent.push(form);
    return server.says;
  };
  return { signReview: sent("review"), applyAgain: sent("again") };
});

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild!);
  server.sent = [];
  server.says = null;
});
afterEach(async () => act(async () => root.unmount()));

const place = { id: "heartland", name: "Heartland Clinic", city: "Tulsa", state: "OK", tribalProgram: false, employed: true };
const grace: Practitioner = { kind: "practitioner", id: "lindqvist", name: "Grace Lindqvist", npi: "1990000094", formerNames: [], birthDate: "1979-04-02", profession: "MD", specialty: "Cardiology", locations: [place] };
const agency: Organization = { kind: "organization", id: "ashgrove", name: "Ashgrove Home Health", npi: "1990000367", facilityType: "Home health agency", locations: [place], owners: [], staff: [] };
const ASHGROVE: Known = { subject: agency, owners: [{ name: "Delia Farrow", share: "60" }, { name: "Prairie Lantern Holdings LLC", share: "40" }], saidYes: [], changes: [] };
const GRACE: ReviewFormProps = {
  caseId: "lindqvist-review",
  known: { subject: grace, owners: [], saidYes: [], changes: [] },
  today: "2026-12-28",
  signer: "Grace Lindqvist",
  says: "I read it.",
  agrees: "I agree to sign here.",
  shown: "the mark",
  password: "not asked",
  before: null,
  again: false,
};
const show = (change: Partial<ReviewFormProps> = {}) => act(async () => root.render(createElement(ReviewForm, { ...GRACE, ...change })));
const box = (name: string, value?: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]${value ? `[value="${value}"]` : ""}`)!;
const choose = async (answers: Record<string, string>) => {
  for (const [name, value] of Object.entries(answers)) await act(async () => box(name, value).click());
};
const write = async (name: string, value: string) =>
  act(async () => {
    const input = box(name);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const leave = async (name: string) => act(async () => void box(name).dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
const send = async () => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Sign and send")!.click());
const alerts = () => [...document.querySelectorAll("[role=alert]")].map((p) => p.textContent).filter(Boolean);
const toGo = () => [...document.querySelectorAll("[role=status]")].map((p) => p.textContent).find((text) => /answer/.test(text ?? ""));

const ALL_NO = { boardCertified: "no", controlledDrugs: "no", discipline: "no", privileges: "no", felony: "no", limits: "no", drugs: "no" };
const sign = async (name: string) => {
  await write("typedName", name);
  await act(async () => box("agreed").click());
};

describe("the form of the full review", () => {
  it("shows what the plan has, and nothing in red before anybody has done anything", async () => {
    await show();
    expect(document.body.textContent).toContain("Grace Lindqvist");
    expect(alerts()).toEqual([]);
    expect(toGo()).toBe("8 answers left before you can send it.");
  });

  it("counts down, and says when everything is answered", async () => {
    await show();
    await choose({ stillRight: "yes" });
    expect(toGo()).toBe("7 answers left before you can send it.");
    await choose({ ...ALL_NO, discipline: "yes" });
    expect(toGo()).toBe("1 answer left before you can send it.");
    await write("disciplineNote", "A fine in Texas in 2021.");
    expect(toGo()).toBe("All questions are answered.");
  });

  it("does not send anything while an answer is missing, and goes to the first one", async () => {
    await show();
    await choose({ stillRight: "yes", boardCertified: "yes" });
    await sign("Grace Lindqvist");
    await send();
    expect(server.sent).toEqual([]);
    expect(alerts()).toHaveLength(6);
    expect((document.activeElement as HTMLInputElement).name).toBe("controlledDrugs");
  });

  it("asks what has changed only when something has, and looks at it when they leave the box", async () => {
    await show();
    await choose({ stillRight: "no", ...ALL_NO });
    expect(toGo()).toBe("1 answer left before you can send it.");
    await write("changed", "My number is 123-45-6789 now.");
    expect(alerts()).toEqual([]);
    await leave("changed");
    expect(alerts()).toEqual([expect.stringContaining("Social Security")]);
    // What they wrote before they changed their mind does not hold them up.
    await choose({ stillRight: "yes" });
    expect(toGo()).toBe("All questions are answered.");
  });

  it("sends every box once it is all there, and shows what the server says about it", async () => {
    server.says = { ok: false, error: "Your information changed after this page was opened. Please review it again." };
    await show();
    await choose({ stillRight: "yes", ...ALL_NO });
    await sign("grace lindqvist");
    await send();
    expect(server.sent.map((form) => Object.fromEntries(form))).toMatchObject([{ button: "review", caseId: "lindqvist-review", shown: "the mark", stillRight: "yes", ...ALL_NO, typedName: "grace lindqvist", agreed: "yes" }]);
    expect(document.body.textContent).toContain("Please review it again.");
  });

  it("asks for the password on somebody's own desk", async () => {
    await show({ password: null });
    await choose({ stillRight: "yes", ...ALL_NO });
    await sign("Grace Lindqvist");
    await send();
    expect(server.sent).toEqual([]);
    expect(alerts()).toEqual(["Type your password."]);
  });

  it("goes by the name of the officer they typed, for an organization", async () => {
    await show({ known: ASHGROVE, signer: "Ashgrove Home Health" });
    expect(toGo()).toBe("5 answers left before you can send it.");
    await choose({ stillRight: "yes", agencyAction: "no", barred: "no" });
    await write("officer", "Marian Oakes");
    await write("officerTitle", "Administrator");
    await sign("Ashgrove Home Health");
    await send();
    expect(server.sent).toEqual([]);
    expect(alerts()).toEqual([expect.stringContaining("Marian Oakes")]);
    await write("typedName", "Marian Oakes");
    await send();
    expect(server.sent).toHaveLength(1);
  });

  it("asks who owns it now, once something has changed, and starts with what the plan has", async () => {
    await show({ known: ASHGROVE, signer: "Ashgrove Home Health" });
    await choose({ stillRight: "no", agencyAction: "no", barred: "no" });
    expect([box("owns1").value, box("owns2").value]).toEqual(["60", "40"]);
    await write("changed", "Prairie Lantern sold its share in May.");
    await write("officer", "Delia Farrow");
    await write("officerTitle", "Owner");
    expect(toGo()).toBe("All questions are answered.");
    await write("owns2", "");
    await leave("owns1");
    expect(toGo()).toBe("1 answer left before you can send it.");
    await write("owns2", "none");
    await leave("owns2");
    expect(alerts()).toEqual(["Write the share as a number. Use 0 for an owner who has sold their share."]);
    await write("owns2", "0");
    // Half of a new owner is not one.
    await write("newOwner1", "Anders Quist");
    await leave("newOwner1");
    expect(toGo()).toBe("1 answer left before you can send it.");
    await write("newShare1", "40");
    expect(alerts()).toEqual([]);
    expect(toGo()).toBe("All questions are answered.");
    await write("newOwner1", "delia farrow");
    expect(alerts()).toEqual(["delia farrow is on the list already."]);
    // What they typed there does not hold them up once they say that nothing has changed.
    await choose({ stillRight: "yes" });
    expect(toGo()).toBe("All questions are answered.");
  });

  it("goes to the other button for somebody who applies again, with what they signed before to read", async () => {
    await show({ again: true, before: "Read what you signed on Dec 28, 2026" });
    expect(document.body.textContent).toContain("Read what you signed on Dec 28, 2026");
    expect(document.body.textContent).toContain("including everything you signed before?");
    await choose({ stillRight: "yes", ...ALL_NO });
    await sign("Grace Lindqvist");
    await send();
    expect(server.sent.map((form) => form.get("button"))).toEqual(["again"]);
  });
});
