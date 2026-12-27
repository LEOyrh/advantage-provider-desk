// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { writeSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMemberships } from "@/db/load";
import { addDays } from "@/domain/dates";
import { evaluate } from "@/domain/evaluate";
import { awaited } from "@/domain/evaluate/requests";
import { canRequest } from "@/domain/remedy";
import { waitsForSignature } from "@/domain/review";
import type { CaseFile, SourceAnswer } from "@/domain/types";
import { applyAgain } from "@/server/again";
import * as cmd from "@/server/commands";
import { papersToSend, readPapers, sendAll, unreadPapers } from "@/server/papers";
import { signReview } from "@/server/sign-review";
import type { Question, Reply } from "@/sources";
import { openForApplicants } from "./support/applicants";
import { reader } from "./support/reader";
import { signingAgain, signingReview } from "./support/signing";
import { FIRST, applied, problems, type Answers } from "./support/story";

/**
 * Years in the life of one provider, by chance. They sign, sources go wrong and get better, people at the plan settle what
 * they like, and somebody decides too early. The walk keeps its own notes of what was signed and shown, and after every
 * step it compares them with what the app says. In the end everybody is honest and every source answers, and then the
 * provider has to get in. `WALK_FROM=100 WALK_MANY=200 npx vitest run tests/walks.test.ts` plays other ones.
 */

const says = vi.hoisted(() => ({ next: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/sources", async (load) => {
  const real = (await load()) as { ask: (q: Question) => Reply };
  return { ...real, ask: (q: Question) => (says.next as ((q: Question, usual: SourceAnswer) => Reply | null) | null)?.(q, (real.ask(q) as { answer: SourceAnswer }).answer) ?? real.ask(q) };
});
openForApplicants();
beforeEach(() => void (says.next = null));

/** The same numbers for the same seed, on every machine. */
const chances = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const VICTOR = "Victor Stroud";
/** The questions that only a committee may let go of. Written down here as well, so the app is not asked about itself. */
const SERIOUS = ["discipline_disclosed", "privileges_lost", "felony", "work_limits", "illegal_drugs", "agency_action", "barred_people"];
/** The boxes on the form that the walks say yes in, and what the answers are called on the file. */
const BOXES = { felony: "felony", discipline: "discipline_disclosed", agencyAction: "agency_action" };
const HARD = ["Suspended", "Revoked", "Probation", "down", "another name", "another name and number", "another number"];
/** What somebody can explain in a letter. Written down here as well. */
/**
 * What a question is about. A new amount or another name in it is still the same question, and another yes or another
 * change is not. Neither is what a board says next to a form that they signed later.
 */
const subjectOf = (file: CaseFile) => {
  const signatures = file.documents.filter((d) => FORMS.includes(d.kind)).length;
  return (f: { kind: string; title: string; detail: string }) =>
    f.kind === "changed" || f.kind === "taken_back" ? `${f.title} ${f.detail}` : f.kind === "disclosed" || f.kind === "not_disclosed" ? `${f.title}, on signature ${signatures}` : f.title;
};
const TO_EXPLAIN = ["gap", "not_disclosed", "disclosed", "declared", "changed", "taken_back", "owner_gone", "mismatch", "low_cover"];
const GOES_WRONG = {
  person: { license: HARD, identity: ["Deactivated"], dea: ["Revoked", "down"], board_certification: ["Revoked"], discipline: ["report"], claims_history: ["report"], exclusion: ["listed", "down"], preclusion: ["listed"] },
  organization: { facility_license: HARD, facility_identity: ["Deactivated"], medicare_agreement: HARD.slice(0, 4), facility_exclusion: ["listed", "down"], accreditation: ["Lapsed"] },
} as const;

type Which = keyof typeof GOES_WRONG;
type At = Awaited<ReturnType<typeof applied>>;

const FORMS = ["application", "ownership"];
const FORM_LINES = ["application", "facility_application"];
const formOf = (file: CaseFile) => file.documents.filter((d) => FORMS.includes(d.kind)).at(-1) ?? null;
/** How long somebody's signature is good for, in days. */
const GOOD_FOR = { person: 120, organization: 180 };
/** What the newest form on a file says, straight from what was typed. */
const saidOn = (file: CaseFile, field: string) => file.readings.filter((r) => r.field === field && r.documentId === formOf(file)?.id).map((r) => r.value);
const yesOn = (file: CaseFile) => SERIOUS.filter((field) => saidOn(file, field).includes("yes"));

/** How often the walks have seen each of these. A walk that never gets there would be green for nothing. */
const seen = { "a yes that became a no": 0, "a yes on the first of three signatures": 0, "a sale without proof": 0, "a sale with proof": 0, "another sale after proof of the first": 0, "an excluded owner": 0, "a question that is still open on a form that is too old": 0, "a question that waits for an answer": 0, "a question that is over": 0, "a letter": 0, "a paper that nobody has read": 0 };

/** Everything about one walk: where it is, and what somebody who watched it would have written down. */
class Walk {
  day = FIRST;
  honest = false;
  /** What the sources say these days. */
  world: Record<string, string> = {};
  /** Every yes that was signed since the last approval, that form included, and how many forms ago the last time was. */
  yeses = new Map<string, number>();
  /** Owners somebody has found on the exclusion list, and whose sale somebody has seen proof of since the last signature. */
  listed = new Set<string>();
  proven = new Set<string>();
  /** Which sales somebody has ever seen proof of, file by file. */
  once = new Set<string>();
  /** What somebody at the plan has asked about, and when. */
  questions: { id: string; line: string; request: string; about: string[]; on: string; open: Set<string> }[] = [];
  /** What they were asked to send, by the request. */
  sending = new Set<string>();
  log: string[] = [];
  wrong: string[] = [];
  /** What was typed on the form that is about to be signed, in words of our own. */
  typing: { yes: string[]; owns: string[]; gone: string[] } = { yes: [], owns: [], gone: [] };

  constructor(
    readonly at: At,
    readonly which: Which,
    private readonly next: () => number,
  ) {
    says.next = (q: Question, usual: SourceAnswer) => this.answer(q, usual);
  }
  chance = (p: number) => this.next() < p;
  pick = <T>(list: readonly T[]): T => list[Math.floor(this.next() * list.length)]!;
  note = (what: string) => void this.log.push(`${this.day} ${what}`);
  bad = (what: string) => void (this.wrong.push(what), this.note(`!!! ${what}`));
  get coordinator() {
    return this.which === "organization" ? "ike" : "nora";
  }

  private answer(q: Question, usual: SourceAnswer): Reply | null {
    // Victor is on the list whatever else happens.
    if (q.requirementId === "owner_exclusion" && q.name === VICTOR) return { outcome: "answered", answer: { found: true, matches: [{ name: VICTOR, text: "Oklahoma.", since: "2021-04-20" }] } };
    const said = this.honest ? undefined : this.world[q.requirementId];
    if (!said) return null;
    if (said === "down") return { outcome: "down" };
    if (said === "listed") return { outcome: "answered", answer: { found: true, matches: [{ name: q.name ?? q.subject.name, text: "Oklahoma.", since: "2021-04-20" }] } };
    if (said === "report") return { outcome: "answered", answer: { ...usual, found: true, actions: [{ on: "2020-01-01", text: "A payment of $185,000." }] } };
    if (said.startsWith("another")) return { outcome: "answered", answer: { ...usual, ...(said.includes("name") && { name: "Somebody Else Entirely" }), ...(said.includes("number") && { number: "OK-DEMO-9999" }) } };
    return { outcome: "answered", answer: { ...usual, status: said } };
  }
  newWorld() {
    this.world = Object.fromEntries(Object.entries(GOES_WRONG[this.which]).filter(() => this.chance(0.18)).map(([id, what]) => [id, this.pick<string>(what)]));
  }

  open = async () => (await this.at.files()).find((f) => !f.decision) ?? null;
  newest = async () => (await this.at.files()).at(-1)!;
  /** What is signed now is one more form, and nobody has seen proof of anything on it. */
  async signed(id: string) {
    const file = await this.at.load(id);
    for (const r of file.readings) if (!r.grounded) this.bad(`nobody trusts what they typed: ${r.field}`);
    const kept = { yes: yesOn(file), owns: saidOn(file, "owner").filter((one) => one !== "nobody"), gone: saidOn(file, "owner_gone") };
    for (const what of ["yes", "owns", "gone"] as const) if ([...kept[what]].sort().join() !== [...this.typing[what]].sort().join()) this.bad(`they typed ${what}: ${this.typing[what]}, and the app has ${kept[what]}`);
    for (const [field, ago] of this.yeses) this.yeses.set(field, ago + 1);
    for (const field of yesOn(file)) this.yeses.set(field, 0);
    this.proven.clear();
  }

  /** What has to be on the page of the open file, whatever anybody has done so far. */
  async look() {
    const file = await this.open();
    if (!file || file.record.reason === "monitoring" || !formOf(file)) return;
    const now = evaluate(file, this.day);
    const takenBack = [...this.yeses].filter(([field]) => !yesOn(file).includes(field));
    const shown = now.findings.filter((f) => f.kind === "taken_back");
    if (shown.length !== takenBack.length) this.bad(`${takenBack.length} answers became a no, and the page has ${shown.length}`);
    if (takenBack.length > 0) seen["a yes that became a no"]++;
    const signatures = file.documents.filter((d) => FORMS.includes(d.kind)).length;
    if (takenBack.some(([, ago]) => ago > 1 && ago < signatures)) seen["a yes on the first of three signatures"]++;
    if (takenBack.length > 0 && now.route !== "committee") this.bad("one person could approve it, and a yes became a no");

    // Nobody waits for a new signature that they were never asked for. An older question on the same form is not that.
    const form = formOf(file)!;
    const tooOldOn = addDays(form.receivedOn, GOOD_FOR[this.which] + 1);
    const line = now.lines.find((one) => FORM_LINES.includes(one.requirement.id));
    if (line && tooOldOn <= this.day) {
      const asked = file.requests.filter((r) => r.requirementId === line.requirement.id && r.sentOn >= form.receivedOn && !file.documents.some((d) => d.requestId === r.id));
      const open = line.findings.filter((f) => !f.resolution).map((f) => `${file.record.id} ${f.id}`);
      if (this.questions.some((q) => q.on >= form.receivedOn && q.on < tooOldOn && q.about.some((id) => open.includes(id)))) seen["a question that is still open on a form that is too old"]++;
      if (line.state === "with_applicant" && !asked.some((r) => r.sentOn >= tooOldOn)) this.bad("the page waits for a new signature, and nobody has asked for one");
    }

    for (const one of now.lines) {
      const requests = file.requests.filter((r) => r.requirementId === one.requirement.id && r.target === one.target && !file.documents.some((d) => d.requestId === r.id));
      if (one.findings.some((f) => f.kind === "unreadable")) seen["a paper that nobody has read"]++;
      if (one.state === "with_applicant" && !requests.some((r) => this.sending.has(r.id))) this.bad(`the page waits for ${one.id}, and nobody has asked them to send it`);
    }
    for (const q of this.questions.filter((one) => one.id === file.record.id)) {
      const one = now.lines.find((each) => each.id === q.line);
      const open = one?.findings.filter((f) => !f.resolution) ?? [];
      const shows = new Set(open.map(subjectOf(file)));
      // It is really gone when nothing on the line could hide it.
      if (open.every((f) => f.settledBy.length > 0)) for (const what of q.open) if (!shows.has(what)) q.open.delete(what);
      const newest = file.requests.filter((r) => r.requirementId === one?.requirement.id && r.target === one.target).at(-1);
      if (newest?.id !== q.request || file.documents.some((d) => d.requestId === q.request)) continue;
      const waits = awaited(file, now).some((r) => r.id === q.request);
      if (q.open.size === 0) {
        seen["a question that is over"]++;
        if (waits) this.bad(`nothing they were asked about ${q.line} is open, and the question is`);
      }
      if (![...q.open].some((what) => shows.has(what))) continue;
      seen["a question that waits for an answer"]++;
      if (!waits) this.bad(`what they were asked about ${q.line} is open, and the question is not`);
    }

    const gone = saidOn(file, "owner_gone");
    for (const name of gone) {
      const sale = now.findings.find((f) => f.kind === "owner_gone" && f.title.startsWith(name));
      const proven = this.proven.has(name);
      if ((sale?.resolution?.outcome === "explained") !== proven) this.bad(`${name} has sold, ${proven ? "and" : "but nobody has seen"} proof, and the page says ${sale?.resolution?.outcome}`);
      seen[proven ? "a sale with proof" : "a sale without proof"]++;
      if (proven) this.once.add(`${file.record.id} ${name}`);
      else if (this.once.has(`${file.record.id} ${name}`)) seen["another sale after proof of the first"]++;
    }
    const owns = [...gone.filter((name) => !this.proven.has(name)), ...saidOn(file, "owner")];
    if (this.listed.has(VICTOR) && owns.some((one) => one.startsWith(VICTOR))) {
      seen["an excluded owner"]++;
      if (now.barred.length === 0) this.bad(`nothing holds the file, and ${VICTOR} is on the exclusion list`);
    }
  }

  private async typed(id: string): Promise<Answers> {
    const { owners } = (await this.at.start(id)).known;
    const typed = this.typeInto(owners);
    const now = [...owners.map((o, i) => ({ name: o.name, share: typed[`owns${i + 1}`] ?? o.share })), ...(typed.newOwner1 ? [{ name: typed.newOwner1, share: typed.newShare1! }] : [])];
    this.typing = {
      yes: Object.entries(BOXES).filter(([box]) => typed[box] === "yes").map(([, field]) => field),
      owns: now.filter((o) => o.share !== "0").map((o) => `${o.name}, ${o.share}%`),
      gone: now.filter((o) => o.share === "0").map((o) => o.name),
    };
    return typed;
  }
  private typeInto(owners: { name: string; share: string }[]): Answers {
    const share = (i: number) => `owns${i + 1}`;
    // Few say yes twice in a row, so there is often something that became a no.
    const says = (answer: string, field: string) => this.chance(this.yeses.get(field) === 0 ? 0.15 : 0.45) && { [answer]: "yes", [`${answer}Note`]: `Something on ${this.day}.` };
    if (this.which === "person") {
      return {
        ...says("felony", "felony"),
        ...says("discipline", "discipline_disclosed"),
        ...(this.chance(0.5) && { controlledDrugs: "yes" }),
        ...(this.chance(0.5) && { boardCertified: "yes" }),
        ...(this.chance(0.3) && { stillRight: "no", changed: `I moved, ${this.day}.` }),
      };
    }
    const sells = (name: string) => (this.honest ? name === VICTOR : this.chance(0.7));
    const gone = this.honest || this.chance(0.9) ? owners.flatMap((o, i) => (sells(o.name) ? [[share(i), "0"]] : [])) : [];
    // Somebody who has sold can have bought a part again.
    const back = this.honest ? [] : owners.flatMap((o, i) => (o.share === "0" && this.chance(0.8) ? [[share(i), "15"]] : []));
    const bought = !this.honest && this.chance(0.3) && !owners.some((o) => o.name === VICTOR) ? { newOwner1: VICTOR, newShare1: "20" } : {};
    const changes = { ...Object.fromEntries([...gone, ...back]), ...bought };
    return { ...says("agencyAction", "agency_action"), ...(Object.keys(changes).length > 0 && { stillRight: "no", changed: `The owners, on ${this.day}.`, ...changes }) };
  }

  async sign(file: CaseFile) {
    const { id } = file.record;
    if (!waitsForSignature(file, evaluate(file, this.day))) return;
    const typed = await this.typed(id);
    const result = await signReview(await this.at.as(id, this.day), id, await signingReview(this.at.db, this.at.ws, file, { typed }));
    this.note(`signs ${JSON.stringify(typed)}`);
    if (!result.ok) return this.bad(`could not sign: ${result.error}`);
    await this.signed(id);
  }
  async again() {
    const ways: CaseFile[] = [];
    for (const file of await this.at.files()) if ((await this.at.whyNot(file.record.id)) === null) ways.push(file);
    if (ways.length > 1) this.bad("there are two ways to apply again");
    const [from] = ways;
    if (!from) return false;
    const typed = await this.typed(from.record.id);
    const result = await applyAgain(await this.at.as(from.record.id, this.day), from.record.id, await signingAgain(this.at.db, this.at.ws, from, { typed }));
    this.note(`applies again ${JSON.stringify(typed)}`);
    if (!result.ok) this.bad(`could not apply again: ${result.error}`);
    else await this.signed(result.caseId);
    return result.ok;
  }

  async papers(id: string) {
    const as = await this.at.as(id, this.day);
    for (const { id: request, requirementId, target } of awaited(await this.at.load(id), await this.at.state(id, this.day))) {
      const q = this.questions.find((one) => one.request === request);
      if (!q || q.open.size === 0 || !this.chance(0.3)) continue;
      const result = await cmd.writeLetter(as, id, requirementId, target, "It was all as I said, and this is how it came to that.");
      this.note(`writes a letter about ${q.line}`);
      seen["a letter"]++;
      if (!result.ok) this.bad(`they were asked about ${q.line}, and nobody takes their letter: ${result.error}`);
    }
    if ((this.honest || this.chance(0.8)) && papersToSend(await this.at.load(id), await this.at.state(id, this.day)).length > 0) await sendAll(as, id);
    // The AI does not always answer.
    if ((this.honest || this.chance(0.5)) && unreadPapers(await this.at.load(id)).length > 0) await readPapers(as, id, { reader: reader() });
  }
  async check(id: string) {
    if ((await this.at.state(id, this.day)).lines.some((line) => line.state === "check" && line.source)) await cmd.runChecks(await this.at.as(this.coordinator, this.day), id, null);
    // A new answer can bring something back that did not show, so this is before anybody asks about it again.
    if (!this.honest) await this.look();
  }
  async askAgain(id: string) {
    for (const line of (await this.at.state(id, this.day)).lines.filter((one) => one.state === "settle" && one.check)) await cmd.runChecks(await this.at.as(this.coordinator, this.day), id, line.id);
    await this.look();
  }
  async settle(id: string, friendly: boolean, most = 40) {
    for (let i = 0; i < most; i++) {
      const f = (await this.at.state(id, this.day)).findings.find((one) => !one.resolution && one.settledBy.length > 0);
      if (!f) return;
      const kind = (["explained", "accepted_alternative", "not_the_same_person", "for_committee"] as const).find((one) => f.settledBy.includes(one))!;
      const isVictor = f.kind === "possible_match" && f.detail.includes(VICTOR);
      const outcome = isVictor ? "same_person" : friendly ? kind : this.pick(f.settledBy);
      const result = await cmd.settleFinding(await this.at.as(this.coordinator, this.day), id, { findingId: f.id, fingerprint: f.fingerprint, outcome, reason: "We looked at it together with them.", identityCheck: "Compared the number online." });
      this.note(`${f.title}: ${outcome}${result.ok ? "" : `, refused: ${result.error}`}`);
      if (!result.ok) return;
      const subject = subjectOf(await this.at.load(id))(f);
      for (const q of this.questions) if (q.id === id && q.line === f.lineId) q.open.delete(subject);
      if (isVictor) this.listed.add(VICTOR);
      if (f.kind === "owner_gone" && outcome === "explained") this.proven.add(f.title.replace(" is no longer an owner", ""));
      if (!friendly && this.chance(0.15)) return;
    }
  }
  async review(id: string) {
    for (const line of (await this.at.state(id, this.day)).lines.filter((one) => one.state === "review")) await cmd.reviewLine(await this.at.as(this.coordinator, this.day), id, line.id, line.fingerprint);
  }
  /** A question about what they said, while it is not settled. */
  async question(id: string) {
    const file = await this.at.load(id);
    const lines = evaluate(file, this.day).lines.filter((line) => line.state === "settle" && canRequest(line, file));
    if (lines.length === 0) return;
    const { ok } = await cmd.askApplicant(await this.at.as(this.coordinator, this.day), id, lines.map((line) => line.id), "Please tell us more about what you said here.");
    this.note(`asked about ${lines.map((line) => line.id)}${ok ? "" : ", refused"}`);
    const { requests } = await this.at.load(id);
    for (const line of ok ? lines : []) {
      const open = line.findings.filter((f) => !f.resolution && TO_EXPLAIN.includes(f.kind));
      const request = requests.filter((r) => r.requirementId === line.requirement.id && r.target === line.target).at(-1)!.id;
      this.questions.push({ id, line: line.id, request, on: this.day, about: open.map((f) => `${id} ${f.id}`), open: new Set(open.map(subjectOf(file))) });
    }
  }
  async askFor(id: string) {
    const missing = (await this.at.state(id, this.day)).lines.filter((line) => line.state === "ask_applicant");
    if (missing.length > 0) {
      const before = new Set((await this.at.load(id)).requests.map((r) => r.id));
      await cmd.askApplicant(await this.at.as(this.coordinator, this.day), id, missing.map((line) => line.id), "Please send us what is missing here.");
      for (const r of (await this.at.load(id)).requests) if (!before.has(r.id)) this.sending.add(r.id);
    }
    // What the accreditor said can be over as well.
    const accreditor = (await this.at.state(id, this.day)).lines.find((line) => line.requirement.id === "accreditation" && line.state === "with_applicant");
    if (accreditor && this.honest) await cmd.runChecks(await this.at.as(this.coordinator, this.day), id, accreditor.id);
  }

  async decide(id: string, outcome: "approved" | "declined") {
    const file = await this.at.load(id);
    const now = evaluate(file, this.day);
    const whole = file.record.reason !== "monitoring";
    const could = now.stage === "ready" && now.barred.length === 0;
    // If the database refuses what the app lets through, this throws, and the walk ends with that.
    const { ok } = await this.at.decide(id, { outcome, ...(outcome === "declined" && now.unfinished && { grounds: "unfinished" }) }, this.day);
    this.note(`${outcome} ${file.record.reason}, ${now.stage}, ${now.barred.length} barred: ${ok ? "saved" : "refused"}`);
    if (outcome === "approved" && ok !== could) this.bad(`the page and the decision do not agree: ${now.stage}, ${now.barred}`);
    if (outcome === "declined" && !ok && (now.stage === "ready" || now.unfinished)) this.bad("nobody can say no");
    if (!ok || outcome === "declined") return;

    const { decision } = await this.at.load(id);
    if (whole && yesOn(file).length < this.yeses.size && decision!.route !== "committee") this.bad("one person has approved it, and a yes became a no");
    // Whoever approved it has read all of that. From here on it is about the form they said yes to.
    if (whole) this.yeses = new Map(yesOn(file).map((field) => [field, 0]));
    const [claims] = (await this.at.claims(this.at.id)) ?? [];
    const owns = (await this.at.owners()).some((o) => o.startsWith(VICTOR));
    if (owns && this.listed.has(VICTOR) && claims === "in_network") this.bad(`claims pays a hospital of ${VICTOR}`);
  }

  /** One thing that somebody does. */
  async step() {
    const file = await this.open();
    const what = this.next();
    if (what < 0.22) {
      this.day = addDays(this.day, this.pick([0, 1, 7, 31, 125, 190]));
      if (this.chance(0.6)) this.newWorld();
    } else if (what < 0.34) await cmd.runMonthly(await this.at.as("ruth", this.day));
    else if (!file) {
      if (this.chance(0.7)) await this.again();
    } else if (what < 0.5) await this.sign(file);
    else {
      const { id } = file.record;
      if (what < 0.88) {
        await this.papers(id);
        if (this.chance(0.85)) await this.check(id);
        if (this.chance(0.3)) await this.question(id);
        if (this.chance(0.85)) await this.settle(id, this.chance(0.4));
        if (this.chance(0.85)) await this.review(id);
        if (this.chance(0.5)) await this.askFor(id);
      }
      await this.decide(id, this.chance(0.55) ? "approved" : "declined");
    }
  }

  /** From here on everybody is honest and every source answers. */
  async end() {
    this.honest = true;
    this.note("everybody is honest now");
    for (let i = 0; i < 9; i++) {
      this.day = addDays(this.day, 1);
      const [member] = await loadMemberships(this.at.db, this.at.ws);
      const file = await this.open();
      if (!file && member?.status === "active") {
        const [claims] = (await this.at.claims(this.at.id)) ?? [];
        if (claims !== "in_network") this.bad(`they are in, and claims hears ${claims}`);
        return;
      }
      if (!file) {
        if (await this.again()) continue;
        // This demo takes five applications from one provider.
        if ((await this.at.files()).filter((f) => f.record.reason === "initial").length < 5) this.bad("nobody can apply again");
        return;
      }
      const { id, reason } = file.record;
      await this.sign(file);
      await this.papers(id);
      await this.check(id);
      await this.askFor(id);
      await this.papers(id);
      await this.check(id);
      await this.settle(id, true);
      await this.check(id);
      await this.review(id);
      const now = await this.at.state(id, this.day);
      // Not built yet, see the page about applying: nobody can sign a first application once more.
      if (reason === "initial" && problems(now).includes("needs a new signature")) return;
      if (now.stage === "ready") await this.decide(id, now.barred.length > 0 ? "declined" : "approved");
      else this.note(`still ${now.stage}: ${problems(now)}`);
    }
    this.bad("nobody got to an end in nine days");
  }
}

async function begin(which: Which, start: "applicant" | "member", seed: number) {
  const next = chances(seed * 7919);
  const guilty = which === "person" && next() < 0.4;
  const at = await applied(which, which === "organization" ? { owners: [{ name: "Delia Farrow", share: "35" }] } : guilty ? { answers: { felony: { felony: "yes", felonyNote: "Tax fraud, in Oklahoma, in 2019." } } } : {});
  const walk = new Walk(at, which, next);
  walk.typing = { yes: which === "organization" ? ["agency_action"] : guilty ? ["felony"] : [], owns: which === "organization" ? ["Delia Farrow, 35%"] : [], gone: [] };
  await walk.signed(at.id);
  if (start === "member") {
    await at.work(at.id, walk.day);
    await walk.decide(at.id, "approved");
    walk.day = addDays(walk.day, walk.pick([190, 200, 230, 330]));
    const { id } = ((await at.files()).find((f) => f.record.id !== at.id) ?? (await at.load(await at.review(walk.day)))).record;
    await walk.sign(await at.load(id));
    await walk.look();
    // Often the board has another name for them, and somebody asks about it.
    const board = (says: string) => void (walk.world = { [which === "person" ? "license" : "facility_license"]: says });
    if (walk.chance(0.7)) board("another name");
    // Some plans are so slow that a review is signed two or three times.
    for (let more = walk.pick([0, 1, 2, 2, 2]); more > 0; more--) {
      if (walk.chance(0.9)) {
        await walk.papers(id);
        await walk.check(id);
        const asks = walk.chance(0.8);
        if (asks) await walk.question(id);
        // They answer on the same day, and it is not enough.
        if (asks && walk.chance(0.5)) {
          await walk.papers(id);
          await walk.question(id);
        }
        // The board is asked again on the same day, and says something else.
        if (asks && walk.chance(0.4)) {
          board(walk.pick(["another name and number", "another number", "another name"]));
          await walk.askAgain(id);
        }
        await walk.settle(id, true, asks ? walk.pick([1, 2, 40, 40]) : 40);
        await walk.look();
      }
      walk.day = addDays(walk.day, which === "person" ? 125 : 185);
      await walk.look();
      await walk.sign(await at.load(id));
      await walk.look();
    }
  }
  walk.newWorld();
  return walk;
}

afterAll(() => {
  if (process.env.WALK_FROM === undefined) expect(Object.entries(seen).filter(([, times]) => times < 3)).toEqual([]);
  else writeSync(2, `${JSON.stringify(seen)}\n`);
});

// These are the first ones that get to all of the above.
const FROM = Number(process.env.WALK_FROM ?? 13);
const MANY = Number(process.env.WALK_MANY ?? 6);
describe.each([
  ["person", "applicant"],
  ["person", "member"],
  ["organization", "applicant"],
  ["organization", "member"],
] as const)("%s, who begins as %s", (which, start) => {
  it.each(Array.from({ length: MANY }, (_, i) => FROM + i))("walk %i", { timeout: 120_000 }, async (seed) => {
    const walk = await begin(which, start, seed);
    for (let i = 0; i < 16 && walk.wrong.length === 0; i++) {
      await walk.step();
      await walk.look();
    }
    await walk.end();
    expect(walk.wrong, walk.log.join("\n")).toEqual([]);
  });
});
