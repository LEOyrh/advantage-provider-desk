// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { EMPTY, PERSON_STEPS, isDone, sampleAnswers, type Answers } from "@/domain/application";
import { addDays } from "@/domain/dates";
import { ago, messageFor, partOf, standing, type Invitation, type Part } from "@/domain/invitation";

/** What whoever recruits may know about somebody's application. */

const TODAY = "2026-12-28";
const daysAgo = (days: number) => addDays(TODAY, -days);
const invited = (change: Partial<Invitation> = {}): Invitation => ({
  id: "one",
  npi: "1990000300",
  name: "Robin Ashby",
  profession: "MD",
  specialty: "Surgery",
  city: "Tulsa",
  invitedBy: "tessa",
  invitedOn: daysAgo(3),
  part: null,
  movedOn: null,
  sentOn: null,
  decided: false,
  ...change,
});
const started = (part: Part, days: number, change: Partial<Invitation> = {}) => invited({ invitedOn: daysAgo(30), movedOn: daysAgo(days), part, ...change });

describe("how far someone is", () => {
  const full = sampleAnswers(TODAY);
  const without = (fields: readonly (keyof Answers)[]): Answers => ({ ...full, ...Object.fromEntries(fields.map((field) => [field, EMPTY[field]])) });

  it("follows the application from the first step to the signature", () => {
    expect(partOf(EMPTY, TODAY)).toBe("npi");
    expect((["npi", "you", "place", "work"] as const).map((step) => partOf(without(PERSON_STEPS.find((s) => s.id === step)!.fields), TODAY))).toEqual(["npi", "you", "place", "work"]);
    expect(partOf(full, TODAY)).toBe("sign");
  });

  it("never tells one yes-or-no question from another", () => {
    const personal = PERSON_STEPS.filter((step) => !["npi", "you", "place", "work"].includes(step.id));
    expect(personal.length).toBeGreaterThan(5);
    for (const step of personal) {
      const answers = without(step.fields);
      expect(isDone(step.id, answers, TODAY), step.id).toBe(false);
      expect(partOf(answers, TODAY), step.id).toBe("questions");
    }
    // A yes that still needs its explanation looks like any other open question.
    expect(partOf({ ...full, felony: "yes", felonyNote: "" }, TODAY)).toBe("questions");
  });
});

describe("where it stands", () => {
  it("asks for a call after seven quiet days, and not before", () => {
    expect(standing(invited({ invitedOn: daysAgo(6) }), TODAY)).toMatchObject({ group: "going", says: "Has not started", help: null });
    expect(standing(invited({ invitedOn: daysAgo(7) }), TODAY)).toMatchObject({ group: "call", help: expect.stringContaining("Call them") });
    expect(standing(started("work", 6), TODAY)).toMatchObject({ group: "going", says: "In progress. Next is their work history", help: null });
    expect(standing(started("work", 9), TODAY)).toMatchObject({ group: "call", help: expect.stringContaining("go through it with them on the phone") });
  });

  it("counts from the last step forward and not from the invitation", () => {
    expect(standing(started("you", 1), TODAY)).toMatchObject({ group: "going", since: daysAgo(1) });
  });

  it("has something to say about every place where someone can get stuck", () => {
    for (const part of ["npi", "you", "place", "work", "questions", "sign"] as const) expect(standing(started(part, 10), TODAY).help, part).toMatch(/\w{3,}.*\.$/);
  });

  it("tells them not to ask what somebody answered", () => expect(standing(started("questions", 10), TODAY).help).toContain("Do not ask what they answered"));

  it("says that there is an answer, and who gives it", () => {
    const sent = (decided: boolean) => standing(started("sign", 40, { sentOn: daysAgo(40), decided }), TODAY);
    expect(sent(false)).toMatchObject({ group: "arrived", says: "Submitted. Credentialing is reviewing it", help: null });
    expect(sent(true)).toMatchObject({ group: "arrived", says: "Decided. Credentialing will notify them", help: null });
  });

  it("puts days into words", () => expect([0, 1, 2].map((days) => ago(daysAgo(days), TODAY))).toEqual(["today", "yesterday", "2 days ago"]));
});

it("writes a message with the first name, who it is from, and the link", () => {
  const message = messageFor("  Dana O’Brien-Reed", "Tessa Boone", "https://desk.example/invite#abc");
  expect(message).toMatch(/^Hi Dana, this is Tessa Boone\./);
  expect(message.split("\n")).toContain("https://desk.example/invite#abc");
});
