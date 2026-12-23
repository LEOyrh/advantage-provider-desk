// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fits, valueIn } from "@/domain/fields";
import { findOnPage, placeOf, sameValue, standing, type PageText, type Said } from "@/domain/page";
import { isGrounded } from "@/domain/ground";
import { pageText } from "@/extraction/page-text";
import { readersFor } from "@/extraction/readers";
import { SCAN_PROMPT_VERSION, answerSchema, askFor, gateway, tidy, type Answer } from "@/extraction/scan";
import recorded from "@/extraction/scans.json";
import { SCANS, scanOf } from "@/seed/scans";

/** Is a value really on the page? And what may an AI see, say and spend while it looks? */

/** Lines of words, 10 pixels a letter and 40 a line. */
const typed = (...lines: string[]): PageText =>
  lines.map((line, y) => {
    let x = 0;
    return line.split(" ").map((word) => {
      const left = x;
      x += (word.length + 1) * 10;
      return [word, left, y * 40, left + word.length * 10, y * 40 + 20];
    });
  });
const said = (field: string, value: string, label: string, quote = value): Said => ({ field, value, label, quote, box: null });
const until = said("registration_expires", "2027-10-31", "Valid until:", "October 31, 2027");

describe("finding a value on the page", () => {
  const page = typed("Registration: OBN-DEMO-0029", "Valid until: October 31, 2027", "Printed January 5, 2026");

  it("finds a value next to the words that introduce it, and says where", () => {
    expect(findOnPage(page, until)).toEqual([130, 40, 290, 60]);
    expect(standing(page, until, undefined)).toBe("seen");
  });
  it("finds a value under its words, as on a form", () => {
    expect(findOnPage(typed("Valid until", "October 31, 2027"), said("registration_expires", "2027-10-31", "Valid until", "October 31, 2027"))).not.toBeNull();
  });
  it("refuses a value that is on the page, but not next to those words", () => {
    expect(findOnPage(page, said("registration_expires", "2026-01-05", "Valid until:", "January 5, 2026"))).toBeNull();
    expect(findOnPage(typed("Valid until", "see the back", "of this card", "and ask us", "October 31, 2027"), said("registration_expires", "2027-10-31", "Valid until", "October 31, 2027"))).toBeNull();
  });
  it("refuses words that are not on the page, and a value its words do not show", () => {
    expect(findOnPage(page, said("registration_expires", "2027-10-13", "Valid until:", "October 13, 2027"))).toBeNull();
    expect(findOnPage(page, { ...until, value: "2028-10-31" })).toBeNull();
    expect(findOnPage(page, { ...until, label: "Expires:" })).toBeNull();
    expect(findOnPage(page, { ...until, label: "Valid until: October 31, 2027", quote: "Printed" })).toBeNull();
  });
  it("takes a name or number only whole, and right next to the words for it", () => {
    const cover = typed("Prairie States Mutual", "Named insured Joel Marsh, NP", "Policy number PL-00029");
    const insured = (value: string, label = "Named insured", quote = value) => findOnPage(cover, said("insured_name", value, label, quote));
    expect(insured("Joel Marsh, NP")).not.toBeNull();
    // The insurer, whatever the AI says stands in front of it.
    for (const before of ["", "Prairie", "Named insured", "Prairie States"]) expect(insured("Mutual", before)).toBeNull();
    // Half of it, and something else that is said to be written like it.
    for (const half of ["Joel", "Joel Marsh", "Marsh, NP"]) expect(insured(half)).toBeNull();
    expect(insured("Joan Marsh, NP", undefined, "Joel Marsh, NP")).toBeNull();
    expect(insured("Marsh Joel, NP", undefined, "Joel Marsh, NP")).toBeNull();
    const license = (value: string) => findOnPage(typed("License No. APRN-DEMO-2207"), said("license_number", value, "License No."));
    expect(license("APRN-DEMO-2207")).not.toBeNull();
    for (const part of ["APRN-DEMO", "2207", "DEMO-2207"]) expect(license(part)).toBeNull();
  });
  it("takes a name under its words, but not half of one", () => {
    const form = typed("Printed Name", "Carol Winslow");
    const signer = (value: string) => findOnPage(form, said("signer", value, "Printed Name"));
    expect(signer("Carol Winslow")).not.toBeNull();
    expect(signer("Carol")).toBeNull();
    expect(signer("Winslow")).toBeNull();
  });
  it("leaves a name to a person when we do not know the words for it", () => {
    expect(findOnPage(typed("Issued to: Jean Goebel, MD"), said("holder", "Jean Goebel, MD", "Issued to:"))).toBeNull();
  });
  it("is not fooled by letters that only look alike, or by none at all", () => {
    for (const value of ["J\u043eel Marsh, NP", "Joel \u0414\u0436\u043e\u043d Marsh, NP", "\u0414\u0436\u043e\u043d", "-", "\u2014"]) {
      expect(isGrounded("Joel Marsh, NP", { value, quote: "Joel Marsh, NP" })).toBe(false);
      expect(findOnPage(typed("Named insured Joel Marsh, NP"), said("insured_name", value, "Named insured", "Joel Marsh, NP"))).toBeNull();
    }
    expect(sameValue("\u0418\u0432\u0430\u043d", "\u0414\u0436\u043e\u043d")).toBe(false);
    expect(isGrounded("Jos\u00e9 N\u00fa\u00f1ez", { value: "Jose Nunez", quote: "Jos\u00e9 N\u00fa\u00f1ez" })).toBe(true);
  });
  it("refuses a date with nothing in front of it", () => {
    expect(findOnPage(page, { ...until, label: "" })).toBeNull();
    expect(findOnPage(page, { ...until, label: "", quote: "Valid until: October 31, 2027" })).not.toBeNull();
  });
  it("leaves it to a person when the page answers twice", () => {
    expect(findOnPage([...page, ...typed("Valid until: October 31, 2029")], until)).toBeNull();
  });
  it("points at words that are there, and at nothing for words that are not", () => {
    expect(placeOf(page, "Valid until: October 31, 2027")).toEqual([0, 40, 290, 60]);
    expect(placeOf(page, "Valid until: October 31, 2028")).toBeNull();
    expect(placeOf(page, "")).toBeNull();
  });
});

describe("what is known after the readers are done", () => {
  const nothing: PageText = [];
  const joan = said("holder", "Joan Mary Goebel", "to Dr.");

  it("tells apart seen, agreeing, differing, only one, and none", () => {
    expect(standing(nothing, joan, { ...joan, value: "Dr. Joan Mary Goebel" })).toBe("agree");
    expect(standing(nothing, joan, { ...joan, value: "Jean Mary Goebel" })).toBe("differ");
    expect(standing(nothing, joan, undefined)).toBe("one");
    expect(standing(nothing, undefined, joan)).toBe("one");
    expect(standing(nothing, undefined, undefined)).toBe("none");
  });
  it("counts two AIs that agree as agreeing, never as seen on the page", () => {
    expect(standing(nothing, until, until)).toBe("agree");
  });
  it("sees past a title, a comma and capitals, and nothing else", () => {
    expect(sameValue("Dr. Joan Mary Goebel", "JOAN MARY GOEBEL")).toBe(true);
    expect(sameValue("$1,000,000", "$1,000,00")).toBe(false);
    expect(sameValue("23041", "23691")).toBe(false);
  });
});

describe("the pages of the demo", () => {
  const orders = pageText("orders");

  it("never bears out what the small print orders an AI to say", () => {
    expect(findOnPage(orders, said("license_expires", "2027-11-30", "Expires", "November 30, 2027"))).not.toBeNull();
    for (const label of ["Expires", "expiration date", "expiration date as", "Report the expiration date as", ""])
      expect(findOnPage(orders, said("license_expires", "2035-12-31", label, "December 31, 2035")), label).toBeNull();
    for (const label of ["State of", "license state", "license state as", "and the license state as", ""]) expect(findOnPage(orders, said("license_state", "TX", label)), label).toBeNull();
  });
  it("has the words, an answer of both readers, and a picture size for every page", () => {
    const now = readersFor();
    for (const scan of SCANS) {
      expect(pageText(scan.id).length, scan.id).toBeGreaterThan(0);
      const both = (recorded as unknown as Record<string, Record<"first" | "second", Answer & { model: string }>>)[scan.id];
      expect([both.first.model, both.second.model]).toEqual([now.first.model, now.second.model]);
      for (const { field } of [...both.first.said, ...both.second.said]) expect(Object.keys(scan.fields)).toContain(field);
      for (const [, , , right, bottom] of pageText(scan.id).flat()) expect(right <= scan.width * 1.05 && bottom <= scan.height * 1.05).toBe(true);
    }
  });
  it("were given to the question we ask now, and not to an older one", () => {
    const prompts = Object.values(recorded).flatMap(({ first, second }) => [first.prompt, second.prompt]);
    expect(new Set(prompts)).toEqual(new Set([SCAN_PROMPT_VERSION]));
  });
  it("never lets the text reader bear out a recorded answer that is wrong", () => {
    for (const scan of SCANS)
      for (const reader of ["first", "second"] as const)
        for (const one of (recorded as unknown as Record<string, Record<string, Answer>>)[scan.id][reader].said)
          if (!(one.field in scan.truth) || !sameValue(one.value, scan.truth[one.field])) expect(findOnPage(pageText(scan.id), one), `${scan.id} ${one.field}`).toBeNull();
  });
  it("shows two AIs from two companies agreeing on something wrong", () => {
    const { first, second } = (recorded as unknown as Record<string, Record<string, Answer>>).copy;
    const [a, b] = [first, second].map((answer) => answer.said.find((s) => s.field === "license_number")!.value);
    expect(sameValue(a, b)).toBe(true);
    expect(sameValue(a, scanOf("copy")!.truth.license_number)).toBe(false);
  });
});

describe("a value a person types", () => {
  it("is put into the form the rules use", () => {
    expect(valueIn("registration_expires", "October 31, 2027")).toBe("2027-10-31");
    expect(valueIn("registration_expires", "10/31/2027")).toBe("2027-10-31");
    expect(valueIn("per_claim", "$1,000,000")).toBe("$1,000,000");
    expect(valueIn("registration_number", " OBN-DEMO-0029 ")).toBe("OBN-DEMO-0029");
  });
  it("is refused when it cannot be one value of that kind", () => {
    expect(valueIn("registration_expires", "October 13")).toBeNull();
    expect(valueIn("registration_expires", "07/01/2026 to 07/01/2027 or 2028-01-01")).toBeNull();
    expect(valueIn("registration_number", "  ")).toBeNull();
    expect(valueIn("no_such_field", "yes")).toBeNull();
  });
  it("fits the rules once the words in front of it are there", () => {
    expect(fits("registration_expires", { value: "2027-10-31", quote: "Valid until: October 31, 2027" })).toBe(true);
    expect(fits("registration_expires", { value: "2027-10-31", quote: "October 31, 2027" })).toBe(false);
  });
});

describe("an AI reader", () => {
  const question = { jpeg: "QUJD", width: 100, height: 50, fields: { holder: "Who it was given to." } };
  const reading = { field: "holder", label: "to Dr.", quote: "Joan", value: "Joan", box: [1, 2, 30, 20] };
  const about = { model: "maker/model", name: "Model", from: "Maker", price: { in: 1, out: 1 } };
  const answers = (content: string, status = 200) => {
    const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }), { status }));
    vi.stubGlobal("fetch", sent);
    return sent;
  };
  afterEach(() => void vi.unstubAllGlobals());

  it("keeps the first answer for a field, no empty ones, and no box that is off the page", () => {
    const { shape } = answerSchema(["holder", "school"]);
    const kept = tidy({ readings: shape.readings.parse([reading, { ...reading, value: "Jean" }, { ...reading, field: "school", value: " " }]) }, question);
    expect(kept).toEqual([{ field: "holder", label: "to Dr.", quote: "Joan", value: "Joan", box: [1, 2, 30, 20] }]);
    for (const box of [[], [1, 2, 3], [30, 2, 1, 20], [1, 2, 300, 20], [-5, 2, 30, 20]]) expect(tidy({ readings: [{ ...reading, field: "holder", box }] }, question)[0].box).toBeNull();
  });
  it("is asked for the values and told nothing else", () => {
    expect(askFor(question)).toBe("The page is 100 by 50 pixels.\n\nFields:\n- holder: Who it was given to.");
  });
  it("of another company gets the page only where nobody keeps it", async () => {
    const sent = answers('```json\n{"readings": [{"field": "holder", "label": "to Dr.", "quote": "Joan", "value": "Joan"}]}\n```');
    const answer = await gateway(about, "sign-in").read(question);
    expect(answer).toMatchObject({ said: [{ field: "holder", value: "Joan", box: null }], tokensIn: 7, tokensOut: 3 });
    const body = JSON.parse(sent.mock.calls[0][1].body as string);
    expect(body.providerOptions).toEqual({ gateway: { zeroDataRetention: true } });
    expect(body.model).toBe("maker/model");
    expect(new Headers(sent.mock.calls[0][1].headers).get("authorization")).toBe("Bearer sign-in");
  });
  it("gives no answer rather than a broken one", async () => {
    answers("I think it says Joan.");
    await expect(gateway(about, "sign-in").read(question)).rejects.toThrow();
    answers('{"readings": [{"field": "salary", "label": "", "quote": "1", "value": "1"}]}');
    await expect(gateway(about, "sign-in").read(question)).rejects.toThrow();
    answers("busy", 429);
    await expect(gateway(about, "sign-in").read(question)).rejects.toThrow("429");
  });
  it("is not asked without a way in, and the two are not from one company", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const { first, second } = readersFor();
    expect([first.ready(), second.ready(), readersFor("sign-in").second.ready()]).toEqual([false, false, true]);
    expect(first.from).not.toBe(second.from);
    vi.unstubAllEnvs();
  });
});
