// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use server";

import { refresh, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { BOXES } from "@/domain/review";
import type { Person, SourceAnswer } from "@/domain/types";
import { readersFor } from "@/extraction/readers";
import * as again from "@/server/again";
import * as commands from "@/server/commands";
import * as declines from "@/server/declines";
import { deliverSoon, getDesk, siteAddress } from "@/server/desk";
import type { Refusal, Result } from "@/server/context";
import { sendChanges } from "@/server/feed";
import * as feed from "@/server/feed-commands";
import * as invitations from "@/server/invitations";
import { mayInvite } from "@/server/invitations";
import { markRead } from "@/server/notices";
import * as lessons from "@/server/lessons";
import * as papers from "@/server/papers";
import * as rosters from "@/server/rosters";
import * as scans from "@/server/scans";
import * as reviews from "@/server/sign-review";
import { findSamples, findSession, getSession, opensFiles, rememberPerson, rememberWorkspace, type Session } from "@/server/session";
import { STOPS } from "@/guide/stops";
import { visitorMark } from "@/server/visitor";
import * as workspaces from "@/server/workspace";

/**
 * The server actions for the staff pages and for an applicant's own file. Each one reads the form, checks its shape,
 * gets the person from the session and calls a command. The commands contain the rules.
 */

export type FormState = Result | null;

/** Rejects the null character, because Postgres can't store it. */
const typed = z.string().refine((value) => !value.includes("\0"));
const text = typed.max(2000);
const short = typed.max(200);
const id = typed.min(1).max(120);

/** Reads the named fields. Returns null if one is invalid, for example because the form was tampered with. */
function read<T extends z.ZodRawShape>(form: FormData, shape: T): z.infer<z.ZodObject<T>> | null {
  const values = Object.fromEntries(Object.keys(shape).map((key) => [key, form.get(key) ?? ""]));
  const parsed = z.object(shape).safeParse(values);
  return parsed.success ? parsed.data : null;
}

const RECRUITER = "tessa";
const UNREADABLE: Refusal = { ok: false, error: "That form was not complete. Reload the page and try again." };

/**
 * The change is already saved, so a failure in the claims system is only logged here. Unsent changes are tried again
 * later.
 */
async function tellClaims() {
  const session = await findSession();
  if (session) await sendChanges(session.db, session.workspaceId).catch((error) => console.error("Could not send changes to the claims system.", error));
}

async function finish(work: Promise<Result>): Promise<Result> {
  const result = await work;
  if (result.ok) {
    await tellClaims();
    refresh();
    deliverSoon();
  }
  return result;
}

/** Handles most forms: reads the fields and passes them to one command. `otherwise` is the error for invalid fields. */
async function saveForm<T extends z.ZodRawShape>(
  form: FormData,
  shape: T,
  command: (session: Session, input: z.infer<z.ZodObject<T>>) => Promise<Result>,
  otherwise = UNREADABLE.error,
): Promise<Result> {
  const input = read(form, shape);
  return input ? finish(command(await getSession(), input)) : { ok: false, error: otherwise };
}

/** Opens the sample files. Uses the copy this browser already has, or creates a new one. */
export async function openDemo(form?: FormData): Promise<void> {
  const recruits = form?.get("as") === "recruiter";
  const session = await findSession();
  if (!session || session.owned) {
    const db = await getDb();
    const from = await visitorMark();
    let samples = await findSamples(db);
    if (!samples) {
      if (!(await workspaces.hasRoom(db, from))) redirect("/?busy=1");
      samples = await workspaces.createWorkspace(db, from);
    }
    await rememberWorkspace(samples, recruits ? RECRUITER : undefined);
  } else if (recruits) await rememberPerson(RECRUITER);
  redirect(recruits ? "/invitations" : "/overview");
}

/**
 * Replaces the sample files with a fresh copy. A workspace that belongs to an account is kept, because it contains
 * signed applications.
 */
export async function startOver(): Promise<void> {
  const session = await getSession();
  if (session.owned) redirect("/queue");
  const from = await visitorMark();
  if (!(await workspaces.mayStartOver(session.db, from))) redirect("/?busy=today");
  const fresh = await workspaces.startOver(session.db, session.workspaceId, from);
  if (fresh) await rememberWorkspace(fresh);
  redirect("/overview");
}

/**
 * Opens a page of the tour as the person it is written for. The tour needs the sample files, so it doesn't run in an
 * account's workspace.
 */
export async function showStop(index: number): Promise<void> {
  const session = await getSession();
  const stop = Number.isInteger(index) ? STOPS[index] : undefined;
  if (!stop || session.owned) return;
  if (stop.as) await rememberPerson(stop.as);
  redirect(stop.page);
}

/**
 * Switches back to the person from before the tour. The tour can end as an applicant, who can see only one file and has
 * no menu.
 */
export async function leaveTour(before: string): Promise<void> {
  const session = await getSession();
  const person = session.people.find((p) => p.id === before);
  if (!person || session.owned) return;
  await rememberPerson(person.id);
  redirect(onlyPageOf(person) ?? "/overview");
}

/** Applicants and recruiters can open only one page. Other roles return null. */
const onlyPageOf = (person: Person) => (person.role === "applicant" ? `/cases/${person.caseId}` : person.role === "recruiter" ? "/invitations" : null);

export async function actAs(form: FormData): Promise<void> {
  const session = await getSession();
  const person = session.people.find((p) => p.id === form.get("person"));
  if (!person) return;
  await rememberPerson(person.id);
  const only = onlyPageOf(person);
  if (only) redirect(only);
  const from = String(form.get("from") ?? "");
  if (from === "/invitations" && mayInvite(person.role)) redirect(from);
  redirect(/^\/(overview|cases|problems|scans|network|monitoring|rules|log|alerts|notices)(\/[\w-]+)*$/.test(from) && session.person.role !== "applicant" ? from : "/queue");
}

/** Opens the page a notice is about and marks the notice as read. */
export async function openNotice(form: FormData): Promise<void> {
  const session = await getSession();
  const input = read(form, { notice: id });
  const notice = input && (await markRead(session, [input.notice]));
  // The top bar is cached between pages, so its number of unread notices has to be refreshed.
  revalidatePath("/(desk)", "layout");
  redirect(!notice ? "/notices" : notice.kind === "feed" ? "/feed" : notice.caseId ? `/cases/${notice.caseId}` : "/invitations");
}

export async function readNotices(form: FormData): Promise<void> {
  const session = await getSession();
  const input = read(form, { shown: typed.max(200_000) });
  if (input) await markRead(session, input.shown.split(","));
  refresh();
}

export async function askSources(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, lineId: short },
    (session, input) => commands.runChecks(session, input.caseId, input.lineId || null),
  );
}

export async function recordHandCheck(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    {
      caseId: id,
      lineId: id,
      name: short,
      number: short,
      status: short,
      expires: z.union([z.literal(""), z.iso.date()]),
      reference: text,
    },
    (session, input) => commands.checkByHand(session, input.caseId, input.lineId, input),
  );
}

export async function recordReading(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, documentId: id, field: id, value: short, quote: text },
    (session, input) => commands.readByHand(session, input.caseId, input),
  );
}

/** A refusal can include the current page, because another person may have changed it. */
export type PageAnswer = { ok: true; page: scans.PageState; lessons: lessons.Lesson[] } | { ok: false; error: string; page?: scans.PageState };

/** Runs one step on a scanned page and returns the page's new state, so the browser can continue with the next step. */
async function onPage(scan: unknown, step: (session: Session, scan: string) => Promise<Result>): Promise<PageAnswer> {
  const wanted = id.safeParse(scan);
  if (!wanted.success) return { ok: false, error: "Reload the page and try again." };
  const session = await getSession();
  const result = await step(session, wanted.data);
  // Return the page's values only to people who may open the page.
  if (!result.ok && !opensFiles(session.person.role)) return result;
  const page = (await scans.loadPages(session.db, session.workspaceId))[wanted.data];
  return result.ok ? { ok: true, page, lessons: await lessons.loadLessons(session.db, session.workspaceId) } : { ...result, page };
}

/** The second reader signs in with a short-lived token that Vercel adds to each request in this header. */
const outside = async () => ({ readers: readersFor((await headers()).get("x-vercel-oidc-token") ?? undefined), openedFrom: await visitorMark() });

const readId = z.uuid();

export const readWithFirstModel = async (scan: string): Promise<PageAnswer> => onPage(scan, async (session, page) => scans.readPage(session, page, await outside()));

export const askSecondReader = async (scan: string, read: string): Promise<PageAnswer> =>
  onPage(scan, async (session) => (readId.safeParse(read).success ? scans.readAgain(session, read, await outside()) : UNREADABLE));

const verdict = z.object({ readId, field: id, right: z.enum(["first", "second"]).optional(), written: short.optional() });

/**
 * Records a person's answer: one of the readers is right, the person typed the value, or the value isn't on the page.
 */
export async function confirmValue(form: { scan: string; readId: string; field: string; right?: "first" | "second"; written?: string }): Promise<PageAnswer> {
  return onPage(form?.scan, async (session) => {
    const said = verdict.safeParse(form);
    if (!said.success) return UNREADABLE;
    const { right, written } = said.data;
    return scans.sayWhatItSays(session, said.data.readId, said.data.field, right ? { right } : written !== undefined ? { written } : { absent: true });
  });
}

export const putInFile = async (scan: string, read: string, upTo: number): Promise<PageAnswer> =>
  onPage(scan, async (session, page) => (readId.safeParse(read).success && Number.isSafeInteger(upTo) ? finish(scans.fileThePage(session, page, read, upTo)) : UNREADABLE));

export type LessonAnswer = { ok: true; lessons: lessons.Lesson[] } | Refusal;

async function onLessons(work: (session: Session) => Promise<Result>): Promise<LessonAnswer> {
  const session = await getSession();
  const result = await work(session);
  return result.ok ? { ok: true, lessons: await lessons.loadLessons(session.db, session.workspaceId) } : result;
}

export const teach = async (read: string, field: string, note: string): Promise<LessonAnswer> => {
  const said = z.object({ read: readId, field: id, note: short }).safeParse({ read, field, note });
  return said.success ? onLessons((session) => lessons.teachAI(session, said.data.read, said.data.field, said.data.note)) : UNREADABLE;
};
export const approve = async (lesson: string): Promise<LessonAnswer> => (readId.safeParse(lesson).success ? onLessons((session) => lessons.approveNote(session, lesson)) : UNREADABLE);
export const stop = async (lesson: string): Promise<LessonAnswer> => (readId.safeParse(lesson).success ? onLessons((session) => lessons.stopNote(session, lesson)) : UNREADABLE);

export async function review(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, lineId: id, fingerprint: id },
    (session, input) => commands.reviewLine(session, input.caseId, input.lineId, input.fingerprint),
  );
}

export async function settle(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    {
      caseId: id,
      findingId: id,
      fingerprint: id,
      outcome: z.enum(["explained", "not_the_same_person", "same_person", "accepted_alternative", "for_committee"], { error: "Choose one." }),
      reason: text,
      identityCheck: text,
    },
    (session, input) => commands.settleFinding(session, input.caseId, input),
    "Choose how to resolve this.",
  );
}

export async function askApplicant(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, message: text });
  const lines = z.array(id).max(30).safeParse(form.getAll("line"));
  if (!input || !lines.success) return UNREADABLE;
  return finish(commands.askApplicant(await getSession(), input.caseId, lines.data, input.message));
}

export async function sendDocument(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, requirementId: id, target: short },
    (session, input) => commands.sendDocument(session, input.caseId, input.requirementId, input.target || null),
  );
}

const havePapersRead = async (session: Session, caseId: string) => papers.readPapers(session, caseId, { openedFrom: await visitorMark() });

/** Sends a document for a person who applied here. It counts as sent even if the AI doesn't respond. */
export async function sendPaper(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id, requirementId: id, target: short, copy: z.enum(["right", "wrong"]) });
  if (!input) return UNREADABLE;
  const session = await getSession();
  const sent = await papers.sendPaper(session, input.caseId, input.requirementId, input.target || null, input.copy);
  if (sent.ok) await havePapersRead(session, input.caseId);
  return finish(Promise.resolve(sent));
}

/** Sends every document that is still missing. */
export async function sendAllPapers(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { caseId: id });
  if (!input) return UNREADABLE;
  const session = await getSession();
  const sent = await papers.sendAll(session, input.caseId);
  if (sent.ok) await havePapersRead(session, input.caseId);
  return finish(Promise.resolve(sent));
}

export async function readPapers(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(form, { caseId: id }, (session, input) => havePapersRead(session, input.caseId));
}

/** Reads the form shared by the full review and applying again. */
function readSigned(form: FormData) {
  const input = read(form, { caseId: id, typedName: short, agreed: short, shown: short, password: typed.max(5000) });
  const answers = read(form, Object.fromEntries(BOXES.map((box) => [box, text])));
  return input && answers && { ...input, typed: answers as Record<string, string>, agreed: input.agreed === "yes" };
}

/** Opens a new file for a provider who was declined or has left the network, and continues as that provider. */
export async function applyAgain(_: FormState, form: FormData): Promise<FormState> {
  const input = readSigned(form);
  if (!input) return UNREADABLE;
  const session = await getSession();
  const signer = session.owned ? await again.confirmPassword(await getDesk(), input.password) : null;
  if (signer && !signer.ok) return signer;
  const result = await again.applyAgain(session, input.caseId, input, signer);
  if (!result.ok) return result;
  await tellClaims();
  deliverSoon();
  await rememberPerson(result.caseId);
  redirect(`/cases/${result.caseId}`);
}

/** Signs the full review of a provider who is in the network. */
export async function signReview(_: FormState, form: FormData): Promise<FormState> {
  const input = readSigned(form);
  if (!input) return UNREADABLE;
  const session = await getSession();
  const signer = session.owned ? await again.confirmPassword(await getDesk(), input.password) : null;
  if (signer && !signer.ok) return signer;
  return finish(reviews.signReview(session, input.caseId, input, signer));
}

export async function askColleague(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, lineId: id, to: id, question: text },
    (session, input) => commands.askColleague(session, input.caseId, input.lineId, input),
    "Choose who to ask.",
  );
}

export async function answerColleague(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, escalationId: id, answer: text },
    (session, input) => commands.answerColleague(session, input.caseId, input.escalationId, input.answer),
  );
}

export async function takeBackQuestion(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, escalationId: id },
    (session, input) => commands.takeBackQuestion(session, input.caseId, input.escalationId),
  );
}

export async function writeLetter(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, requirementId: id, target: short, letter: text },
    (session, input) => commands.writeLetter(session, input.caseId, input.requirementId, input.target || null, input.letter),
  );
}

const count = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(50)]);

export async function decide(_: FormState, form: FormData): Promise<FormState> {
  const shape = {
    caseId: id,
    fingerprint: id,
    declines: z.coerce.number().int().min(0).catch(0),
    outcome: z.enum(["approved", "declined"]),
    reason: text,
    grounds: z.union([z.literal("").transform(() => null), z.enum(["excluded", "license", "conduct", "standards", "unfinished", "board_certification_only"])]),
    reviewInMonths: count,
    votesFor: count,
    votesAgainst: count,
    noConflicts: short,
    fairnessReviewer: short,
  };
  return saveForm(
    form,
    shape,
    (session, { caseId, noConflicts, fairnessReviewer, ...rest }) =>
      commands.decide(session, caseId, { ...rest, noConflicts: noConflicts === "yes", fairnessReviewer: fairnessReviewer || null }),
    "Choose approve or decline, and check the numbers.",
  );
}

export async function confirmDecline(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, proposalId: id, reviewed: z.literal("yes") },
    (session, input) => declines.confirmDecline(session, input.caseId, input.proposalId),
    "Confirm that you reviewed this decline for discrimination.",
  );
}

export async function sendBackDecline(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, proposalId: id, reason: text },
    (session, input) => declines.sendBackDecline(session, input.caseId, input.proposalId, input.reason),
  );
}

export async function withdrawDecline(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { caseId: id, proposalId: id },
    (session, input) => declines.withdrawDecline(session, input.caseId, input.proposalId),
  );
}

/** The search results, or the reason the search was refused. */
export type FindState = Awaited<ReturnType<typeof invitations.find>> | null;

export async function findProvider(_: FindState, form: FormData): Promise<FindState> {
  const input = read(form, { last: short, first: short, city: short });
  if (!input) return UNREADABLE;
  return invitations.find(await getSession(), input);
}

/** The invitation link. It is returned only once, because the database keeps only its hash. */
export type LinkState = Refusal | { ok: true; name: string; from: string; link: string } | null;

async function linkFor(session: Session, work: Promise<invitations.Invited>): Promise<LinkState> {
  const made = await work;
  if (!made.ok) return made;
  refresh();
  return { ok: true, name: made.name, from: session.person.name, link: `${siteAddress}/invite#${made.code}` };
}

export async function inviteProvider(_: LinkState, form: FormData): Promise<LinkState> {
  const input = read(form, { npi: short });
  if (!input) return UNREADABLE;
  const session = await getSession();
  return linkFor(session, invitations.invite(session, input.npi || null));
}

export async function newLink(_: LinkState, form: FormData): Promise<LinkState> {
  const input = read(form, { invitation: id });
  if (!input) return UNREADABLE;
  const session = await getSession();
  return linkFor(session, invitations.renew(session, input.invitation));
}

/** Large enough for a list of 500 people. */
const list = typed.min(1).max(100_000);
const wholeList = z.enum(["yes", "no"]);

export async function compareList(_: rosters.Compared | null, form: FormData): Promise<rosters.Compared> {
  const input = read(form, { organizationId: id, text: list, whole: wholeList });
  if (!input) return { ok: false, problems: ["That list is empty or too long. It can have 500 people."] };
  return rosters.compareList(await getSession(), input.organizationId, input.text, input.whole === "yes");
}

export async function takeList(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { organizationId: id, text: list, whole: wholeList, mark: short, looked: short },
    (session, input) => rosters.updateRoster(session, input.organizationId, { ...input, whole: input.whole === "yes", looked: input.looked === "yes" }),
  );
}

export async function sendAgain(): Promise<FormState> {
  return finish(feed.sendAgain(await getSession()));
}

export async function correctClaims(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(form, { key: id }, (session, input) => feed.correctClaims(session, input.key));
}

export async function savePlace(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { placeId: id, street: short, zip: short, phone: short },
    (session, input) => feed.savePlace(session, input.placeId, input),
  );
}

export async function saveListing(_: FormState, form: FormData): Promise<FormState> {
  return saveForm(
    form,
    { providerId: id, accepting: short, languages: short, sex: short, lastName: short },
    (session, input) => feed.saveListing(session, input.providerId, input),
  );
}

export async function switchClaims(_: FormState, form: FormData): Promise<FormState> {
  const input = read(form, { on: wholeList });
  if (!input) return UNREADABLE;
  const result = await feed.switchClaims(await getSession(), input.on === "yes");
  // Don't use finish() here. It sends all changes that are due, which would leave nothing to try with "Send again".
  if (result.ok) refresh();
  return result;
}

export type RestrictedState = { result: Result; answer: SourceAnswer | null } | null;

export async function openRestricted(_: RestrictedState, form: FormData): Promise<RestrictedState> {
  const input = read(form, { caseId: id, lineId: id });
  if (!input) return { result: UNREADABLE, answer: null };
  return commands.openRestricted(await getSession(), input.caseId, input.lineId);
}

export async function runMonthly(): Promise<FormState> {
  return finish(commands.runMonthly(await getSession()));
}
