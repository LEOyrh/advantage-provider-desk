// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { evaluate, type Line } from "@/domain/evaluate";
import { entriesOf } from "@/domain/feed";
import { readMonth, sortAnswers } from "@/domain/monitor";
import type { RosterLine } from "@/domain/roster";
import { compareRoster, type Row } from "@/domain/roster-list";
import { confirmedIn } from "@/domain/stops";
import type { CaseFile, Elsewhere, Outcome, SourceAnswer, SourceCheck, Subject } from "@/domain/types";
import { canAsk, canAskAgain } from "@/seed/build";
import { doctor, file, hospital, license, line, member, named, said, says, world } from "./support/world";

/**
 * Every short history of a stop. A test of one story finds the mistake somebody thought of. Here a list, two people and a
 * committee do what they can do in every order, and each time what claims hears is worked out a second way: from nothing but
 * what happened.
 */

const START = "2027-01-04";
const JOINED = "2024-01-01";
/** Two people on the list with the same name. One of them is our doctor. */
const [HERSELF, NAMESAKE] = named("2019-01-01", "2009-05-05").matches!;
type Who = "herself" | "namesake";
const ENTRY = { herself: HERSELF, namesake: NAMESAKE };
const list = (...who: Who[]): SourceAnswer => (who.length > 0 ? { found: true, matches: who.map((one) => ENTRY[one]) } : { found: false });

interface Desk {
  day: string;
  files: CaseFile[];
  /** What the list said the last time. */
  last: Who[];
  // What happened, in this order, for working it out the second way.
  heard: { names: Who[]; on: string; at: number }[];
  ruled: { who: Who; outcome: Outcome; on: string; at: number }[];
  confirmed: { on: string; at: number }[];
  approved: { on: string; at: number }[];
}
/** How many things have happened so far. */
const count = ({ heard, ruled, confirmed, approved }: Desk) => heard.length + ruled.length + confirmed.length + approved.length;

/** The way the database works it out, see \`confirmed_about\` in 014_feed.sql. */
function confirmedAbout(files: CaseFile[]): Elsewhere[] {
  const approvals = files.flatMap((f) => (f.record.subject.id === doctor.id && f.decision?.outcome === "approved" ? [f.decision.decidedOn] : []));
  const all = files.flatMap((f) => confirmedIn(f).map((one) => ({ line: "exclusion", place: f.record.subject.id === doctor.id ? null : f.record.subject.name, on: one.on })));
  return all.filter((one) => !approvals.some((day) => day > one.on)).sort((a, b) => b.on.localeCompare(a.on)).slice(0, 1);
}
const who = (files: CaseFile[]): Subject => ({ ...doctor, confirmed: confirmedAbout(files) });
/** Everybody's files, the open one with the doctor as they are today. */
const current = (files: CaseFile[]) => files.map((f) => (f.record.subject.id === doctor.id && !f.decision ? { ...f, record: { ...f.record, subject: who(files) } } : f));
const openOf = ({ files }: Desk) => current(files).find((f) => f.record.subject.id === doctor.id && !f.decision);
const replace = (desk: Desk, open: CaseFile): Desk => ({ ...desk, files: desk.files.map((f) => (f.record.id === open.record.id ? open : f)) });
const exclusion = (open: CaseFile | undefined, day: string): Line | undefined => open && evaluate(open, day).lines.find((l) => l.id === "exclusion");

function take(desk: Desk, ...names: Who[]): Desk {
  const check = said("exclusion", list(...names), { on: desk.day });
  const { open, add } = sortAnswers(who(desk.files), [check], current(desk.files), desk.day);
  const files = add.length === 0 ? desk.files : open ? desk.files.map((f) => (f.record.id === open.record.id ? { ...f, checks: [...f.checks, check] } : f)) : [...desk.files, file(doctor, [check])];
  return { ...desk, files, last: names, heard: [...desk.heard, { names, on: desk.day, at: count(desk) }] };
}

/** What the database asks for before it takes an approval, see \`guard_confirmed_before\`. */
const databaseSays = (open: CaseFile) =>
  (open.record.subject.confirmed ?? []).every(({ on }) => {
    const ruled = open.resolutions.some((r) => r.outcome === "not_the_same_person" && r.resolvedOn > on);
    return open.checks.some((c) => c.answer && c.checkedOn > on && (c.answer.found === false || ruled));
  });

/** Null when nobody can do it now. */
const EVENTS: Record<string, (desk: Desk) => Desk | null> = {
  "the list has nothing": (desk) => take(desk),
  "the list has her": (desk) => take(desk, "herself"),
  "the list has a namesake": (desk) => take(desk, "namesake"),
  "the list has both": (desk) => take(desk, "namesake", "herself"),
  "somebody asks again, and it has nothing": (desk) => askAgain(desk),
  "somebody asks again, and it has her": (desk) => askAgain(desk, "herself"),
  "somebody says it is someone else": (desk) => rule(desk, "not_the_same_person"),
  "somebody says it is her": (desk) => rule(desk, "same_person"),
  "it is confirmed where she works": (desk) => {
    const works = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: true, leftOn: null }] };
    const theirs = file(works, [said("staff_exclusion", list("herself"), { target: doctor.npi, on: desk.day })], { settled: { [`staff_exclusion:${doctor.npi}/possible_match`]: "same_person" }, settledOn: desk.day });
    // Her own file has to hear of it the same day. The list says what it said the last time, or it has her.
    return take({ ...desk, files: [...desk.files, theirs], confirmed: [...desk.confirmed, { on: desk.day, at: count(desk) }] }, ...(desk.last.length > 0 ? desk.last : (["herself"] as const)));
  },
  "the committee approves": (desk) => {
    let open = openOf(desk);
    if (!open) return null;
    const about = exclusion(open, desk.day)!;
    if (about.state === "review") open = { ...open, reviews: [...open.reviews, { id: "v", lineId: about.id, fingerprint: about.fingerprint, reviewedBy: "nora", reviewedOn: desk.day }] };
    const state = evaluate(open, desk.day);
    if (state.barred.length > 0 || state.lines.some((l) => l.state !== "done")) return null;
    if (!databaseSays(open)) throw new Error("The app would let the committee sign, and the database would refuse it.");
    return { ...replace(desk, { ...open, decision: { outcome: "approved", decidedOn: desk.day, evidence: { record: open.record } } as CaseFile["decision"] }), approved: [...desk.approved, { on: desk.day, at: count(desk) }] };
  },
  "a night goes by": (desk) => ({ ...desk, day: addDays(desk.day, 1) }),
  "two months go by": (desk) => ({ ...desk, day: addDays(desk.day, 61) }),
};

function askAgain(desk: Desk, ...names: Who[]): Desk | null {
  const open = openOf(desk);
  const about = exclusion(open, desk.day);
  if (!open || !about || !(canAsk(about) || canAskAgain(about))) return null;
  const asked = { ...open, checks: [...open.checks, said("exclusion", list(...names), { on: desk.day })] };
  return { ...replace(desk, asked), last: names, heard: [...desk.heard, { names, on: desk.day, at: count(desk) }] };
}

function rule(desk: Desk, outcome: Outcome): Desk | null {
  const open = openOf(desk);
  const about = exclusion(open, desk.day);
  const finding = about?.findings.find((f) => f.kind === "possible_match" && !f.resolution);
  if (!open || !finding || about!.confirmed) return null;
  // The command says that this has to wait until tomorrow.
  if (outcome === "not_the_same_person" && about!.elsewhere && desk.day <= about!.elsewhere.on) return null;
  const whose = (Object.keys(ENTRY) as Who[]).find((one) => finding.detail.includes(ENTRY[one].name))!;
  const r = { id: "r", findingId: finding.id, fingerprint: finding.fingerprint, sameAs: finding.sameAs, outcome, reason: "Compared it.", identityCheck: "Compared the number.", resolvedBy: "nora", resolvedOn: desk.day };
  return { ...replace(desk, { ...open, resolutions: [...open.resolutions, r] }), ruled: [...desk.ruled, { who: whose, outcome, on: desk.day, at: count(desk) }], confirmed: outcome === "same_person" ? [...desk.confirmed, { on: desk.day, at: count(desk) }] : desk.confirmed };
}

/** What claims has to hear, from nothing but what happened. */
function expected({ heard, ruled, confirmed, approved }: Desk): [string, string] | [string] {
  const last = confirmed.at(-1)?.on ?? "";
  if (last && !approved.some(({ on }) => on > last)) return ["do_not_pay"];
  // Whoever confirmed it has answered for every name until then, and what was compared until then does not count any more.
  const answers = heard.filter((one) => one.on > last && one.at > (approved.at(-1)?.at ?? -1));
  const isRuled = (name: Who, from = -1) => ruled.some((r) => r.who === name && r.on > last && r.at > from);
  // A name that was ruled out in an earlier review opens nothing. Once a file is open, it stands on its own feet.
  const opened = answers.find(({ names, at }) => names.some((name) => !ruled.some((r) => r.who === name && r.on > last && r.at < at)));
  if (opened && answers.some(({ names, at }) => at >= opened.at && names.some((name) => !isRuled(name, opened.at)))) return ["on_hold"];
  return ["in_network", confirmed.map((c) => approved.map((a) => a.on).filter((on) => on > c.on)[0]).reduce((a, b) => (a > b ? a : b), JOINED)];
}
const claimsHears = (desk: Desk) => says(world({ files: desk.files, today: desk.day })).a;

/** Goes through every order of these events, this many of them, and each different desk only once. */
function* histories(steps: number, events: string[]): Generator<{ desk: Desk; story: string[] }> {
  let now: { desk: Desk; story: string[] }[] = [{ desk: { day: START, files: [], last: [], heard: [], ruled: [], confirmed: [], approved: [] }, story: [] }];
  const seen = new Set<string>();
  const looksLike = ({ day, files, last }: Desk) =>
    JSON.stringify([day, last, files.map((f) => [f.record.subject.id, f.checks.map((c) => [c.checkedOn, c.answer]), f.resolutions.map((r) => [r.sameAs, r.outcome, r.resolvedOn]), f.decision?.decidedOn])]);
  for (let step = 0; step < steps; step += 1) {
    const next: typeof now = [];
    for (const { desk, story } of now)
      for (const what of events) {
        const after = EVENTS[what](desk);
        if (!after || seen.has(looksLike(after))) continue;
        seen.add(looksLike(after));
        const one = { desk: after, story: [...story, what] };
        next.push(one);
        yield one;
      }
    now = next;
  }
}

const FEW = ["the list has nothing", "the list has her", "somebody says it is someone else", "it is confirmed where she works", "the committee approves", "a night goes by"];

describe("every short history of a name on the exclusion list", () => {
  // Everything that can happen, and a longer look at what matters most: excluded, taken back, and excluded again.
  const all = [...histories(4, Object.keys(EVENTS)), ...histories(6, FEW)];

  it("covers what can happen, and more than one way out", () => {
    expect(all.length).toBeGreaterThan(2000);
    for (const what of Object.keys(EVENTS)) expect(all.some(({ story }) => story.includes(what)), what).toBe(true);
    expect(new Set(all.map(({ desk }) => expected(desk)[0]))).toEqual(new Set(["do_not_pay", "on_hold", "in_network"]));
    // Somebody was excluded, and is paid again.
    expect(all.some(({ desk }) => desk.confirmed.length > 0 && expected(desk)[0] === "in_network")).toBe(true);
  });

  it("ends in what claims hears, and never in anything else", () => {
    const wrong = all.flatMap(({ desk, story }) => {
      const [status, since] = expected(desk);
      const [is, from] = claimsHears(desk);
      return is === status && (since === undefined || from === since) ? [] : [`${story.join(", ")}: it should say ${status} ${since ?? ""}, and says ${is} ${from}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("shows on the file what keeps them from being paid, so that somebody can do something about it", () => {
    const wrong = all.flatMap(({ desk, story }) => {
      const open = openOf(desk);
      const state = open && evaluate(open, desk.day);
      const [status] = expected(desk);
      if (status === "in_network") return [];
      if (!state) return [`${story.join(", ")}: ${status}, and there is no file`];
      // Too old means that the next thing to do is to ask again.
      if (status === "on_hold") return state.findings.some((f) => (f.kind === "possible_match" || f.kind === "out_of_date") && !f.resolution) ? [] : [`${story.join(", ")}: on hold, and nothing on the file is open`];
      return state.route === "committee" ? [] : [`${story.join(", ")}: the medical director could end this alone`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("always has a way out, unless it was confirmed on their own file", () => {
    const wrong = all.flatMap(({ desk, story }) => {
      if (desk.ruled.some((r) => r.outcome === "same_person")) return [];
      let now = EVENTS["the list has nothing"](EVENTS["a night goes by"](desk)!)!;
      for (let left = 5; left > 0; left -= 1) now = rule(now, "not_the_same_person") ?? now;
      now = EVENTS["the committee approves"](now) ?? now;
      const [status, since] = claimsHears(now);
      return status === "in_network" && since === expected(now)[1] ? [] : [`${story.join(", ")}: still ${status} since ${since}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

/** Every row of this many, each one of these. */
const rowsOf = <T>(items: T[], length: number): T[][] => (length === 0 ? [[]] : rowsOf(items, length - 1).flatMap((row) => items.map((item) => [...row, item])));
const upTo = <T>(items: T[], length: number) => Array.from({ length }, (_, i) => rowsOf(items, i + 1)).flat();
const day = (i: number, apart = 3) => addDays(START, i * apart);

describe("a license from another state, which a tribal clinic may take", () => {
  it("is asked about where it was given out, also on a file without a copy of it", () => {
    const from = (...sources: ("tx_medical_board" | "ok_medical_board")[]) =>
      evaluate(file(doctor, sources.map((source, i) => said("license", license("Suspended"), { source, target: "a", on: day(i) }))), day(3)).lines[0].source;
    expect([from("tx_medical_board"), from("ok_medical_board")]).toEqual(["tx_medical_board", "ok_medical_board"]);
  });
});

describe("every short history of a license", () => {
  /** What the board says, or two people who look it up by hand. Nobody can say afterwards that a suspension was never there. */
  const LOOKS = { active: ["Active"], suspended: ["Suspended"], "no answer": [null], "Nora sees active": ["Active", "nora"], "Nora sees suspended": ["Suspended", "nora"], "Ike sees active": ["Active", "ike"], "Ike sees suspended": ["Suspended", "ike"] } as const;
  type Look = keyof typeof LOOKS;
  const checked = (story: Look[], apart: number) =>
    story.map((look, i): SourceCheck => {
      const [status, by] = LOOKS[look];
      return said("license", status && license(status), { source: "ok_medical_board", target: "a", on: day(i, apart), by });
    });
  const stories = upTo(Object.keys(LOOKS) as Look[], 4).flatMap((story) => [3, 50].map((apart) => ({ story, apart })));
  /** Two people who saw the same are as good as the board. */
  const stopped = (story: Look[]) => story.includes("suspended") || (story.includes("Nora sees suspended") && story.includes("Ike sees suspended"));

  it("goes to the committee when it was ever suspended, whoever says that it is fine now", () => {
    const wrong = stories.flatMap(({ story, apart }) => {
      const one = evaluate(file(doctor, checked(story, apart)), day(story.length - 1, apart));
      const isOpen = ["check", "confirm"].includes(one.lines[0].state);
      return stopped(story) && !isOpen && !(one.route === "committee" && one.findings.some((f) => f.kind === "not_in_effect" || f.kind === "board_action")) ? [story.join(", ")] : [];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
  it("holds the bills from the first day of that until somebody has decided, and never without it", () => {
    const wrong = stories.flatMap(({ story, apart }) => {
      const is = says(world({ files: [file(doctor, checked(story, apart))], today: day(story.length - 1, apart) })).a[0];
      return is === (stopped(story) ? "on_hold" : "in_network") ? [] : [`${story.join(", ")}: ${is}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe.each([["discipline", "board_action"], ["claims_history", "claims_history"]] as const)("every short history of %s", (requirement, kind) => {
  const [A, B] = [{ on: "2025-02-02", text: "Reprimand." }, { on: "2026-03-03", text: "Fine." }];
  const answers = [[], [A], [B], [B, A]].map((actions): SourceAnswer => ({ found: true, name: doctor.name, number: "1", actions }));
  const at = (story: SourceAnswer[], settled = 0) => {
    const checks = story.map((answer, i) => said(requirement, answer, { source: requirement === "discipline" ? "fsmb" : "npdb", on: day(i) }));
    const then = settled > 0 ? file(doctor, checks.slice(0, settled)) : null;
    const resolutions = then ? evaluate(then, day(settled - 1)).findings.map((f, i) => ({ id: `r${i}`, findingId: f.id, fingerprint: f.fingerprint, sameAs: f.sameAs, outcome: "for_committee" as const, reason: "For them to weigh.", identityCheck: null, resolvedBy: "nora", resolvedOn: day(settled - 1) })) : [];
    return evaluate({ ...file(doctor, checks), resolutions }, day(story.length - 1)).findings.filter((f) => f.kind === kind);
  };
  const seen = (story: SourceAnswer[]) => [A, B].filter((one) => story.some((answer) => answer.actions!.includes(one)));

  it("keeps everything that was ever reported on the file, once", () => {
    for (const story of upTo(answers, 4)) expect(at(story).length, JSON.stringify(story.map((a) => a.actions))).toBe(kind === "board_action" ? seen(story).length : Math.min(1, seen(story).length));
  });
  it("asks nobody twice about the same, and asks about what is new", () => {
    for (const story of upTo(answers, 4).filter((s) => s.length > 1)) {
      const before = seen(story.slice(0, 1));
      const open = at(story, 1).filter((f) => !f.resolution).length;
      const fresh = seen(story).length - before.length;
      // What the Data Bank says stays closed, so its reports are one problem.
      expect(open, JSON.stringify(story.map((a) => a.actions))).toBe(kind === "board_action" ? fresh : Math.min(1, fresh));
    }
  });
});

describe("every short history of a roster", () => {
  /** What a list says about her: not there, there without a day, there since years ago, there since this week. */
  type Said = "gone" | "there" | "since years" | "since this week";
  const YEARS = "2024-02-05";
  const played = (story: Said[], place: string) => {
    let roster: RosterLine[] = [];
    story.forEach((what, i) => {
      const today = day(i, 7);
      const row: Row = { npi: doctor.npi, name: doctor.name, profession: "MD", locationId: place, worksAs: "independent", listed: true, startedOn: what === "there" ? null : what === "since years" ? YEARS : addDays(today, -2) };
      const { added, left, changed } = compareRoster(roster, what === "gone" ? [] : [row], true, new Map());
      // The way updateRoster writes it down.
      const ended = (l: RosterLine): RosterLine["endedWhy"] => (left.some((one) => one.id === l.id) ? "left" : changed.some(({ was }) => was.id === l.id) ? "changed" : null);
      roster = [
        ...roster.map((l) => (l.endedOn === null && ended(l) ? { ...l, endedOn: today, endedWhy: ended(l) } : l)),
        ...added.map((one, n) => line("hosp", place, { ...one, id: `${i} ${n}`, startedOn: one.startedOn ?? today, addedOn: today })),
        ...changed.map(({ was, now }, n) => line("hosp", place, { ...now, id: `${i} c${n}`, startedOn: now.startedOn ?? was.startedOn, addedOn: was.addedOn })),
      ];
    });
    return says(world({ roster, memberships: [member("dana"), member("hosp")], today: day(story.length - 1, 7) }))[place];
  };
  const stories = upTo<Said>(["gone", "there", "since years", "since this week"], 4);

  it.each([["h", "a place that only the hospital has"], ["b", "a place of her own"]])("never pays at %s, %s, for the time after somebody said that she had left", (place) => {
    for (const story of stories) {
      const stands = played(story, place);
      const last = story.findLastIndex((what, i) => what === "gone" && i > 0 && story[i - 1] !== "gone");
      if (last < 0) continue;
      const back = story.findIndex((what, i) => i > last && what !== "gone");
      if (back < 0) expect(stands, story.join(", ")).toEqual(["out", day(last, 7), false]);
      else expect([stands[0], (stands[1] as string) > day(last, 7)], `${story.join(", ")}: ${stands}`).toEqual(["in_network", true]);
    }
  });
});

describe("what the monthly check has asked about before", () => {
  const month = (subject: Subject, requirement: string, target: string | null, answer: SourceAnswer, files: CaseFile[]) =>
    readMonth(subject, [said(requirement, answer, { target, on: day(9) })], files, day(9)).fresh.length;
  it("counts from the time before the rows said which name it was", () => {
    const one = file(doctor, [said("exclusion", list("namesake"), { on: day(0) })], { settled: { "exclusion/possible_match": "not_the_same_person" }, settledOn: day(0) });
    const old = { ...one, resolutions: one.resolutions.map((r) => ({ ...r, sameAs: null })) };
    expect([month(doctor, "exclusion", null, list("namesake"), [old]), month(doctor, "exclusion", null, list("herself"), [old])]).toEqual([0, 1]);
  });
  it("does not count for an owner either who was confirmed since", () => {
    const owned = { ...hospital, owners: [{ id: "victor", name: "Victor Hale", share: 40 }] };
    const about = (who: Who, outcome: Outcome, on: string) => file(owned, [said("owner_exclusion", list(who), { target: "victor", on })], { settled: { "owner_exclusion:victor/possible_match": outcome }, settledOn: on });
    const before = about("namesake", "not_the_same_person", day(0));
    const asked = (...files: CaseFile[]) => month(owned, "owner_exclusion", "victor", list("namesake"), files);
    expect([asked(before), asked(before, about("herself", "same_person", day(1))), asked(about("herself", "same_person", day(0)), about("namesake", "not_the_same_person", day(1)))]).toEqual([0, 1, 0]);
  });
});

it("knows what an entry is about", () => {
  // The helpers above rest on this: one doctor, at two places of her own, in the network since the first day.
  expect(entriesOf(world()).map((e) => [e.place.id, e.since])).toEqual([["a", JOINED], ["b", JOINED]]);
});
