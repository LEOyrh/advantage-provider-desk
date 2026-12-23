// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { daysBetween, longDate } from "./dates";
import { cannotDecide } from "./decide";
import { openRequest, peopleWhoWorkedOn, type Evaluation } from "./evaluate";
import { evidenceHash, evidenceRecord } from "./evidence";
import { CLOCK, REQUIREMENTS, SOURCE_NAMES } from "./policy";
import type { ApplicantRequest, CaseFile, Person } from "./types";

/**
 * Who hears about what. A file is compared with how it was before a change, so a new command cannot forget to tell
 * anyone. Reminders come from the same file and the date. No AI, no database, no clock of its own.
 */

/** Every kind of notice, and whether it goes out by email too. */
export const EMAILED = {
  signed: true,
  asked: true,
  answered: false,
  ready: false,
  decided: true,
  source_down: false,
  deadline: true,
  found: true,
  invited: false,
  email_failed: false,
} as const;
export type NoticeKind = keyof typeof EMAILED;

/** These wait for whoever gets them. Their email says so, and no more. */
export const ASKS: readonly NoticeKind[] = ["asked", "deadline"];

/** A deadline this many days away is worth a notice. */
export const SOON = 5;

export interface Notice {
  to: string;
  kind: NoticeKind;
  caseId: string | null;
  /** Nobody is told the same thing about the same thing twice. It starts with the file, because two can have the same deadline. */
  about: string;
  says: string;
}

export interface Moment {
  file: CaseFile;
  state: Evaluation;
}

const listed = (requests: ApplicantRequest[]) => [...new Set(requests.map((r) => REQUIREMENTS.find((one) => one.id === r.requirementId)!.title))].join(", ");

const applicantOf = ({ file }: Moment, people: Person[]) => people.filter((p) => p.caseId === file.record.id).map((p) => p.id);

/** Whoever could sign this file today: the chair for the committee, or a medical director when the file is clean. */
const decidersOf = ({ file, state }: Moment, people: Person[]) =>
  people.filter((p) => p.role === (state.route === "committee" ? "committee_chair" : "medical_director") && cannotDecide(state, p, peopleWhoWorkedOn(file)) === null).map((p) => p.id);

const about = (caseId: string, news: Notice[]) => (to: string[], kind: NoticeKind, what: string, says: string) =>
  void news.push(...to.map((one) => ({ to: one, kind, caseId, about: `${caseId} ${what}`, says })));

/** What changed on one file, and who has to know. `before` is null for a file that just came in. */
export function newsOn(before: Moment | null, after: Moment, people: Person[]): Notice[] {
  const { file, state } = after;
  const { id, subject, assignedTo } = file.record;
  const applicant = applicantOf(after, people);
  const news: Notice[] = [];
  const tell = about(id, news);
  const added = <T extends { id: string }>(rows: T[], old: T[] = []) => rows.filter((row) => !old.some((o) => o.id === row.id));

  if (!before) {
    tell(applicant, "signed", id, "Your application is in. There is nothing else to do right now.");
    tell([assignedTo], "signed", id, `${subject.name} sent an application. The file is yours.`);
  }

  const asked = added(file.requests, before?.file.requests);
  if (asked.length > 0) tell(applicant, "asked", asked[0].id, `We need something from you by ${longDate(asked[0].dueOn)}: ${listed(asked)}.`);

  for (const document of added(file.documents, before?.file.documents).filter((d) => d.requestId !== null)) tell([assignedTo], "answered", document.id, `${subject.name} sent "${document.title}".`);

  // New evidence can open a finished file again. Once it is finished for the second time, that is news again.
  if (state.stage === "ready" && before?.state.stage !== "ready")
    tell(decidersOf(after, people), "ready", evidenceHash(evidenceRecord(file, state)), `${subject.name}: the file is ready for ${state.route === "committee" ? "the committee" : "a medical director"}.`);

  const { decision } = file;
  if (decision && !before?.file.decision) {
    const by = people.find((p) => p.id === decision.decidedBy)!.name;
    tell(applicant, "decided", id, "There is a decision on your application.");
    tell([assignedTo], "decided", id, decision.outcome === "approved" ? `${by} approved ${subject.name}.` : `${by} declined ${subject.name}. The written notice is due within ${CLOCK.denialNotice} days.`);
  }
  return news;
}

/** What nobody did yet, and who could. Asked once a day for each file. */
export function remindersOn(now: Moment, today: string, people: Person[]): Notice[] {
  const { file, state } = now;
  const { id, subject, assignedTo } = file.record;
  if (file.decision) return [];
  const news: Notice[] = [];
  const tell = about(id, news);

  for (const { check, findings } of state.lines)
    if (check && check.checkedOn < today && findings.some((f) => f.kind === "source_down"))
      tell([assignedTo], "source_down", `${check.source} ${check.checkedOn}`, `${subject.name}: no answer on ${longDate(check.checkedOn)}. Source: ${SOURCE_NAMES[check.source]}. Ask again, or check by hand.`);

  const { clock } = state;
  if (clock && clock.daysLeft <= SOON) {
    const ready = state.stage === "ready";
    const what = clock.label === "Decide" && !ready ? "some lines are open, and the decision is due" : clock.label.toLowerCase();
    tell(ready ? decidersOf(now, people) : [assignedTo], "deadline", `${clock.label} ${clock.dueOn}`, `${subject.name}: ${what} by ${longDate(clock.dueOn)}.`);
  }

  const waiting = file.requests.filter((r) => openRequest(file, r.requirementId, r.target)?.id === r.id && daysBetween(today, r.dueOn) <= SOON);
  for (const dueOn of new Set(waiting.map((r) => r.dueOn)))
    tell(applicantOf(now, people), "deadline", `Send ${dueOn}`, `Please send this by ${longDate(dueOn)}: ${listed(waiting.filter((r) => r.dueOn === dueOn))}.`);
  return news;
}
