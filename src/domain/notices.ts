// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, daysBetween, longDate } from "./dates";
import { cannotDecide } from "./decide";
import { needsCommittee, peopleWhoWorkedOn } from "./evaluate";
import type { Moment } from "./evaluate/line";
import { awaited } from "./evaluate/requests";
import { formsOn } from "./evaluate/signed-form";
import { evidenceHash, evidenceRecord } from "./evidence";
import { CLOCK, REQUIREMENTS, SOURCE_NAMES } from "./policy";
import { waitsForSignature } from "./review";
import { waitingDecline } from "./second-review";
import type { ApplicantRequest, CaseFile, Person, ProposedDecline } from "./types";

/**
 * Works out who is notified about what. It compares a file before and after a change, so a new command can't forget to
 * notify someone. Reminders are worked out from the file and the date.
 */

/** Every kind of notice, and whether it is also sent by email. */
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
  escalated: true,
  replied: false,
  second_look: false,
  review: false,
  roster: false,
  feed: false,
  second_review: false,
  returned: false,
} as const;
export type NoticeKind = keyof typeof EMAILED;

/** Notices that ask the recipient to do something. The email says so without giving details. */
export const ASKS: readonly NoticeKind[] = ["asked", "deadline"];

/** Send a reminder when a deadline is this many days away or less. */
export const SOON = 5;

export interface Notice {
  to: string;
  kind: NoticeKind;
  caseId: string | null;
  /**
   * Prevents duplicate notices about the same thing. It starts with the file ID, because two files can have the same
   * deadline.
   */
  about: string;
  says: string;
}

const listed = (requests: ApplicantRequest[]) => [...new Set(requests.map((r) => REQUIREMENTS.find((one) => one.id === r.requirementId)!.title))].join(", ");

const applicantOf = ({ file }: Moment, people: Person[]) => people.filter((p) => p.caseId === file.record.id).map((p) => p.id);

/**
 * The people who can decide this file today: the committee chair, or a medical director if it doesn't need the
 * committee.
 */
const decidersOf = ({ file, state }: Moment, people: Person[]) =>
  people.filter((p) => p.role === (needsCommittee(state) ? "committee_chair" : "medical_director") && cannotDecide(state, p, peopleWhoWorkedOn(file), waitingDecline(file, state)) === null).map((p) => p.id);

const about = (caseId: string, news: Notice[]) => (to: string[], kind: NoticeKind, what: string, says: string) =>
  void news.push(...to.map((one) => ({ to: one, kind, caseId, about: `${caseId} ${what}`, says })));

/** The notices for a change on one file. `before` is null for a new file. */
export function newsOn(before: Moment | null, after: Moment, people: Person[]): Notice[] {
  const { file, state } = after;
  const { id, subject, assignedTo } = file.record;
  const applicant = applicantOf(after, people);
  const news: Notice[] = [];
  const tell = about(id, news);
  const added = <T extends { id: string }>(rows: T[], old: T[] = []) => rows.filter((row) => !old.some((o) => o.id === row.id));

  const opened = !before && waitsForSignature(file, state);
  if (opened) tell([assignedTo], "review", id, `Recredentialing for ${subject.name} is open and needs their signature. The decision is due by ${longDate(file.record.dueOn!)}.`);
  else if (!before) {
    tell(applicant, "signed", id, "We received your application. Your file shows the next step.");
    tell([assignedTo], "signed", id, `${subject.name} sent an application. The file is assigned to you.`);
  }

  const asked = added(file.requests, before?.file.requests);
  if (opened) tell(applicant, "asked", asked[0].id, `Your recredentialing is due. Please review your information, answer the questions and sign by ${longDate(asked[0].dueOn)}.`);
  else if (asked.length > 0) tell(applicant, "asked", asked[0].id, `We need something from you by ${longDate(asked[0].dueOn)}: ${listed(asked)}.`);

  // A provider can sign the recredentialing form again without being asked.
  const signed = before ? formsOn(file) : [];
  for (const document of added(file.documents, before?.file.documents).filter((d) => d.requestId !== null || signed.includes(d))) tell([assignedTo], "answered", document.id, `${subject.name} sent "${document.title}".`);

  const name = (who: string) => people.find((p) => p.id === who)?.name ?? "A colleague";
  for (const e of added(file.escalations, before?.file.escalations)) tell([e.to], "escalated", e.id, `${name(e.askedBy)} has a question for you about ${subject.name}. Please answer by ${longDate(e.dueOn)}.`);
  for (const e of file.escalations)
    if (e.reply?.kind === "answered" && !before?.file.escalations.find((old) => old.id === e.id)?.reply) tell([e.askedBy], "replied", e.id, `${name(e.to)} answered your question about ${subject.name}.`);

  for (const { check, findings } of state.lines) {
    if (!check || !findings.some((f) => f.kind === "second_look") || before?.file.checks.some((c) => c.id === check.id)) continue;
    tell(people.filter((p) => p.role === "coordinator" && p.id !== check.checkedBy).map((p) => p.id), "second_look", check.id, `${subject.name}: ${name(check.checkedBy!)} verified an item manually. A second person has to repeat the check.`);
  }

  // New evidence can reopen a file that was ready, so its hash is part of the ID. The deciders are then notified again.
  if (state.stage === "ready" && before?.state.stage !== "ready")
    tell(decidersOf(after, people), "ready", evidenceHash(evidenceRecord(file, state)), `${subject.name}: the file is ready for ${needsCommittee(state) ? "the committee" : "a medical director"}.`);

  // Only the chair and the second reviewer are notified before a decline is final.
  for (const proposed of file.proposedDeclines) {
    const was = before?.file.proposedDeclines.find((p) => p.id === proposed.id);
    if (!was) tell([proposed.reviewer], "second_review", proposed.id, `${name(proposed.by)} signed a decision to decline ${subject.name} and asks you to review it for discrimination.`);
    else if (!was.end && proposed.end?.kind === "sent_back") tell([proposed.by], "returned", proposed.id, `${name(proposed.reviewer)} sent the decision to decline ${subject.name} back to you. Open the file to read the reason.`);
    else if (!was.end && proposed.end?.kind === "withdrawn") tell([proposed.reviewer], "returned", proposed.id, `${name(proposed.by)} withdrew the decision to decline ${subject.name}, so you don't have to review it.`);
  }

  const { decision } = file;
  if (decision && !before?.file.decision) {
    const by = name(decision.decidedBy);
    tell(applicant, "decided", id, file.record.reason === "recredentialing" ? "There is a decision on your recredentialing." : "There is a decision on your application.");
    if (decision.outcome === "approved") tell([assignedTo], "decided", id, `${by} approved ${subject.name}.`);
    else {
      const second = name(decision.fairnessReviewer!);
      const notice = `The written notice is due by ${longDate(addDays(decision.decidedOn, CLOCK.denialNotice))}.`;
      tell([assignedTo], "decided", id, `${by} declined ${subject.name}, and ${second} confirmed it. ${notice}`);
      tell([decision.decidedBy], "decided", id, `${second} confirmed your decision to decline ${subject.name}. ${notice}`);
    }
  }
  return news;
}

/** The notices for the chair and the second reviewer when the evidence changed during the second review. */
export function lapsedNews(file: CaseFile, proposed: ProposedDecline): Notice[] {
  const { id, subject } = file.record;
  const news: Notice[] = [];
  const tell = about(id, news);
  tell([proposed.by], "returned", proposed.id, `The evidence for ${subject.name} changed before the second review, so your decline was canceled. The file needs a new decision.`);
  tell([proposed.reviewer], "returned", proposed.id, `The evidence for ${subject.name} changed, so the decline was canceled and you don't have to review it.`);
  return news;
}

/**
 * Reminders are stored under the first name each deadline had. This keeps a renamed deadline from sending its reminder
 * twice.
 */
const STORED_AS: Record<string, string> = {
  "Complete recredentialing": "Finish the review",
  "Complete the file": "Finish the whole file",
  "Notify the applicant of missing items": "Tell the applicant what is missing",
  "Start all source checks": "Start every source check",
  "Make a decision": "Decide",
};

/** Reminders about open work, for the people who can do it. This runs once a day for each file. */
export function remindersOn(now: Moment, today: string, people: Person[]): Notice[] {
  const { file, state } = now;
  const { id, subject, assignedTo } = file.record;
  if (file.decision) return [];
  const news: Notice[] = [];
  const tell = about(id, news);

  for (const { check, findings } of state.lines)
    if (check && check.checkedOn < today && findings.some((f) => f.kind === "source_down"))
      tell([assignedTo], "source_down", `${check.source} ${check.checkedOn}`, `${subject.name}: no response on ${longDate(check.checkedOn)}. Source: ${SOURCE_NAMES[check.source]}. Check again, or verify it manually.`);

  const { clock } = state;
  const waiting = waitingDecline(file, state);
  // The deadline still applies during the second review. The reviewer can confirm it or send it back, and the chair can
  // withdraw it.
  if (waiting) {
    if (clock && clock.daysLeft <= SOON) tell([waiting.reviewer, waiting.by], "deadline", `Second review ${clock.dueOn}`, `${subject.name}: the decline still needs its second review, and the decision is due by ${longDate(clock.dueOn)}.`);
  } else if (clock && clock.daysLeft <= SOON) {
    const ready = state.stage === "ready";
    const what = clock.label === "Make a decision" && !ready ? "some items are open, and the decision is due" : clock.label.toLowerCase();
    tell(ready ? decidersOf(now, people) : [assignedTo], "deadline", `${STORED_AS[clock.label] ?? clock.label} ${clock.dueOn}`, `${subject.name}: ${what} by ${longDate(clock.dueOn)}.`);
  }

  if (state.unfinished && !waiting)
    tell(people.filter((p) => p.role === "committee_chair").map((p) => p.id), "deadline", `Unfinished ${file.record.dueOn}`, `${subject.name} did not complete the recredentialing that was due ${longDate(file.record.dueOn!)}. The committee can remove them from the network.`);

  for (const e of file.escalations) {
    if (e.reply || e.dueOn > today) continue;
    tell([e.to], "deadline", `Answer ${e.id}`, `${subject.name}: a question needs your answer. It was due ${longDate(e.dueOn)}.`);
    // A late answer is also reported to the person who asked and to compliance.
    if (e.dueOn < today) tell([...new Set([e.askedBy, ...people.filter((p) => p.role === "compliance").map((p) => p.id)])].filter((who) => who !== e.to), "deadline", `Late ${e.id}`, `${subject.name}: a question to ${people.find((p) => p.id === e.to)?.name} has not been answered since ${longDate(e.askedOn)}.`);
  }

  const wanted = awaited(file, state).filter((r) => daysBetween(today, r.dueOn) <= SOON);
  for (const dueOn of new Set(wanted.map((r) => r.dueOn)))
    tell(applicantOf(now, people), "deadline", `Send ${dueOn}`, `Please send this by ${longDate(dueOn)}: ${listed(wanted.filter((r) => r.dueOn === dueOn))}.`);
  return news;
}
