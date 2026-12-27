// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { cannotDecide } from "./decide";
import { due, fullName } from "./describe";
import { openQuestions, peopleWhoWorkedOn } from "./evaluate";
import type { Evaluation, LineState } from "./evaluate/line";
import { awaited } from "./evaluate/requests";
import { plural } from "./labels";
import { waitingDecline } from "./second-review";
import type { CaseFile, Person } from "./types";

/** The whole plan on one page: what is left to do, and who does it next. Everything is counted from the files each time. */

export interface Item {
  file: CaseFile;
  state: Evaluation;
}

/** In the order somebody would pick it up. */
export const WORK: [LineState, string][] = [
  ["settle", "Resolve an issue"],
  ["confirm", "Repeat a manual check"],
  ["read", "Read a value manually"],
  ["check", "Check a source"],
  ["ask_applicant", "Ask the applicant"],
  ["review", "Review an item"],
  ["with_colleague", "Waiting for a colleague"],
  ["with_applicant", "Waiting for the applicant"],
];

const open = (items: Item[]) => items.filter(({ state }) => state.stage !== "decided");

/** How many lines of the open files wait for each kind of work. Kinds that nothing waits for are left out. */
export function workLeft(items: Item[]): { state: LineState; name: string; lines: number; files: number }[] {
  return WORK.map(([state, name]) => {
    const counts = open(items).map((item) => item.state.lines.filter((line) => line.state === state).length);
    return { state, name, lines: counts.reduce((sum, n) => sum + n, 0), files: counts.filter(Boolean).length };
  }).filter(({ lines }) => lines > 0);
}

const byDeadline = (a: Item, b: Item) => (a.state.clock?.dueOn ?? "9999").localeCompare(b.state.clock?.dueOn ?? "9999");

/** The files this person can decide today. The chair can also end a review that was never finished, and that one is not ready. */
export const toDecide = (person: Person, items: Item[]) => items.filter(({ file, state }) => cannotDecide(state, person, peopleWhoWorkedOn(file), waitingDecline(file, state)) === null);

/** The declines that this person was asked to check for discrimination. */
export const toConfirm = (person: Person, items: Item[]) => items.filter(({ file, state }) => waitingDecline(file, state)?.reviewer === person.id);

/** What waits for one person, in a sentence. Null when nothing does. */
export function waitsForPerson(person: Person, items: Item[], monthly: { dueOn: string; daysLeft: number }): string | null {
  const asked = open(items).filter(({ state }) => openQuestions(state).some((e) => e.to === person.id)).length;
  const question = asked > 0 && `${plural(asked, "question")} from a colleague`;
  const say = (...parts: (string | false)[]) => parts.filter(Boolean).join(". ") || null;

  if (person.role === "coordinator") {
    const mine = open(items).filter(({ file, state }) => state.stage === "working" && file.record.assignedTo === person.id).sort(byDeadline);
    const [first] = mine;
    return say(first !== undefined && `${plural(mine.length, "file")}. Next is ${fullName(first.file.record.subject)}${first.state.clock ? `, ${due(first.state.clock).toLowerCase()}` : ""}`, question);
  }
  if (person.role === "medical_director" || person.role === "committee_chair") {
    const mine = toDecide(person, items);
    const second = toConfirm(person, items).length;
    return say(second > 0 && `${plural(second, "decline")} for your second review`, mine.length > 0 && `${plural(mine.length, "file")} to decide. Next is ${fullName(mine.sort(byDeadline)[0].file.record.subject)}`, question);
  }
  if (person.role === "compliance") return say(`Monthly monitoring, ${due({ label: "", ...monthly }).toLowerCase()}`, question);
  if (person.role === "applicant") {
    const theirs = items.find(({ file }) => file.record.id === person.caseId);
    const wanted = theirs && theirs.state.stage !== "decided" ? awaited(theirs.file, theirs.state).length : 0;
    return wanted > 0 ? `${plural(wanted, "document")} to send` : null;
  }
  return null;
}
