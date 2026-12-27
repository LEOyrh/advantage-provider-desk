// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { nameId } from "@/domain/evaluate/checks";
import type { Line } from "@/domain/evaluate/line";
import { entriesOf } from "@/domain/feed";
import { readMonth, sortAnswers } from "@/domain/monitor";
import { canAsk, canAskAgain } from "@/domain/remedy";
import type { RosterLine } from "@/domain/roster";
import { compareRoster, type Row } from "@/domain/roster-list";
import { confirmedIn } from "@/domain/stops";
import type { CaseFile, Elsewhere, NamedAtWork, Outcome, SourceAnswer, SourceCheck, Subject } from "@/domain/types";
import { doctor, file, group, hospital, license, line, member, named, said, says, world } from "./support/world";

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
  heard: { names: Who[]; on: string; at: number; atWork?: true }[];
  ruled: { who: Who; outcome: Outcome; on: string; at: number; atWork?: true }[];
  confirmed: { on: string; at: number }[];
  approved: { on: string; at: number }[];
}
/** How many things have happened so far. */
const count = ({ heard, ruled, confirmed, approved }: Desk) => heard.length + ruled.length + confirmed.length + approved.length;

const isHers = (f: CaseFile) => f.record.subject.id === doctor.id;
/** The way the database works it out, see `confirmed_about` in 014_feed.sql. */
function confirmedAbout(files: CaseFile[]): Elsewhere[] {
  const approvals = files.flatMap((f) => (isHers(f) && f.decision?.outcome === "approved" ? [f.decision.decidedOn] : [])).sort();
  const all = files.flatMap((f) => confirmedIn(f).map((one) => ({ line: "exclusion", place: isHers(f) ? null : f.record.subject.name, on: one.on, over: approvals.find((day) => day > one.on) ?? null })));
  return all.sort((a, b) => Number(b.over === null) - Number(a.over === null) || b.on.localeCompare(a.on)).slice(0, 1);
}
/** The way `loadSubjects` finds them, with what was ruled out on her own files. */
function namedWhereSheWorks(files: CaseFile[]): NamedAtWork[] {
  const rulings = (f: CaseFile) => f.resolutions.flatMap((r) => (r.outcome === "not_the_same_person" ? [{ sameAs: r.sameAs!, on: r.resolvedOn }] : []));
  const own = files.filter(isHers).flatMap(rulings);
  return files.flatMap((f) => (isHers(f) ? [] : f.checks.filter((c) => c.answer?.found).map((c) => ({ place: f.record.subject.name, on: c.checkedOn, answer: c.answer!, ruledOut: [...rulings(f), ...own] }))));
}
const who = (files: CaseFile[]): Subject => ({ ...doctor, confirmed: confirmedAbout(files), namedAtWork: namedWhereSheWorks(files) });
/** Everybody's files, the open ones with the doctor as they are today. */
function current(files: CaseFile[]): CaseFile[] {
  const [once] = confirmedAbout(files);
  const works = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: once !== undefined && once.over === null, confirmedOn: once?.on ?? null, clearedOn: once?.over ?? null, leftOn: null }] };
  return files.map((f) => (f.decision ? f : { ...f, record: { ...f.record, subject: isHers(f) ? who(files) : works } }));
}
const openOf = ({ files }: Desk) => current(files).find((f) => f.record.subject.id === doctor.id && !f.decision);
const replace = (desk: Desk, open: CaseFile): Desk => ({ ...desk, files: desk.files.map((f) => (f.record.id === open.record.id ? open : f)) });
const exclusion = (open: CaseFile | undefined, day: string): Line | undefined => open && evaluate(open, day).lines.find((l) => l.id === "exclusion");

/** Null is an answer in which it does not say whether there is anybody. */
function take(desk: Desk, ...given: Who[] | [null]): Desk {
  const names = given.filter((one) => one !== null);
  const check = said("exclusion", given[0] === null ? ({} as SourceAnswer) : list(...names), { on: desk.day });
  const { open, add } = sortAnswers(who(desk.files), [check], current(desk.files), desk.day);
  const files = add.length === 0 ? desk.files : open ? desk.files.map((f) => (f.record.id === open.record.id ? { ...f, checks: [...f.checks, check] } : f)) : [...desk.files, file(doctor, [check])];
  return { ...desk, files, last: names, heard: [...desk.heard, { names, on: desk.day, at: count(desk) }] };
}

/** What the database asks for before it takes an approval, see `guard_confirmed_before`. */
const databaseSays = (open: CaseFile) =>
  (open.record.subject.confirmed ?? []).every(({ on }) => {
    const ruled = open.resolutions.some((r) => r.outcome === "not_the_same_person" && r.resolvedOn > on);
    return open.checks.some((c) => c.answer && c.checkedOn > on && (c.answer.found === false || ruled));
  });

const WORKS: Subject = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: false, confirmedOn: null, clearedOn: null, leftOn: null }] };

/** Null when nobody can do it now. */
const EVENTS: Record<string, (desk: Desk) => Desk | null> = {
  "the list has nothing": (desk) => take(desk),
  "the list has her": (desk) => take(desk, "herself"),
  "the list has a namesake": (desk) => take(desk, "namesake"),
  "the list has both": (desk) => take(desk, "namesake", "herself"),
  "the list gives an answer that does not say": (desk) => take(desk, null),
  "somebody asks again, and it has nothing": (desk) => askAgain(desk),
  "somebody asks again, and it has her": (desk) => askAgain(desk, "herself"),
  "somebody says it is someone else": (desk) => rule(desk, "not_the_same_person"),
  "somebody says the last one is someone else": (desk) => rule(desk, "not_the_same_person", -1),
  "somebody says it is her": (desk) => rule(desk, "same_person"),
  "it is confirmed where she works": (desk) => {
    const works = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: true, confirmedOn: null, clearedOn: null, leftOn: null }] };
    const theirs = file(works, [said("staff_exclusion", list("herself"), { target: doctor.npi, on: desk.day })], { settled: { [`staff_exclusion:${doctor.npi}/possible_match`]: "same_person" }, settledOn: desk.day });
    // Her own file has to hear of it the same day. The list says what it said the last time, or it has her.
    return take({ ...desk, files: [...desk.files, theirs], confirmed: [...desk.confirmed, { on: desk.day, at: count(desk) }] }, ...(desk.last.length > 0 ? desk.last : (["herself"] as const)));
  },
  "it has a namesake where she works": (desk) => {
    const check = said("staff_exclusion", list("namesake"), { target: doctor.npi, on: desk.day });
    const theirs = desk.files.find((f) => !isHers(f));
    const files = theirs ? desk.files.map((f) => (f === theirs ? { ...f, checks: [...f.checks, check] } : f)) : [...desk.files, file(WORKS, [check])];
    return { ...desk, files, heard: [...desk.heard, { names: ["namesake"], on: desk.day, at: count(desk), atWork: true }] };
  },
  "somebody there says it is someone else": (desk) => {
    const theirs = desk.files.find((f) => !isHers(f));
    const open = theirs && evaluate(current(desk.files).find((f) => f.record.id === theirs.record.id)!, desk.day).findings.find((f) => f.kind === "possible_match" && !f.resolution);
    if (!open) return null;
    const r = { id: "w", findingId: open.id, fingerprint: open.fingerprint, sameAs: open.sameAs, outcome: "not_the_same_person" as const, reason: "Compared it.", identityCheck: "Compared the number.", resolvedBy: "nora", resolvedOn: desk.day };
    return { ...replace(desk, { ...theirs, resolutions: [...theirs.resolutions, r] }), ruled: [...desk.ruled, { who: "namesake", outcome: "not_the_same_person", on: desk.day, at: count(desk), atWork: true }] };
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

/** People take the names on a file in any order: the first one that is open, or the last. */
function rule(desk: Desk, outcome: Outcome, which = 0): Desk | null {
  const open = openOf(desk);
  const about = exclusion(open, desk.day);
  const finding = about?.findings.filter((f) => f.kind === "possible_match" && !f.resolution).at(which);
  if (!open || !finding || about!.confirmed) return null;
  // The command says that this has to wait until tomorrow.
  if (outcome === "not_the_same_person" && about!.elsewhere && desk.day <= about!.elsewhere.on) return null;
  const whose = (Object.keys(ENTRY) as Who[]).find((one) => finding.detail.includes(ENTRY[one].name))!;
  const r = { id: "r", findingId: finding.id, fingerprint: finding.fingerprint, sameAs: finding.sameAs, outcome, reason: "Compared it.", identityCheck: "Compared the number.", resolvedBy: "nora", resolvedOn: desk.day };
  return { ...replace(desk, { ...open, resolutions: [...open.resolutions, r] }), ruled: [...desk.ruled, { who: whose, outcome, on: desk.day, at: count(desk) }], confirmed: outcome === "same_person" ? [...desk.confirmed, { on: desk.day, at: count(desk) }] : desk.confirmed };
}

/** What claims has to hear, from nothing but what happened. */
function expected({ heard, ruled, confirmed, approved }: Desk): [status: string, since?: string] {
  const last = confirmed.at(-1)?.on ?? "";
  if (last && !approved.some(({ on }) => on > last)) return ["do_not_pay"];
  // Whoever confirmed it has answered for every name until then, and what was compared until then does not count any more.
  // An approval has answered for everything her own files had. What they heard where she works is there until somebody has said who it is.
  const answers = heard.filter((one) => one.on > last && (one.atWork || one.at > (approved.at(-1)?.at ?? -1)));
  // A name that somebody has ruled out since then is somebody else for good.
  // What her own file has heard is compared there. What was heard where she works can be compared on either.
  const open = answers.find(({ names, atWork }) => names.some((name) => !ruled.some((r) => r.who === name && r.on > last && (atWork || !r.atWork))));
  if (open) return ["on_hold", open.on];
  return ["in_network", confirmed.map((c) => approved.map((a) => a.on).filter((on) => on > c.on)[0]).reduce((a, b) => (a > b ? a : b), JOINED)];
}
const claimsHears = (desk: Desk) => says(world({ files: current(desk.files), today: desk.day, subjects: new Map([who(desk.files), hospital, group].map((s) => [s.id, s])) })).a;

/** Goes through every order of these events, this many of them, and each different desk only once. All of them begin with the same few. */
function* histories(steps: number, events: string[], begin: string[] = []): Generator<{ desk: Desk; story: string[] }> {
  const empty: Desk = { day: START, files: [], last: [], heard: [], ruled: [], confirmed: [], approved: [] };
  let now: { desk: Desk; story: string[] }[] = [{ desk: begin.reduce((desk, what) => EVENTS[what](desk)!, empty), story: begin }];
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

/** The long ones in five parts, so that each stays far below the time limit on a slow machine. */
const PARTS = [1, 2, 3, 4, 5];
const share = <T>(items: T[], part: number) => items.filter((_, i) => i % PARTS.length === part - 1);

const NAMES = ["the list has a namesake", "the list has both", "somebody says it is someone else", "somebody says the last one is someone else", "the committee approves"];
/** Taken back by the committee, and the months after that. */
const BACK = ["it is confirmed where she works", "it has a namesake where she works", "somebody there says it is someone else", "somebody says it is someone else", "the list has nothing", "the committee approves", "two months go by"];
/** Somebody compares a namesake before the committee takes her back, or after. */
const BETWEEN = ["the list has a namesake", "it has a namesake where she works", "somebody says it is someone else", "somebody there says it is someone else", "the list has nothing", "the committee approves", "a night goes by"];
/** Somebody ruled her out by mistake. Then it was confirmed that it is her, and she is back. */
const MISTAKEN = ["the list has her", "somebody says it is someone else", "a night goes by", "it is confirmed where she works", "a night goes by", "the list has nothing", "the committee approves", "a night goes by"];
const FEW = ["the list has nothing", "the list has her", "somebody says it is someone else", "it is confirmed where she works", "the committee approves", "a night goes by"];

describe("every short history of a name on the exclusion list", () => {
  // Everything that can happen, and a longer look at what matters most: excluded, taken back, and excluded again. And two
  // names, one of them known from an earlier file.
  const play = () => [...histories(4, Object.keys(EVENTS)), ...histories(6, FEW), ...histories(6, NAMES), ...histories(6, BACK), ...histories(5, BETWEEN, ["it is confirmed where she works", "a night goes by"]), ...histories(3, FEW, MISTAKEN)];
  let played: ReturnType<typeof play> | undefined;
  // Playing them runs the app. If that breaks, a test should fail, and not this file.
  const all = () => (played ??= play());

  it("covers what can happen, and more than one way out", () => {
    expect(all().length).toBeGreaterThan(2000);
    for (const what of Object.keys(EVENTS)) expect(all().some(({ story }) => story.includes(what)), what).toBe(true);
    expect(new Set(all().map(({ desk }) => expected(desk)[0]))).toEqual(new Set(["do_not_pay", "on_hold", "in_network"]));
    // Somebody was excluded, and is paid again.
    expect(all().some(({ desk }) => desk.confirmed.length > 0 && expected(desk)[0] === "in_network")).toBe(true);
  });

  it("ends in what claims hears, and never in anything else", () => {
    const wrong = all().flatMap(({ desk, story }) => {
      const [status, since] = expected(desk);
      const [is, from] = claimsHears(desk);
      return is === status && (since === undefined || from === since) ? [] : [`${story.join(", ")}: it should say ${status} ${since ?? ""}, and says ${is} ${from}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("shows on the file what keeps them from being paid, so that somebody can do something about it", () => {
    const wrong = all().flatMap(({ desk, story }) => {
      const open = openOf(desk);
      const state = open && evaluate(open, desk.day);
      const [status] = expected(desk);
      if (status === "in_network") return [];
      // Until the next monthly check opens one of her own, that is the file of the place where she works.
      const theirs = current(desk.files).filter((f) => !isHers(f)).flatMap((f) => evaluate(f, desk.day).findings);
      if (!state && status === "on_hold" && theirs.some((f) => (f.kind === "possible_match" || f.kind === "out_of_date") && !f.resolution)) return [];
      if (!state) return [`${story.join(", ")}: ${status}, and there is no file`];
      // Too old means that the next thing to do is to ask again.
      if (status === "on_hold") return state.findings.some((f) => (f.kind === "possible_match" || f.kind === "out_of_date") && !f.resolution) ? [] : [`${story.join(", ")}: on hold, and nothing on the file is open`];
      return state.route === "committee" ? [] : [`${story.join(", ")}: the medical director could end this alone`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it.each(PARTS)("always has a way out, unless it was confirmed on their own file, part %i of 5", (part) => {
    const wrong = share(all(), part).flatMap(({ desk, story }) => {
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

describe("every short history of a name on two files", () => {
  // Her own file and the file of a place where she works both ask the list. It can have either of the two on any day.
  const STEPS = ["her file: nothing", "her file: herself", "her file: namesake", "the group: nothing", "the group: herself", "the group: namesake", "her file: someone else", "the group: someone else"] as const;
  type Step = (typeof STEPS)[number];
  const LINE = `staff_exclusion:${doctor.npi}`;
  function played(story: Step[]) {
    // Somebody opened her file with a clean answer.
    let own = file(doctor, [said("exclusion", list(), { on: START })]);
    let theirs = file({ ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: false, confirmedOn: null, clearedOn: null, leftOn: null }] }, []);
    const about = (): CaseFile => ({ ...own, record: { ...own.record, subject: { ...doctor, namedAtWork: namedWhereSheWorks([own, theirs]) } } });
    // The second way: who was heard of where, and since when. What her own file has heard is compared there. What only the
    // group has heard can be compared on either.
    const [mine, atWork] = [new Map<Who, string>(), new Map<Who, string>()];
    const [others, othersAtWork] = [new Set<Who>(), new Set<Who>()];
    for (const [i, step] of story.entries()) {
      const on = day(i + 1, 5);
      const [where, what] = step.split(": ") as [string, string];
      const isOwn = where === "her file";
      if (what === "someone else") {
        const line = evaluate(isOwn ? about() : theirs, on).lines.find((l) => l.id === (isOwn ? "exclusion" : LINE));
        const open = line?.findings.find((f) => f.kind === "possible_match" && !f.resolution);
        if (!open) return null;
        (isOwn ? others : othersAtWork).add((Object.keys(ENTRY) as Who[]).find((one) => open.detail.includes(ENTRY[one].name))!);
        const r = { id: `r${i}`, findingId: open.id, fingerprint: open.fingerprint, sameAs: open.sameAs, outcome: "not_the_same_person" as const, reason: "Compared it.", identityCheck: "Compared the number.", resolvedBy: "nora", resolvedOn: on };
        if (isOwn) own = { ...own, resolutions: [...own.resolutions, r] };
        else theirs = { ...theirs, resolutions: [...theirs.resolutions, r] };
        continue;
      }
      const names = what === "nothing" ? [] : [what as Who];
      const known = isOwn ? mine : atWork;
      for (const one of names) if (!known.has(one)) known.set(one, on);
      if (isOwn) own = { ...own, checks: [...own.checks, said("exclusion", list(...names), { on })] };
      else theirs = { ...theirs, checks: [...theirs.checks, said("staff_exclusion", list(...names), { target: doctor.npi, on })] };
    }
    const today = day(story.length, 5);
    const byWho = [...new Set([...mine.keys(), ...atWork.keys()])]
      .filter((one) => !others.has(one))
      .map((one) => [mine.get(one), othersAtWork.has(one) ? undefined : atWork.get(one)].filter((on) => on !== undefined).sort()[0]);
    const open = byWho.filter((on) => on !== undefined).sort();
    const state = evaluate(about(), today);
    return {
      is: [state.findings.filter((f) => f.kind === "possible_match" && !f.resolution).length, ...says(world({ files: [about(), theirs], today, subjects: new Map([about().record.subject, hospital, group].map((s) => [s.id, s])) })).a],
      // Members find her for one more day. Two steps are further apart than that, so it only holds for a name from the last one.
      should: [open.length, ...(open.length > 0 ? ["on_hold", open[0], open[0] === today] : ["in_network", JOINED, true])],
      isDone: state.lines.find((l) => l.id === "exclusion")!.state === "done",
    };
  }
  it("does not go by what somebody said there before it was confirmed", () => {
    const CONFIRMED = "2027-02-10";
    const open = (heardOn: string, ruledOn: string | null, over: string | null = null) => {
      const ruledOut = ruledOn ? [{ sameAs: nameId(LINE, NAMESAKE), on: ruledOn }] : [];
      const subject = { ...doctor, confirmed: [{ line: "exclusion", place: hospital.name, on: CONFIRMED, over }], namedAtWork: [{ place: hospital.name, on: heardOn, answer: list("namesake"), ruledOut }] };
      return evaluate(file(subject, [said("exclusion", list(), { on: "2027-02-20" })]), "2027-02-20").findings.filter((f) => f.kind === "possible_match").length;
    };
    expect([open("2027-02-15", null), open("2027-02-15", "2027-02-01"), open("2027-02-15", "2027-02-16"), open(CONFIRMED, null)]).toEqual([1, 1, 0, 0]);
    // Once the committee has let them back in, that has answered for everything before it. On the day itself nobody knows what came first.
    const BACK_ON = "2027-02-18";
    expect([open("2027-02-15", null, BACK_ON), open(BACK_ON, null, BACK_ON), open("2027-02-19", null, BACK_ON), open("2027-02-19", "2027-02-01", BACK_ON), open(BACK_ON, BACK_ON, BACK_ON)]).toEqual([0, 1, 1, 1, 0]);
    // Whom somebody has compared after it was confirmed, nobody has to compare again after they are back.
    expect(open("2027-02-19", "2027-02-15", BACK_ON)).toBe(0);
  });
  it("goes by the same rule on the file of the place where they work", () => {
    const open = (ruledOn: string) => {
      const works: Subject = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: false, confirmedOn: "2027-02-10", clearedOn: "2027-02-18", leftOn: null }] };
      const heard = [ruledOn, "2027-02-19"].map((on) => said("staff_exclusion", list("namesake"), { target: doctor.npi, on }));
      return evaluate(file(works, heard, { settled: { [`${LINE}/possible_match`]: "not_the_same_person" }, settledOn: ruledOn }), "2027-02-20").findings.filter((f) => f.kind === "possible_match" && !f.resolution).length;
    };
    expect([open("2027-02-01"), open("2027-02-10"), open("2027-02-15")], "before it was confirmed, on that day, and after").toEqual([1, 1, 0]);
  });
  it("asks who that is when the list has them again after it was over", () => {
    const open = (clearedOn: string | null) => {
      const works: Subject = { ...hospital, staff: [{ id: doctor.npi, name: doctor.name, own: false, excluded: clearedOn === null, confirmedOn: "2027-02-10", clearedOn, leftOn: null }] };
      const heard = ["2027-02-10", "2027-02-19"].map((on) => said("staff_exclusion", list("herself"), { target: doctor.npi, on }));
      return evaluate(file(works, heard, { settled: { [`${LINE}/possible_match`]: "same_person" }, settledOn: "2027-02-10" }), "2027-02-20").findings.filter((f) => f.kind === "possible_match").map((f) => f.resolution?.outcome ?? "open");
    };
    expect([open(null), open("2027-02-18")]).toEqual([["same_person"], ["open"]]);
  });
  it.each(PARTS)("holds the bills from the first day of a name that nobody has compared, and shows it on her own file, part %i of 5", (part) => {
    let done = 0;
    const wrong = share(upTo([...STEPS], 5), part).flatMap((story) => {
      const one = played(story);
      if (!one) return [];
      done += 1;
      if (one.isDone && one.should[0] !== 0) return [`${story.join(", ")}: it can be signed`];
      return JSON.stringify(one.is) === JSON.stringify(one.should) ? [] : [`${story.join(", ")}: it should be ${one.should}, and is ${one.is}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(done).toBeGreaterThan(1000);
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
  const MORE = { ...LOOKS, "on probation": ["On probation"], "Ike sees suspended, with another end date": ["Suspended", "ike", "2028-02-02"] } as const;
  type Look = keyof typeof MORE;
  const checked = (story: Look[], apart: number) =>
    story.map((look, i): SourceCheck => {
      const [status, by, expires] = MORE[look] as readonly [string | null, string?, string?];
      return said("license", status === null ? null : license(status, expires), { source: "ok_medical_board", target: "a", on: day(i, apart), by });
    });
  const stories = [...upTo(Object.keys(LOOKS) as Look[], 4), ...upTo(Object.keys(MORE) as Look[], 3)].flatMap((story) => [3, 50].map((apart) => ({ story, apart })));
  /** The first look after which it was suspended for the board, or for two people at once. The board ends what they saw before, and so does each of them by looking again. */
  const stoppedAt = (story: Look[]) => {
    let saw: Record<string, string> = {};
    return story.findIndex((look) => {
      const [status, by] = MORE[look] as readonly [string | null, string?];
      if (status === null) return false;
      if (!by) saw = {};
      else saw = { ...saw, [by]: status };
      return by ? saw.nora === "Suspended" && saw.ike === "Suspended" : status === "Suspended";
    });
  };
  const stopped = (story: Look[]) => stoppedAt(story) >= 0;

  it("goes to the committee when it was ever suspended, whoever says that it is fine now", () => {
    const wrong = stories.flatMap(({ story, apart }) => {
      const one = evaluate(file(doctor, checked(story, apart)), day(story.length - 1, apart));
      const isOpen = ["check", "confirm"].includes(one.lines[0].state);
      return stopped(story) && !isOpen && !(one.route === "committee" && one.findings.some((f) => f.kind === "not_in_effect" || f.kind === "board_action")) ? [story.join(", ")] : [];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
  it("shows everything that was ever wrong with it, and not only the last thing", () => {
    const wrong = stories.flatMap(({ story, apart }) => {
      const { lines, findings } = evaluate(file(doctor, checked(story, apart)), day(story.length - 1, apart));
      // While it is suspended, or somebody still has to look, there is nothing else to weigh.
      if (["check", "confirm"].includes(lines[0].state) || findings.some((f) => f.kind === "not_in_effect" || f.kind === "hands_differ" || f.kind === "second_look")) return [];
      const missing = [...(stopped(story) ? ["suspended"] : []), ...(story.includes("on probation") ? ["on probation"] : [])].filter((status) => findings.filter((f) => f.kind === "board_action" && f.title.includes(status)).length !== 1);
      return missing.map((status) => `${story.join(", ")}: not once about ${status}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
  it("holds the bills from the first day of that until somebody has decided, and never without it", () => {
    const wrong = stories.flatMap(({ story, apart }) => {
      const is = says(world({ files: [file(doctor, checked(story, apart))], today: day(story.length - 1, apart) })).a.slice(0, 2).join(" since ");
      const should = stopped(story) ? `on_hold since ${day(stoppedAt(story), apart)}` : `in_network since ${JOINED}`;
      return is === should ? [] : [`${story.join(", ")}: ${is}, and it should be ${should}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe("every short history of a license that ran out", () => {
  const [OVER, RENEWED] = ["2026-12-31", "2029-09-30"];
  const LOOKS = { "it ran out": [OVER], "it was renewed": [RENEWED], "no answer": [null], "Nora sees it ran out": [OVER, "nora"], "Nora sees it renewed": [RENEWED, "nora"], "Ike sees it ran out": [OVER, "ike"], "Ike sees it renewed": [RENEWED, "ike"] } as const;
  type Look = keyof typeof LOOKS;
  /** The first day that is paid again, or null while it is not. Worked out one look after the other. */
  function paidFrom(story: Look[]): string | null {
    let paid: string | null = JOINED;
    // What each of the two saw last, since the board last said something itself.
    let saw: Record<string, string> = {};
    story.forEach((look, i) => {
      const [until, by] = LOOKS[look];
      if (until === null) return;
      if (by) saw = { ...saw, [by]: until };
      else saw = {};
      const both = saw.nora === until && saw.ike === until;
      if (!by || both) paid = until === OVER ? null : (paid ?? day(i));
    });
    return paid;
  }
  it("pays again from the day the board says so, or the second of two people, and not a day before", () => {
    const wrong = upTo(Object.keys(LOOKS) as Look[], 4).flatMap((story) => {
      const checks = story.map((look, i): SourceCheck => {
        const [until, by] = LOOKS[look] as readonly [string | null, string?];
        return said("license", until === null ? null : license("Active", until), { source: "ok_medical_board", target: "a", on: day(i), by });
      });
      const [status, since] = says(world({ files: [file(doctor, checks)], today: day(story.length - 1) })).a;
      const paid = paidFrom(story);
      const right = paid === null ? status === "on_hold" && since === addDays(OVER, 1) : status === "in_network" && since === paid;
      return right ? [] : [`${story.join(", ")}: paid from ${paid}, and it says ${status} ${since}`];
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
  /** What a list says about her: not there, there without a day, there since years ago, there since this week, there from a later day. */
  type Said = "gone" | "there" | "since years" | "since last week" | "since this week" | "in ten days";
  const AFTER = { "since last week": -13, "since this week": -6, "in ten days": 10 };
  const startOn = (what: Said, today: string) => (what === "since years" ? YEARS : what === "gone" || what === "there" ? null : addDays(today, AFTER[what]));
  const YEARS = "2024-02-05";
  type Org = "hosp" | "group";
  /** The next list of an organization, the way updateRoster writes it down. */
  function hear(roster: RosterLine[], org: Org, place: string, what: Said, today: string): RosterLine[] {
    const theirs = roster.filter((l) => l.organizationId === org);
    const row: Row = { npi: doctor.npi, name: doctor.name, profession: "MD", locationId: place, worksAs: "independent", listed: true, startedOn: startOn(what, today) };
    const { added, left, changed } = compareRoster(theirs, what === "gone" ? [] : [row], true, new Map());
    const ended = (l: RosterLine): RosterLine["endedWhy"] => (left.some((one) => one.id === l.id) ? "left" : changed.some(({ was }) => was.id === l.id) ? "changed" : null);
    return [
      ...roster.map((l) => (l.endedOn === null && ended(l) ? { ...l, endedOn: today, endedWhy: ended(l) } : l)),
      ...added.map((one, n) => line(org, place, { ...one, id: `${org} ${today} ${n}`, startedOn: one.startedOn ?? today, addedOn: today })),
      ...changed.map(({ was, now }, n) => line(org, place, { ...now, id: `${org} ${today} c${n}`, startedOn: now.startedOn ?? was.startedOn, addedOn: was.addedOn })),
    ];
  }
  const claimsHears = (roster: RosterLine[], place: string, today: string) => says(world({ roster, memberships: [member("dana"), member("hosp"), member("group")], today }))[place];
  const played = (story: Said[], place: string) =>
    claimsHears(story.reduce((roster, what, i) => hear(roster, "hosp", place, what, day(i, 7)), [] as RosterLine[]), place, day(story.length - 1, 7));
  const stories = [...upTo<Said>(["gone", "there", "since years", "since this week", "in ten days"], 5), ...upTo<Said>(["gone", "there", "since years", "since last week", "since this week", "in ten days"], 4)];

  /** What claims hears at a place that only the hospital has, one list after the other. */
  function truth(story: Said[]) {
    // The first day that is paid, as far as anybody has said, and the day the list gives for it.
    let [from, listed]: (string | null)[] = [null, null];
    /** Since when claims has heard that nobody pays there. */
    let out: string | null = null;
    /** The latest first day there was. After a gap nobody fills in the days before it. */
    let latest = "";
    for (const [i, what] of story.entries()) {
      const today = day(i, 7);
      const isThere = from !== null && from <= today;
      if (what === "gone") {
        if (isThere) out = today;
        [from, listed] = [null, null];
        continue;
      }
      const on: string = startOn(what, today) ?? listed ?? today;
      if (on === listed) continue;
      // A day claims has heard to be unpaid stays that way, so it starts today.
      const counts = out !== null && (on <= out || (on < latest && out < latest)) ? [on, today].sort()[1] : on;
      if (from !== null && on < from) from = [from, counts].sort()[0];
      else from = from === null ? counts : on;
      listed = on;
      if (isThere && on > today) out = today;
      latest = [latest, from].sort()[1];
    }
    const today = day(story.length - 1, 7);
    if (from !== null && from <= today) return ["in_network", from, true];
    return out === null ? undefined : ["out", out, false];
  }

  it("pays for the days somebody has said, and never for one that claims has heard to be unpaid", () => {
    const wrong = stories.flatMap((story) => {
      const [is, should] = [played(story, "h"), truth(story)];
      return JSON.stringify(is) === JSON.stringify(should) ? [] : [`${story.join(", ")}: it should say ${should}, and says ${is}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(stories.length).toBeGreaterThan(3000);
  });

  /**
   * The same for two organizations at one place, and a third way to look at it: only from what claims was told, day by day.
   * One list after the other, each from one of the two. A correction never makes a day paid that claims has heard to be unpaid.
   */
  it("never pays for a day that claims has heard to be unpaid because somebody corrects a list, with two organizations at one place", () => {
    const wrong: string[] = [];
    let corrections = 0;
    function goOn(told: string[], roster: RosterLine[], unpaidUntil: string) {
      const i = told.length;
      if (i === 5) return;
      const today = day(i, 7);
      for (const org of ["hosp", "group"] as const) {
        // The two are alike, so the hospital can always be the one that starts.
        if (i === 0 && org === "group") continue;
        for (const what of ["gone", "there", "since last week", "since this week", "in ten days"] as const) {
          const then = hear(roster, org, "g", what, today);
          if (then.length === roster.length && then.every((l, n) => l === roster[n])) continue;
          // What claims knew the evening before. A first day can have come since the last list.
          const [status, since] = ((i > 0 && claimsHears(roster, "g", addDays(today, -1))) || []) as string[];
          const until = status === "out" ? addDays(today, -1) : status === "in_network" && since <= unpaidUntil ? addDays(since, -1) : unpaidUntil;
          const now = claimsHears(then, "g", today);
          const isCorrection = roster.some((l) => l.organizationId === org && l.endedOn === null);
          if (isCorrection && what !== "gone") corrections += 1;
          if (isCorrection && now?.[0] === "in_network" && now[1]! <= until) wrong.push(`${[...told, `${org} ${what}`].join(", ")}: it pays from ${now[1]}, and claims has heard that ${until} is unpaid`);
          goOn([...told, `${org} ${what}`], then, until);
        }
      }
    }
    goOn([], [], "");
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(corrections).toBeGreaterThan(1000);
  });

  it("holds an organization to the later first day it has given, and nobody else", () => {
    // She left on January 10. On January 12 the hospital says that she comes back in February. Later somebody says something else.
    const since = (org: "hosp" | "group", saidOn: string, startedOn: string) => {
      const later = { startedOn: "2027-02-01", addedOn: "2027-01-12" };
      const earlier = { id: "new", startedOn, addedOn: org === "hosp" ? later.addedOn : saidOn };
      const roster = [
        line("hosp", "g", { startedOn: YEARS, endedOn: "2027-01-10", endedWhy: "left" }),
        line("hosp", "g", { ...later, id: "back", ...(org === "hosp" && { endedOn: saidOn, endedWhy: "changed" }) }),
        line(org, "g", earlier),
      ];
      return says(world({ roster, memberships: [member("dana"), member("hosp"), member("group")], today: "2027-01-26" })).g;
    };
    expect(since("hosp", "2027-01-25", "2027-01-20")).toEqual(["in_network", "2027-01-25", true]);
    expect(since("group", "2027-01-25", "2027-01-20")).toEqual(["in_network", "2027-01-20", true]);
    // On the same day it was a mistake in typing, and claims never heard of February.
    expect(since("hosp", "2027-01-12", "2027-01-11")).toEqual(["in_network", "2027-01-11", true]);
    // It had given February before the other one said that she left. Claims has heard since then that nobody pays until February.
    const before = { startedOn: "2027-02-01", addedOn: "2027-01-05" };
    const roster = [
      line("group", "g", { startedOn: YEARS, endedOn: "2027-01-10", endedWhy: "left" }),
      line("hosp", "g", { ...before, id: "back", endedOn: "2027-02-10", endedWhy: "changed" }),
      line("hosp", "g", { ...before, id: "new", startedOn: "2027-01-12" }),
    ];
    expect(claimsHears(roster, "g", "2027-02-11")).toEqual(["in_network", "2027-02-01", true]);
  });
  it("goes by her own word at a place of her own, until somebody there says that she has left", () => {
    for (const story of stories) {
      const stands = played(story, "b");
      const last = story.findLastIndex((what, i) => what === "gone" && i > 0 && !["gone", "in ten days"].includes(story[i - 1]));
      if (last < 0) {
        if (!story.includes("gone")) expect(stands, story.join(", ")).toEqual(["in_network", JOINED, true]);
        continue;
      }
      const back = story.findIndex((what, i) => i > last && what !== "gone");
      if (back < 0) expect(stands.slice(0, 1), story.join(", ")).toEqual(["out"]);
      else if (stands[0] === "in_network") expect((stands[1] as string) > day(last, 7), `${story.join(", ")}: ${stands}`).toBe(true);
    }
  });
});

describe("every short history of two organizations at one place", () => {
  const YEARS = "2024-06-03";
  const ORGS = ["group", "hosp"] as const;
  type Org = (typeof ORGS)[number];
  const WHAT = ["has her", "has had her for years", "says she left", "loses its place", "gets a place", "is turned down"] as const;
  type Step = `${Org} ${(typeof WHAT)[number]}` | "the plan reviews her";
  const STEPS: Step[] = [...ORGS.flatMap((org) => WHAT.map((what): Step => `${org} ${what}`)), "the plan reviews her"];
  const partsOf = (step: Step) => step.split(/ (.*)/).slice(0, 2) as [Org, (typeof WHAT)[number]];
  type Now = Record<Org, { has: boolean; open: boolean }>;

  /** What can happen next. The group is in the network from the start, and the hospital is not. */
  function after(now: Now, step: Step): Now | null {
    if (step === "the plan reviews her") return now;
    const [org, what] = partsOf(step);
    const { has, open } = now[org];
    const can = { "has her": !has, "has had her for years": !has, "says she left": has, "loses its place": open, "gets a place": !open, "is turned down": !open }[what];
    if (!can) return null;
    return { ...now, [org]: { has: what.startsWith("has") || (has && what !== "says she left"), open: what === "gets a place" || (open && what !== "loses its place") } };
  }
  function every(steps: number, now: Now = { group: { has: false, open: true }, hosp: { has: false, open: false } }): Step[][] {
    if (steps === 0) return [];
    return STEPS.flatMap((step) => {
      const then = after(now, step);
      return then ? [[step], ...every(steps - 1, then).map((rest) => [step, ...rest])] : [];
    });
  }

  /** The way the app writes it down: lines, decisions, and the last place in the network. */
  function played(story: Step[], where: string) {
    let roster: RosterLine[] = [];
    let memberships = [member("dana", JOINED), member("group", JOINED)];
    const files: CaseFile[] = [];
    story.forEach((step, i) => {
      const today = day(i, 7);
      if (step === "the plan reviews her") return void files.push(file(doctor, [], { reason: "recredentialing", decision: { outcome: "approved", decidedOn: today } }));
      const [org, what] = partsOf(step);
      const subject = org === "group" ? group : hospital;
      if (what.startsWith("has")) roster = [...roster, line(org, where, { id: `${i}`, startedOn: what === "has her" ? today : YEARS, addedOn: today })];
      if (what === "says she left") roster = roster.map((l) => (l.organizationId === org && l.endedOn === null ? { ...l, endedOn: today, endedWhy: "left" as const } : l));
      if (what === "loses its place" || what === "is turned down") files.push(file(subject, [], { reason: what === "is turned down" ? "initial" : "monitoring", decision: { outcome: "declined", decidedOn: today } }));
      if (what === "gets a place") files.push(file(subject, [], { reason: "initial", decision: { outcome: "approved", decidedOn: today } }));
      if (what === "loses its place") memberships = memberships.map((m) => (m.providerId === org ? member(org, m.since, today) : m));
      if (what === "gets a place") memberships = [...memberships.filter((m) => m.providerId !== org), member(org, today)];
    });
    return says(world({ roster, memberships, files, today: day(story.length - 1, 7) }))[where]?.slice(0, 2) ?? null;
  }

  /** The same, one stretch of days after the other. The first two are before anything happened: since she joined, and since that year. */
  function truth(story: Step[], where: string) {
    const starts = [JOINED, YEARS, ...story.map((_, i) => day(i, 7))];
    const has: Record<Org, boolean[]> = { group: [false, false], hosp: [false, false] };
    const open: Record<Org, boolean[]> = { group: [true, true], hosp: [false, false] };
    // She says herself that she works at a place of her own.
    const word = [true, true];
    let saidGone = false;
    const there = (at: number) => ORGS.some((org) => has[org][at] && open[org][at]);
    story.forEach((step, i) => {
      const at = i + 2;
      for (const org of ORGS) [has[org][at], open[org][at]] = [has[org][at - 1], open[org][at - 1]];
      word[at] = word[at - 1];
      if (step === "the plan reviews her") return void (word[at] = true);
      const [org, what] = partsOf(step);
      if (what.startsWith("has")) has[org][at] = true;
      // Nobody had said anything else, so it was like that all the time. An organization without a place says nothing about it.
      if (what === "has had her for years" && !saidGone && open[org][at]) for (let before = 1; before < at; before += 1) has[org][before] = true;
      if (what === "gets a place") open[org][at] = true;
      const goes = what === "says she left" || (what === "loses its place" && has[org][at]);
      if (what === "says she left") has[org][at] = false;
      if (what === "loses its place") open[org][at] = false;
      if (goes) {
        saidGone = true;
        word[at] = false;
      }
      if (there(at)) word[at] = true;
    });
    const days = where === "b" ? word : starts.map((_, at) => there(at));
    if (!days.includes(true)) return null;
    // Since when is it the way it is now?
    return [days.at(-1) ? "in_network" : "out", starts[days.lastIndexOf(!days.at(-1)) + 1]];
  }

  const stories = every(5);
  it("covers what can happen", () => {
    for (const step of STEPS) expect(stories.some((story) => story.includes(step)), step).toBe(true);
    expect(stories.length).toBeGreaterThan(5000);
  });
  it.each([["b", "a place of her own"], ["g", "a place that only they have"]])("pays at %s, %s, for the days on which somebody who counts had her there, and for no others", (where) => {
    const wrong = stories.flatMap((story) => {
      const [is, should] = [played(story, where), truth(story, where)];
      return JSON.stringify(is) === JSON.stringify(should) ? [] : [`${story.join(", ")}: it should say ${should}, and says ${is}`];
    });
    expect(wrong.slice(0, 5)).toEqual([]);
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
