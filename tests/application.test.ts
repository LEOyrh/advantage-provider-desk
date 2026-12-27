// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import {
  EMPTY, MOST, ORGANIZATION_STEPS, PERSON_STEPS, SAMPLE_DOCTORS, SAMPLE_ORGANIZATIONS, STEPS, formOf, isDone, jobText, oneLine,
  openStep, printed, problemsIn, sameName, sampleAnswers, sampleOrganization, sharesOf, tidy, typedReadings, withJobs, type Answers,
  type StepId,
} from "@/domain/application";
import { fits, usable } from "@/domain/fields";
import { FACILITY_QUESTIONS, QUESTIONS, printForm } from "@/domain/form";
import { isGrounded } from "@/domain/ground";
import { couldBeReal } from "@/domain/npi";
import { hasSsn } from "@/domain/ssn";
import { CASES, MEMBERS } from "@/seed/world";

/** What the guided application accepts, one question at a time. */

const TODAY = "2026-12-28";
const DANA: Answers = {
  ...EMPTY,
  npi: "1990000094",
  name: "Dana Whitfield",
  otherName: "",
  birthDate: "1984-05-17",
  profession: "MD",
  specialty: "Family medicine",
  clinic: "Riverside Family Clinic",
  city: "Tulsa",
  employed: "yes",
  tribal: "no",
  jobs: [
    { from: "2021-06", to: "present", place: "Riverside Family Clinic, Tulsa" },
    { from: "2017-08", to: "2021-05", place: "Verdigris Valley Clinic, Claremore" },
  ],
  gapNote: "",
  boardCertified: "yes",
  controlledDrugs: "no",
  discipline: "no",
  disciplineNote: "",
  privileges: "no",
  privilegesNote: "",
  felony: "no",
  felonyNote: "",
  limits: "no",
  limitsNote: "",
  drugs: "no",
  drugsNote: "",
};
const WREN = sampleOrganization();
const says = (step: StepId, change: Partial<Answers>, of = DANA) => problemsIn(step, { ...of, ...change }, TODAY).map((p) => p.text).join(" ");

it("is done when every question that applies has a good answer", () => {
  expect(openStep(DANA, TODAY)).toBeNull();
  expect(openStep(EMPTY, TODAY)).toBe("npi");
  expect(openStep({ ...EMPTY, applicant: "organization" }, TODAY)).toBe("number");
});

it("asks one applicant nothing that is for the other", () => {
  for (const organization of SAMPLE_ORGANIZATIONS.map(sampleOrganization)) {
    expect(openStep(organization, TODAY)).toBeNull();
    expect(openStep({ ...organization, applicant: "person" }, TODAY)).toBe("npi");
  }
  expect(openStep({ ...DANA, applicant: "organization" }, TODAY)).toBe("number");
});

it("asks for every answer in exactly one step", () => {
  expect(["applicant", ...STEPS.flatMap((step) => [...step.fields])].sort()).toEqual(Object.keys(EMPTY).sort());
});

it.each(STEPS.map((step) => step.id))("does not call %s done while it is empty", (step) => {
  expect(isDone(step, EMPTY, TODAY)).toBe(false);
  const full = PERSON_STEPS.some((s) => s.id === step) ? DANA : WREN;
  const without = { ...full, ...Object.fromEntries(STEPS.find((s) => s.id === step)!.fields.map((field) => [field, EMPTY[field]])) };
  expect(openStep(without, TODAY)).toBe(step);
});

it.each<[StepId, Partial<Answers>, string]>([
  ["npi", { npi: "199000009" }, "10 digits"],
  ["npi", { npi: "19900000945" }, "10 digits"],
  ["you", { name: "Dana\nSigned: Somebody Else" }, "one line"],
  ["you", { name: "Dana\u2028Signed" }, "one line"],
  ["you", { name: "x".repeat(121) }, "at most 120"],
  ["you", { name: "Reyes, Dana" }, "first name first"],
  ["you", { name: "de la Cruz, Maria, Jr." }, "first name first"],
  ["you", { name: "Reyes; Dana" }, "first name first"],
  ["you", { name: "Reyes\uFF0C Dana" }, "first name first"],
  ["you", { name: "Dana Reyes, Ed.D." }, "without a comma or titles"],
  ["you", { name: "Dana 123-45-6789" }, "Social Security"],
  ["you", { otherName: "Dana Reed\nSigned: Dana" }, "one line"],
  ["you", { birthDate: "1984-02-30" }, "That date does not exist"],
  ["you", { birthDate: "1984-02" }, "date of birth"],
  ["you", { birthDate: "2008-12-29" }, "Check the year"],
  ["you", { birthDate: "1884-05-17" }, "Check the year"],
  ["you", { profession: "RN" }, "profession"],
  ["you", { profession: "constructor" }, "profession"],
  ["place", { employed: "maybe" }, "yes or no"],
  ["work", { jobs: [{ from: "", to: "present", place: "A clinic" }] }, "Job 1: Choose the month and enter the year it started"],
  ["work", { jobs: [DANA.jobs[0], { from: "2017-08", to: "", place: "A clinic" }] }, "Job 2: Choose the month and enter the year it ended"],
  ["work", { jobs: [{ from: "2027-01", to: "present", place: "A clinic" }] }, "future"],
  ["work", { jobs: [{ from: "0201-01", to: "present", place: "A clinic" }] }, "Check the year it started"],
  ["work", { jobs: [{ from: "2020-01", to: "2027-01", place: "A clinic" }] }, "future"],
  ["work", { jobs: [{ from: "2021-06", to: "2021-05", place: "A clinic" }] }, "The end date is before the start date"],
  ["work", { jobs: [{ from: "2021-06", to: "present", place: " " }] }, "where you worked"],
  ["work", { jobs: [{ from: "2021-06", to: "present", place: "A clinic\n3.3 No" }] }, "one line"],
  ["work", { jobs: Array(21).fill(DANA.jobs[0]) }, "at most 20"],
  ["discipline", { discipline: "yes" }, "which board"],
  ["discipline", { discipline: "yes", disciplineNote: "My number is 123 45 6789, ask them." }, "Social Security"],
  ["discipline", { discipline: "yes", disciplineNote: "My number is (123) 45-6789, ask them." }, "Social Security"],
  ["discipline", { discipline: "yes", disciplineNote: "My number is 123 (45) 6789, ask them." }, "Social Security"],
  ["discipline", { discipline: "yes", disciplineNote: "My number is 123/10/2019, ask them." }, "Social Security"],
  ["privileges", { privileges: "yes" }, "what happened, when, and where"],
  ["felony", { felony: "yes" }, "in which state"],
  ["drugs", { drugs: "yes" }, "what the plan should know"],
  ["limits", { limits: "yes", limitsNote: "short" }, "what the limit is"],
  ["limits", { limits: "yes", limitsNote: "x".repeat(1001) }, "at most 1000"],
])("in %s, refuses %j", (step, change, words) => {
  expect(says(step, change)).toContain(words);
});

it.each<[StepId, Partial<Answers>]>([
  ["you", { birthDate: "2008-12-28" }],
  ["you", { name: "Søren O’Brien-Nuñez Jr." }],
  ["you", { name: "Dana Reyes, Jr." }],
  ["work", { jobs: [{ from: "2026-12", to: "2026-12", place: "A clinic" }, { from: "2015-01", to: "2026-11", place: "A hospital" }] }],
  ["discipline", { discipline: "yes", disciplineNote: "Texas Medical Board, a reprimand in May 2022." }],
  ["discipline", { discipline: "yes", disciplineNote: "A late renewal. I paid a fine of $500 (10/2019)." }],
  ["discipline", { discipline: "yes", disciplineNote: "A late renewal. I paid a fine of $500 10/2019, no more." }],
])("in %s, takes %j", (step, change) => {
  expect(says(step, change)).toBe("");
});

describe("a gap in the work history", () => {
  const now = { from: "2023-06", to: "present", place: "Riverside Family Clinic" };
  const before = (to: string) => ({ jobs: [now, { from: "2017-08", to, place: "Verdigris Valley Clinic" }] });
  const gap = before("2022-11");
  it("is asked about on the spot, with its months", () => expect(says("work", gap)).toContain("from November 2022 to June 2023"));
  it("is fine with a reason", () => expect(says("work", { ...gap, gapNote: "I was home with a new baby." })).toBe(""));
  it("may be six months long without one", () => expect(says("work", before("2022-12"))).toBe(""));
  it("does not matter when it ended more than five years ago", () => expect(says("work", { jobs: [DANA.jobs[0], { from: "2010-01", to: "2015-01", place: "A clinic" }] })).toBe(""));
  it("counts from five years ago", () => expect(says("work", { jobs: [{ from: "2023-01", to: "present", place: "A clinic" }] })).toContain("from December 2021 to January 2023"));
  it("is asked about every gap, not only the first", () => {
    const jobs = [now, { from: "2022-08", to: "2022-09", place: "A clinic" }, { from: "2017-08", to: "2021-12", place: "A hospital" }];
    expect(says("work", { jobs })).toContain("No job is listed from December 2021 to August 2022, and from September 2022 to June 2023.");
  });
  it("forgets the reason when it becomes another gap", () => {
    const answers = tidy({ ...DANA, ...gap, gapNote: "I was home with a new baby." }, TODAY);
    expect(withJobs(answers, [...answers.jobs, { from: "2010-01", to: "2012-01", place: "Before" }], TODAY).gapNote).toBe("I was home with a new baby.");
    expect(withJobs(answers, [...answers.jobs, { from: "2023-01", to: "2023-05", place: "Between" }], TODAY).gapNote).toBe("");
    expect(withJobs(answers, answers.jobs.slice(0, 1), TODAY).gapNote).toBe("");
  });
  it("waits until the jobs themselves are right", () => expect(says("work", { jobs: [{ from: "2023-01", to: "", place: "A clinic" }] })).not.toContain("No job is listed"));
});

it("can sign every made-up doctor on any day", () => {
  for (const doctor of SAMPLE_DOCTORS) for (const day of ["2026-12-22", "2027-01-31", "2028-02-29", "2031-07-04"]) {
    expect(openStep(sampleAnswers(day, doctor), day)).toBeNull();
    expect(tidy(sampleAnswers(day, doctor), day)).toEqual(sampleAnswers(day, doctor));
  }
});

it("has made-up doctors whose numbers nobody can have", () => {
  expect(new Set(SAMPLE_DOCTORS.map((d) => d.npi)).size).toBe(SAMPLE_DOCTORS.length);
  for (const { npi } of SAMPLE_DOCTORS) expect(couldBeReal(npi), npi).toBe(false);
  for (const { orgNpi } of SAMPLE_ORGANIZATIONS) expect(couldBeReal(orgNpi!), orgNpi).toBe(false);
});

it("writes a job the way the rules read one", () => {
  for (const job of DANA.jobs) expect(fits("job", { value: jobText(job), quote: "" })).toBe(true);
});

describe("the form that gets signed", () => {
  const everything: Answers = {
    ...DANA,
    otherName: "Dana Reed",
    discipline: "yes", disciplineNote: "Texas Medical Board, a reprimand in May 2022.",
    privileges: "yes", privilegesNote: "A hospital in Tulsa did not renew them in 2020.",
    felony: "yes", felonyNote: "Tax fraud in Texas in 2009.",
    limits: "yes", limitsNote: "I cannot stand for more than an hour.",
    drugs: "yes", drugsNote: "I am in a treatment program now.",
    jobs: [DANA.jobs[0], { from: "2017-08", to: "2020-05", place: "Verdigris Valley Clinic, Claremore" }],
    gapNote: "I was home with a new baby.",
  };

  it("has every word someone typed", () => {
    const page = printForm(formOf(everything, TODAY));
    for (const step of PERSON_STEPS) for (const field of step.fields) {
      const value = everything[field];
      if (typeof value === "string" && !["yes", "no", "MD"].includes(value)) expect(page, field).toContain(value);
    }
    for (const job of everything.jobs) expect(page).toContain(job.place);
  });

  it.each([["plain", DANA], ["with everything", everything], ["the made-up doctor", sampleAnswers(TODAY)], ["accents", { ...DANA, name: "Søren O’Brien-Nuñez Jr.", clinic: "Clínica 24/7" }]])("shows each answer in words the rules can use: %s", (_, answers) => {
    const page = printForm(formOf(answers, TODAY));
    const readings = typedReadings(answers, TODAY);
    expect(readings.map((r) => r.field)).toEqual(["full_name", "npi", "attestation_date", ...QUESTIONS.map((q) => q.field), ...answers.jobs.map(() => "job")]);
    for (const reading of readings) {
      expect(isGrounded(page, reading), JSON.stringify(reading)).toBe(true);
      expect(usable({ ...reading, id: "", documentId: "", readBy: "person", reader: "", grounded: true }), reading.field).toBe(true);
    }
  });

  it("shows every name and job it accepts in words the rules can use, however odd", () => {
    const PIECES = ["2019-2021", "2019-12", "2019-12-4", "2020-01-15", "2019-00", "12019-12", "05/2019", "5/6/2020", "/2020", "24/7", "1,000", ",123", "7", "0", "Dec 5, 2019", "May 2020", "Yes", "no", "to", "at", "present", "MD", "St.", "’s", "“A”", "İ", "Σ", "ß", "é", "(", ")", "-", "/", ".", "%", "\u00a0"];
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let accepted = 0;
    for (let i = 0; i < 4000; i += 1) {
      const odd = Array.from({ length: 1 + pick(5) }, () => PIECES[pick(PIECES.length)]).join(["", " "][pick(2)]);
      // A comma belongs in a place, and not in a name.
      const answers = tidy({ ...DANA, name: odd.replaceAll(",", " "), jobs: [{ ...DANA.jobs[0], place: odd }, DANA.jobs[1]] }, TODAY);
      if (openStep(answers, TODAY)) continue;
      accepted += 1;
      const page = printForm(formOf(answers, TODAY));
      for (const reading of typedReadings(answers, TODAY)) if (!isGrounded(page, reading)) throw new Error(`not grounded: ${JSON.stringify(reading)}`);
    }
    expect(accepted).toBeGreaterThan(3000);
  });

  it("asks nothing with a yes or a no in it, which the quote check would take for the answer", () => {
    for (const { text } of [...QUESTIONS, ...FACILITY_QUESTIONS]) expect(text).not.toMatch(/\b(yes|no)\b/i);
  });

  it("says that it is not signed until it is", () => {
    expect(printForm(formOf(DANA, null))).toContain("Not signed yet.");
    expect(printForm(formOf(DANA, null))).not.toContain("Date signed");
  });
});

describe("the form of an organization", () => {
  const ASHGROVE = sampleOrganization(SAMPLE_ORGANIZATIONS[1]);
  const everything: Answers = { ...ASHGROVE, barred: "yes", barredNote: "Delia Farrow was convicted of false billing in Kansas in 2001.", agencyAction: "yes", agencyActionNote: "Medicare ended the agreement for four months in 2019." };

  it("has every word someone typed", () => {
    const page = printed(everything, TODAY);
    for (const step of ORGANIZATION_STEPS) for (const field of step.fields) {
      const value = everything[field];
      if (typeof value === "string" && !["yes", "no"].includes(value)) expect(page, field).toContain(value);
    }
    for (const site of everything.sites) expect(page).toContain(`${site.name}, ${site.city}, Oklahoma`);
    for (const owner of everything.owners) expect(page).toContain(`${owner.name}, ${owner.share}%`);
    expect(page).toContain("Authorized officer: Delia Farrow, Administrator");
  });

  it.each([["the made-up hospital", WREN], ["with owners", ASHGROVE], ["with everything", everything], ["accents", { ...ASHGROVE, orgName: "Clínica Señora 24/7 LLC", owners: [{ name: "Søren O’Brien-Nuñez", share: "12.5" }] }]])(
    "shows each answer in words the rules can use: %s",
    (_, answers) => {
      const page = printed(answers, TODAY);
      const readings = typedReadings(answers, TODAY);
      expect(readings.map((r) => r.field)).toEqual(["legal_name", "npi", "attestation_date", "agency_action", "barred_people", ...(answers.owners.length > 0 ? answers.owners : ["nobody"]).map(() => "owner")]);
      for (const reading of readings) {
        expect(isGrounded(page, reading), JSON.stringify(reading)).toBe(true);
        expect(usable({ ...reading, id: "", documentId: "", readBy: "person", reader: "", grounded: true }), reading.field).toBe(true);
      }
    },
  );

  it("shows every name it accepts in words the rules can use, however odd", () => {
    const PIECES = ["2019-12", "24/7", "1,000", ",123", "7", "0", "35%", "%", "Yes", "no", "nobody", "LLC", "St.", "’s", "“A”", "İ", "ß", "é", "(", ")", "-", "/", ".", ",", "\u00a0"];
    let seed = 11;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let accepted = 0;
    for (let i = 0; i < 4000; i += 1) {
      const odd = Array.from({ length: 1 + pick(5) }, () => PIECES[pick(PIECES.length)]).join(["", " "][pick(2)]);
      const answers = tidy({ ...ASHGROVE, orgName: odd, owners: [{ name: odd, share: String(5 + pick(90)) }] }, TODAY);
      if (openStep(answers, TODAY)) continue;
      accepted += 1;
      const page = printed(answers, TODAY);
      for (const reading of typedReadings(answers, TODAY)) {
        const kept = { ...reading, id: "", documentId: "", readBy: "person" as const, reader: "", grounded: true };
        if (!isGrounded(page, reading) || !usable(kept)) throw new Error(`not usable: ${JSON.stringify(reading)}`);
      }
    }
    expect(accepted).toBeGreaterThan(3000);
  });

  it("says that it is not signed until it is", () => {
    expect(printed(WREN, null)).toContain("Not signed yet.");
    expect(printed(WREN, TODAY)).toContain("Date signed: December 28, 2026");
  });
});

describe("who owns it", () => {
  const owners = (...shares: [string, string][]) => shares.map(([name, share]) => ({ name, share }));

  it.each<[string, [string, string][], string]>([
    ["nobody at all, and no word about it", [], "or check the box that says nobody does"],
    ["a share that is a word", [["Delia Farrow", "half"]], "Owner 1: Enter the share as a number"],
    ["more than there is", [["Delia Farrow", "101"]], "Owner 1: The share cannot be more than 100%"],
    ["too little to be asked about", [["Delia Farrow", "60"], ["A cousin", "4.99"]], "Owner 2: Only list owners with 5% or more"],
    ["the same one twice", [["Delia Farrow", "60"], ["delia  farrow", "10"]], "delia  farrow is listed twice"],
    ["a line break, which could pass for the next owner", [["Delia Farrow\n  2. Somebody Else", "60"]], "on one line"],
    ["a Social Security number", [["Delia Farrow 123-45-6789", "60"]], "Social Security"],
    ["too many", Array.from({ length: MOST + 1 }, (_, i) => [`Owner number ${i}`, "5"]), "at most 20"],
  ])("does not take %s", (_, list, words) => expect(says("owners", { owners: owners(...list), noOwners: "" }, WREN)).toContain(words));

  it("takes a tick for nobody, and owners together with more than all of it", () => {
    expect(says("owners", { owners: [], noOwners: "yes" }, WREN)).toBe("");
    const through = owners(["A holding", "100"], ["Delia Farrow", "62.5"]);
    expect(says("owners", { owners: through }, WREN)).toBe("");
    expect(sharesOf(through)).toBe(162.5);
  });

  it("drops the tick once somebody is on the list, so the form never says both", () => {
    expect(tidy({ ...WREN, noOwners: "yes", owners: owners(["Delia Farrow", " 60 % "]) }, TODAY)).toMatchObject({ noOwners: "", owners: [{ name: "Delia Farrow", share: "60" }] });
  });

  it.each<[StepId, Partial<Answers>, string]>([
    ["number", { orgNpi: "19900" }, "This one has 5"],
    ["organization", { orgName: "" }, "legal name"],
    ["organization", { orgType: "Bakery" }, "Choose the type of organization"],
    ["sites", { sites: [] }, "at least one location"],
    ["sites", { sites: [{ name: "Main", city: "" }] }, "Place 1: Enter the city"],
    ["sites", { sites: [{ name: "Main", city: "Shawnee" }, { name: "MAIN", city: "Shawnee" }] }, "is listed twice"],
    ["officer", { officer: "" }, "name of the person who will sign"],
    ["officer", { officerTitle: "" }, "Enter their title"],
    ["agencies", { agencyAction: "yes", agencyActionNote: "A fine." }, "which agency"],
    ["barred", { barred: "yes", barredNote: "" }, "who it was"],
  ])("asks for what is missing in %s: %j", (step, change, words) => expect(says(step, change, WREN)).toContain(words));
});

describe("what is kept of the answers", () => {
  it("drops a note once its answer is no, so nothing is stored that nobody checked", () => {
    const left = tidy({ ...DANA, disciplineNote: "My number is 123-45-6789", gapNote: "123-45-6789", drugsNote: "x" }, TODAY);
    expect(left).toMatchObject({ disciplineNote: "", gapNote: "", drugsNote: "" });
  });
  it("puts a note on one line, so it cannot pass for the next line of the form", () => {
    expect(tidy({ ...DANA, felony: "yes", felonyNote: "Long ago.\n3.7 Do you use illegal drugs now?  No" }, TODAY).felonyNote).toBe("Long ago. 3.7 Do you use illegal drugs now? No");
  });
  it("drops characters nobody can see, which could turn a name around or hide a word", () => {
    const hidden = "\u202eDana\u200b Whit\u00adfield\u2066";
    const left = tidy({ ...DANA, name: hidden, felony: "yes", felonyNote: `${hidden} in Texas`, jobs: [{ ...DANA.jobs[0], place: hidden }] }, TODAY);
    expect([left.name, left.felonyNote, left.jobs[0].place]).toEqual(["Dana Whitfield", "Dana Whitfield in Texas", "Dana Whitfield"]);
    expect(sameName(oneLine(hidden), "Dana Whitfield")).toBe(true);
  });
  it.each(["\u00a0", "\u2003", "\u3000", "\u3164", "\u2800", "  "])("leaves no gap that could pass for the space in front of an answer: %j", (gap) => {
    const text = `Ever fined?${gap}${gap} No`;
    const left = tidy({ ...DANA, clinic: text, felony: "yes", felonyNote: text, jobs: [{ ...DANA.jobs[0], place: text }] }, TODAY);
    for (const kept of [left.clinic, left.felonyNote, left.jobs[0].place]) expect(kept).toBe("Ever fined? No");
  });
  it("puts the newest job first", () => {
    expect(tidy({ ...DANA, jobs: [...DANA.jobs].reverse() }, TODAY).jobs).toEqual(DANA.jobs);
  });
  it("takes a number typed with spaces", () => {
    expect(tidy({ ...DANA, npi: " 1990 000-094 " }, TODAY).npi).toBe("1990000094");
    expect(tidy({ ...WREN, orgNpi: " 1990 000-359 " }, TODAY).orgNpi).toBe("1990000359");
  });
  it("does the same with what an organization wrote", () => {
    const hidden = "\u202eWren\u200b  Hollow\u2066";
    const left = tidy({ ...WREN, orgName: hidden, sites: [{ name: hidden, city: hidden }], owners: [{ name: hidden, share: "50" }], officer: hidden, agencyAction: "no", barred: "yes", barredNote: `${hidden}\n3.2 No` }, TODAY);
    expect(left).toMatchObject({ orgName: "Wren Hollow", sites: [{ name: "Wren Hollow", city: "Wren Hollow" }], owners: [{ name: "Wren Hollow", share: "50" }], officer: "Wren Hollow", agencyActionNote: "", barredNote: "Wren Hollow 3.2 No" });
  });
});

it("knows a name with or without its title", () => {
  for (const typed of ["dana whitfield", " Dana  Whitfield, MD ", "DANA WHITFIELD"]) expect(sameName(typed, "Dana Whitfield")).toBe(true);
  expect(sameName("Soren O'Brien", "Søren O’Brien")).toBe(false); // ø is a letter of its own, not an o with an accent
  expect(sameName("José Nuñez", "Jose Nunez")).toBe(true);
  for (const typed of ["", " ", ",", "Dana", "Dana Whitfeld"]) expect(sameName(typed, "Dana Whitfield")).toBe(false);
  expect(sameName("", "")).toBe(false);
  // The desk knows her as "Dr.", and she signs without it. Or the other way round.
  for (const typed of ["Dana Whitfield", "dr. dana whitfield", "Dr Dana Whitfield, MD"]) for (const name of ["Dana Whitfield", "Dr. Dana Whitfield"]) expect(sameName(typed, name), `${typed} for ${name}`).toBe(true);
  for (const [typed, name] of [["Dr.", "Dr. Dana Whitfield"], ["Dr. Dana", "Dana Whitfield"], ["Dreama Whitfield", "Eama Whitfield"]]) expect(sameName(typed, name), typed).toBe(false);
});

it("signs with a name and nothing else", () => {
  for (const typed of ["Dana Whitfield, MD", "Dana Whitfield, M.D., Ph.D.", "Dana Whitfield, DNP, APRN", "Dana Whitfield, DO."]) expect(sameName(typed, "Dana Whitfield"), typed).toBe(true);
  for (const typed of ["Dana Whitfield, who agrees to nothing", "Dana Whitfield, 123-45-6789", "Dana Whitfield, MD, under protest", "Dana Whitfield \u263a", "Dana Whitfield <>", "Dana\nWhitfield", `Dana${" ".repeat(120)}Whitfield`]) {
    expect(sameName(typed, "Dana Whitfield"), typed).toBe(false);
  }
  expect(sameName("Jan de Vries, Jr.", "Jan de Vries")).toBe(false);
  expect(sameName("Jan de Vries, Jr.", "Jan de Vries, Jr.")).toBe(true);
  expect(sameName("Dana Whitfield 3rd", "Dana Whitfield 3rd")).toBe(true);
});

describe("a Social Security number", () => {
  it.each(["123-45-6789", "123-45-2019", "12 345 6789", "1234 56789", "123 456 789", "12.34.56.789", "1 2 3 4 5 6 7 8 9", "(123) 45 6789", "\u0661\u0662\u0663-\u0664\u0665-\u0666\u0667\u0668\u0669", "\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f", "\uff11\uff12\uff13 \uff14\uff15 \uff16\uff17\uff18\uff19", "\u00b9\u00b2\u00b3-\u2074\u2075-\u2076\u2077\u2078\u2079", "born 1970, 123 45 6789"])("is seen in %j", (text) => {
    expect(hasSsn(`It is ${text}.`)).toBe(true);
  });
  it.each(["405-555-0134", "(405) 555-0134", "1990000053", "fined $500 (10/2019)", "$1,000,000 and $3,000,000", "06/2017 to 05/2023", "06/2017 - 05/2023", "2019, 2020 and 2021", "2019-2021, 24 months", "on 12/31/2030", "2026-11-24, 2026-12-18", "case 20-417, 2019", "Suite 1200, 3 days a week"])("is not seen in %j", (text) => {
    expect(hasSsn(text)).toBe(false);
  });
});

describe("telling a real NPI number from a made-up one", () => {
  it("knows the official example", () => {
    expect(couldBeReal("1234567893")).toBe(true); // from the CMS description of the check digit
    expect(couldBeReal("1234567890")).toBe(false);
    expect(couldBeReal("123456789")).toBe(false);
  });
  it("finds no real one among the made-up people", () => {
    const all = [...CASES, ...MEMBERS].map((entry) => entry.subject.npi);
    expect(all.length).toBeGreaterThan(5);
    expect(all.filter(couldBeReal)).toEqual([]);
    expect(couldBeReal(DANA.npi)).toBe(false);
    expect(couldBeReal(sampleAnswers(TODAY).npi)).toBe(false);
    expect(all).not.toContain(sampleAnswers(TODAY).npi);
  });
});
