// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { evaluate } from "@/domain/evaluate";
import { readable } from "@/domain/evaluate/readings";
import { isNotAsked } from "@/domain/fields";
import { questionFor } from "@/domain/form";
import { resolutionSteps } from "@/domain/remedy";
import type { CaseFile, Reading } from "@/domain/types";
import { buildCases } from "@/seed/build";
import { DEMO_DATE, PEOPLE } from "@/seed/world";

vi.mock("server-only", () => ({}));
const { Remedy } = await import("@/components/remedy");

const FORM = "facility_application";
const AGENCIES = /\n3\.1 .*$/m;
const BARRED = /\n3\.2 .*$/m;
/** Every value that is read from a document in the sample files. */
const FIELD_NAMES = [...new Set(buildCases().flatMap(({ file }) => evaluate(file, DEMO_DATE).lines.flatMap((l) => l.requirement.fields)))];

/** The application of a home health agency, without these readings and without these lines of the form. */
function form(fields: string[], ...changes: (RegExp | ((reading: Reading) => Reading))[]) {
  const lines = changes.filter((one) => one instanceof RegExp);
  const readings = changes.filter((one) => typeof one === "function");
  const file: CaseFile = structuredClone(buildCases().find((one) => one.file.record.id === "redbud")!.file);
  const paper = file.documents.find((d) => d.kind === "ownership")!;
  for (const line of lines) {
    expect(paper.body).toMatch(line);
    paper.body = paper.body.replace(line, "");
  }
  file.readings = file.readings.filter((r) => r.documentId !== paper.id || !fields.includes(r.field)).map((r) => (r.documentId === paper.id ? readings.reduce((one, to) => to(one), r) : r));
  const line = evaluate(file, DEMO_DATE).lines.find((l) => l.requirement.id === FORM)!;
  const page = () => renderToStaticMarkup(createElement(Remedy, { file, line, people: PEOPLE, person: PEOPLE.find((p) => p.id === "nora")!, works: true, name: (id: string) => id }));
  return { line, paper, page, says: line.findings.map((f) => `${f.title}. ${f.detail}`).join(), ways: resolutionSteps(file, line, (id) => id).map((step) => `${step.stands}: ${step.says}`) };
}

describe("a form with an answer that nobody has read", () => {
  it("is complete in the sample files", () => {
    expect(form([]).line.findings).toEqual([]);
  });

  it("names the question when the form does not contain it, and leads to a complete form", () => {
    const { line, paper, says, ways } = form(["agency_action"], AGENCIES);
    expect(line.state).toBe("read");
    expect(says).toBe(
      "Signed application and ownership: a question is missing. The form they sent does not contain one of our questions, so there is no answer to read. Ask the applicant for a complete form. The missing question is: \"Has a licensing agency, Medicare, Medicaid or an accreditor ever acted against this organization, for example with a fine, limits on a license, or the end of an agreement?\"",
    );
    expect(readable(line, paper)).toEqual([]);
    expect(ways).toEqual(["now: Ask the applicant for a complete form", "next: Ask a colleague"]);
  });

  it("suggests to the applicant what is needed", () => {
    const missing = form(["agency_action"], AGENCIES).page();
    expect(missing).toContain("The form you sent does not contain this question: &quot;Has a licensing agency, Medicare");
    expect(missing).not.toContain('name="quote"');
    const unread = form(["agency_action"]).page();
    expect(unread).toContain("We could not read this document completely: Signed application and ownership. Please send a clear copy.");
    expect(unread).toContain('name="quote"');
  });

  it("names the missing question as well when the AI made up an answer to it", () => {
    for (const grounded of [false, true]) {
      const { says, ways } = form([], AGENCIES, (one) => (one.field === "agency_action" ? { ...one, grounded, value: grounded ? "maybe" : one.value } : one));
      expect(says).toMatch(/^Signed application and ownership: a question is missing\. .*end of an agreement\?"$/);
      expect(says).not.toContain("A person needs to read it");
      expect(ways[0]).toBe("now: Ask the applicant for a complete form");
    }
  });

  it("knows the question for every answer of yes or no", () => {
    for (const field of FIELD_NAMES.filter((name) => isNotAsked(name, ""))) expect(isNotAsked(field, questionFor(field) ?? "")).toBe(false);
    expect(FIELD_NAMES.filter((name) => isNotAsked(name, "")).length).toBeGreaterThan(5);
  });

  it("names every question that is missing", () => {
    const { says } = form(["agency_action", "barred_people"], AGENCIES, BARRED);
    expect(says).toMatch(/^Signed application and ownership: 2 questions are missing\. The form they sent does not contain 2 of our questions, so there are no answers to read\. Ask the applicant for a complete form\. The missing questions are: "Has a licensing agency/);
    expect(says).toMatch(/end of an agreement\?" and "Has this organization, .*federal health program\?"$/);
  });

  it("asks a person to look when the question is there and the AI gave no answer", () => {
    const { line, paper, says, ways } = form(["agency_action"]);
    expect(says).toBe("Signed application and ownership: answer about agencies not found. No answer about agencies has been read from \"Facility application and owners\". Look for it in the document. If it is missing or you cannot read it, ask the applicant for a clear copy.");
    expect(readable(line, paper)).toEqual(["agency_action"]);
    expect(ways).toEqual(["now: Read it manually", "next: Ask the applicant for a clear copy", "next: Ask a colleague"]);
  });

  it("does both when one answer can be read and the other question is missing", () => {
    const { line, paper, ways } = form(["agency_action", "barred_people"], BARRED);
    expect(readable(line, paper)).toEqual(["agency_action"]);
    expect(ways).toEqual(["now: Read it manually", "next: Ask the applicant for a complete form", "next: Ask a colleague"]);
  });

  it("does not say that a date is missing from the document, because only a person can see that", () => {
    const { says, ways } = form(["attestation_date"], /\nDate signed: .*$/m);
    expect(says).toMatch(/^Signed application and ownership: signature date not found\. No signature date has been read from/);
    expect(ways[0]).toBe("now: Read it manually");
  });

  it("finds a question that runs over two lines", () => {
    const { line, paper } = form(["agency_action"]);
    paper.body = paper.body.replace("end of an agreement?", "end of an\n    agreement?");
    expect(readable(line, paper)).toEqual(["agency_action"]);
  });
});
