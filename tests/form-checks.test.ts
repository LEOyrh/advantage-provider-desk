// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
// @vitest-environment happy-dom
import { act, createElement, type ComponentProps, type FunctionComponent, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListForm, QuestionForm, SignForm, StepForm } from "@/components/apply-form";
import type { StepState } from "@/components/use-checked";

/** The forms of the application in a browser, or something close to one: typing, leaving a box, and pressing buttons. */

const TODAY = "2026-12-28";
let root: Root;
let sent: FormData[];
let answer: StepState;
const action = async (_: StepState, form: FormData) => {
  sent.push(form);
  return answer;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild!);
  sent = [];
  answer = null;
});
afterEach(async () => act(async () => root.unmount()));

const show = async (element: ReactElement) => act(async () => root.render(element));
const box = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text)!;
const press = async (text: string) => act(async () => button(text).click());
const type = async (name: string, value: string) =>
  act(async () => {
    const input = box(name);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
const leave = async (name: string, to: string | null = null) => act(async () => void box(name).dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: to ? box(to) : null })));
const alerts = () => [...document.querySelectorAll("[role=alert]")].map((p) => p.textContent).filter(Boolean);
const goTo = async (to: string) =>
  act(async () => {
    const away = Object.assign(document.createElement("button"), { type: "submit", name: "to", value: to });
    document.querySelector("form")!.append(away);
    away.click();
    away.remove();
  });

const YOU = [
  { name: "name", label: "Full legal name", value: "" },
  { name: "birthDate", label: "Date of birth", value: "", kind: "birthday" as const },
  { name: "profession", label: "Profession", value: "", kind: "choice" as const, options: { MD: "Doctor", NP: "Nurse practitioner" } },
  { name: "specialty", label: "Specialty", value: "" },
];
const you = () => show(createElement(StepForm, { action, step: "you", today: TODAY, ask: YOU }));
const list = (step: "work" | "sites" | "owners", lists: Partial<ComponentProps<typeof ListForm>["lists"]> = {}, nobody = false) =>
  show(createElement(ListForm, { action, step, today: TODAY, lists: { jobs: [], sites: [], owners: [], ...lists }, nobody }));
const work = (jobs = [{ from: "2019-01", to: "present", place: "A clinic" }]) => list("work", { jobs });

describe("a box", () => {
  beforeEach(you);

  it("is looked at when you leave it, and not while you type", async () => {
    await type("name", "Dana 123-45-6789");
    expect(alerts()).toEqual([]);
    await leave("name");
    expect(alerts()).toEqual([expect.stringContaining("Social Security")]);
    expect(box("name").getAttribute("aria-invalid")).toBe("true");
  });

  it("is right again with the key that puts it right, and then says so", async () => {
    await type("name", "Dana 123-45-6789");
    await leave("name");
    expect(document.querySelector("svg")).toBeNull();
    await type("name", "Dana Whitfield");
    expect(alerts()).toEqual([]);
    expect(document.querySelectorAll("svg")).toHaveLength(1);
  });

  it("can stay empty until you go on", async () => {
    await leave("name");
    expect(alerts()).toEqual([]);
    await press("Save and continue");
    expect(alerts()).toEqual(["Enter your full legal name.", "Enter your date of birth with a four-digit year.", "Choose your profession.", "Enter your specialty."]);
  });

  it("waits for the whole date", async () => {
    await type("birthDateMonth", "02");
    await leave("birthDateMonth", "birthDateDay");
    expect(alerts()).toEqual([]);
    await type("birthDateDay", "30");
    await type("birthDateYear", "1984");
    await leave("birthDateYear");
    expect(alerts()).toEqual(["That date does not exist. Check the day and month."]);
  });

  it("mentions a likely slip, and lets you go on", async () => {
    await type("name", "Dana");
    expect(document.body.textContent).not.toContain("one word");
    await leave("name");
    expect(document.querySelector("[role=status]")!.textContent).toContain("one word");
    expect(alerts()).toEqual([]);
  });
});

describe("going on", () => {
  const fill = async () => {
    for (const [name, value] of Object.entries({ name: "Dana Whitfield", birthDateMonth: "05", birthDateDay: "17", birthDateYear: "1984", specialty: "Surgery" })) await type(name, value);
    await act(async () => box("profession").click());
  };

  it("sends nothing while something is wrong, and puts the cursor there", async () => {
    await you();
    await fill();
    await type("specialty", "");
    await press("Save and continue");
    expect(sent).toEqual([]);
    expect(document.activeElement).toBe(box("specialty"));
  });

  it("sends what is right", async () => {
    await you();
    await fill();
    await press("Save and continue");
    expect(sent).toHaveLength(1);
    expect(sent[0].get("name")).toBe("Dana Whitfield");
  });

  it("shows what only the server knows, until you change it", async () => {
    answer = { problems: [{ field: "npi", text: "You already sent an application with this NPI number." }] };
    await show(createElement(StepForm, { action, step: "npi", today: TODAY, ask: [{ name: "npi", label: "NPI number", value: "", kind: "digits", hint: "10 digits" }] }));
    await type("npi", "1990000300");
    expect(document.body.textContent).toContain("This is not a valid NPI number");
    await press("Save and continue");
    expect(sent).toHaveLength(1);
    expect(alerts()).toEqual(["You already sent an application with this NPI number."]);
    await type("npi", "1990000318");
    expect(alerts()).toEqual([]);
  });

  it("counts the digits while you type a number", async () => {
    await show(createElement(StepForm, { action, step: "npi", today: TODAY, ask: [{ name: "npi", label: "NPI number", value: "", kind: "digits", hint: "10 digits" }] }));
    await type("npi", "199 00");
    expect(document.body.textContent).toContain("10 digits, and you have 5");
    await type("npi", "1990000300");
    expect(document.body.textContent).not.toContain("and you have");
  });
});

describe("a job", () => {
  it("has each problem at its own box", async () => {
    await work([]);
    await press("Add this job");
    expect(sent).toEqual([]);
    for (const part of ["place", "from", "to"]) expect(document.querySelector(`[data-field=${part}] [role=alert]`)!.textContent, part).not.toBe("");
  });

  it("looks at the end again when the start changes", async () => {
    await work([]);
    for (const [name, value] of Object.entries({ place: "A clinic", fromMonth: "05", fromYear: "2021", toMonth: "04", toYear: "2019" })) await type(name, value);
    await leave("toYear");
    expect(alerts()).toEqual(["The end date is before the start date."]);
    await type("fromYear", "2012");
    await leave("fromYear");
    expect(alerts()).toEqual([]);
  });

  it("needs no end while you still work there", async () => {
    await work([]);
    for (const [name, value] of Object.entries({ place: "A clinic", fromMonth: "05", fromYear: "2021" })) await type(name, value);
    await act(async () => box("still").click());
    await press("Add this job");
    expect(sent).toHaveLength(1);
  });
});

describe("an owner", () => {
  const add = async (name: string, share: string) => {
    await type("ownerName", name);
    await type("ownerShare", share);
    await press("Add this owner");
  };

  it("is added with a name and a share", async () => {
    await list("owners");
    await add("Delia Farrow", "half");
    expect(sent).toEqual([]);
    expect(document.querySelector("[data-field=ownerShare] [role=alert]")!.textContent).toBe("Enter the share as a number, such as 35.");
    await add("Delia Farrow", "60%");
    expect([sent[0].get("ownerName"), sent[0].get("ownerShare")]).toEqual(["Delia Farrow", "60%"]);
  });

  it("does not have to be there when somebody says that there is none", async () => {
    await list("owners");
    await press("Add this owner");
    expect(sent).toEqual([]);
    expect(button("Save and continue")).toBeUndefined(); // an empty list says nothing
    await act(async () => box("noOwners").click());
    expect(box("ownerName")).toBeNull(); // nothing to fill in once nobody owns it
    await press("Save and continue");
    expect(sent[0].get("noOwners")).toBe("yes");
  });
});

describe("going to another part", () => {
  it("takes along what is right, and does not ask for the rest", async () => {
    await you();
    await type("name", "Dana Whitfield");
    await goTo("npi");
    expect(alerts()).toEqual([]);
    expect([sent[0].get("to"), sent[0].get("name")]).toEqual(["npi", "Dana Whitfield"]);
  });

  it("does not lose something wrong without a word", async () => {
    await you();
    await type("name", "Dana 123-45-6789");
    await goTo("npi");
    expect(sent).toEqual([]);
    expect(document.body.textContent).toContain("The answers marked above are not saved.");
    await press("skip them and continue");
    expect(sent[0].get("to")).toBe("npi");
  });

  it("does not lose half a job without a word either", async () => {
    await work();
    await type("place", "Another clinic");
    await goTo("board");
    expect(sent).toEqual([]);
    expect(alerts()).toHaveLength(2);
  });
});

describe("yes or no", () => {
  const ask = (value = "") => show(createElement(QuestionForm, { action, step: "felony", today: TODAY, name: "felony", value, after: { name: "felonyNote", label: "What was it for?", value: "" } }));
  beforeEach(() => void vi.spyOn(performance, "now").mockImplementation(() => (clock += 1000)));
  afterEach(() => void vi.restoreAllMocks());
  let clock = 0;

  it("asks for the sentence before a yes is sent", async () => {
    await ask();
    await press("Yes");
    await press("Save and continue");
    expect(sent).toEqual([]);
    expect(alerts()).toEqual([expect.stringContaining("in which state")]);
    await type("felonyNote", "Tax fraud in Texas in 2009.");
    await press("Save and continue");
    expect(sent[0].get("felony")).toBe("yes");
  });

  it("sends a no, also after someone opened the yes", async () => {
    await ask();
    await press("Yes");
    await press("No");
    expect(sent[0].getAll("felony")[0]).toBe("no");
  });

  it("remembers a yes when someone goes elsewhere to look something up", async () => {
    await ask();
    await press("Yes");
    await goTo("work");
    expect([sent[0].get("felony"), sent[0].get("felonyNote")]).toEqual(["yes", ""]);
  });
});

describe("the signature", () => {
  let signed: FormData[];
  const sign = (password: string | null = null) =>
    show(
      createElement(SignForm as FunctionComponent<Omit<ComponentProps<typeof SignForm>, "children">>, {
        action: async (_, form) => {
          signed.push(form);
          return null;
        },
        shown: "mark",
        agrees: "I agree to sign on this screen.",
        signer: "Robin Ashby",
        password,
      }),
    );
  beforeEach(() => void (signed = []));

  it("needs the box, the name on the form and the password, and says which one is missing", async () => {
    await sign();
    await press("Sign and send");
    expect(signed).toEqual([]);
    expect(alerts()).toEqual(["Check this box to agree to sign electronically.", "Type your name.", "Type your password."]);
    expect(document.activeElement).toBe(box("agreed"));
    await act(async () => box("agreed").click());
    await type("typedName", "Robin Ashton");
    await type("password", "a long password");
    await press("Sign and send");
    expect(signed).toEqual([]);
    expect(alerts()).toEqual(["Your form says Robin Ashby. Type your name the same way."]);
    await type("typedName", "robin ashby");
    await press("Sign and send");
    expect(signed).toHaveLength(1);
  });

  it("says that a name is not the one on the form when you leave the box", async () => {
    await sign("filled in");
    await type("typedName", "Robin");
    expect(alerts()).toEqual([]);
    await leave("typedName");
    expect(alerts()).toEqual(["Your form says Robin Ashby. Type your name the same way."]);
  });
});
