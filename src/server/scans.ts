// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { openRequest } from "@/domain/evaluate/requests";
import { asWritten, fits, label, valueIn } from "@/domain/fields";
import { findOnPage, standing, textOf, type Box, type Said, type Standing } from "@/domain/page";
import type { Reading } from "@/domain/types";
import { readerOf, readersFor, type Step } from "@/extraction/readers";
import { SCAN_PROMPT_VERSION, costOf, type Answer, type Note, type PageReader } from "@/extraction/scan";
import recorded from "@/extraction/scans.json";
import { pageText } from "@/extraction/page-text";
import { SCANS, documentId, scanOf, type Scan } from "@/seed/scans";
import type { Context, Result } from "./context";
import { COORDINATOR, must, noSsn, onDesk, onFile, openFile } from "./unit-of-work";
import { notesFor } from "./recall";

/**
 * A page on its way into a file. One AI reads it, and a text reader looks for each value on the page. What it cannot
 * find goes to a second AI, from another company, that is not told what the first one said. What is still open then
 * goes to a person. Only a page with nothing open can be put into a file.
 */

export const READ_LIMITS = {
  /** Pages read live, counted per call: one or two for each page. After that the recorded answers are shown. */
  perDesk: 60,
  perAddressADay: 150,
  fromEveryoneADay: 1200,
} as const;

interface Told extends Answer {
  reader: string;
  how: "live" | "recorded";
  /** What people had written down for it. */
  notes: Note[];
}

/** One AI's answer, for people to look at. */
export interface Heard {
  name: string;
  from: string;
  how: "live" | "recorded";
  seconds: number;
  dollars: number;
  notes: Note[];
}

export interface ValueState {
  field: string;
  label: string;
  standing: Standing;
  first: Said | null;
  second: Said | null;
  /** Where to look: where the text reader found it, or else where an AI says it is. */
  place: Box | null;
  /** For someone who types it. */
  ask: string;
  /** What a person said. A null value means that they could not find it or read it. */
  person: { value: string | null; written: string; id: string; by: string } | null;
}

export interface PageState {
  readId: string;
  scan: string;
  first: Heard;
  second: Heard | null;
  values: ValueState[];
  /** The number of the newest answer in it. Someone who files the page says up to which one they have seen. */
  upTo: number;
  /** What comes next. */
  next: "second" | "person" | "file" | "done";
  filed: boolean;
}

const heard = ({ reader, how, ms, tokensIn, tokensOut, notes }: Told): Heard => {
  const { name, from, price } = readerOf(reader);
  return { name, from, how, seconds: ms / 1000, dollars: costOf({ price }, { tokensIn, tokensOut }), notes };
};

interface Row {
  seq: number;
  readId: string;
  scan: string;
  step: Step | "person";
  reader: string;
  /** Their name, if it was a person. */
  person: string | null;
  how: "live" | "recorded" | "person";
  said: unknown;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  notes: Note[];
}

const load = (db: Db, ws: string, where: { read: string } | { newest: true }) =>
  db.query<Row>(
    `select seq::int as seq, read_id as "readId", scan, step, reader, how, said, ms, tokens_in as "tokensIn", tokens_out as "tokensOut",
            (select name from credentialing.person p where p.workspace_id = $1 and p.id = reader) as person,
            (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'field', l.field, 'note', l.note) order by l.id), '[]') from credentialing.lesson l where l.workspace_id = $1 and l.id = any(notes)) as notes
     from credentialing.page_answer where workspace_id = $1
       and ${"read" in where ? "read_id = $2::uuid" : `read_id in (select distinct on (scan) read_id from credentialing.page_answer where workspace_id = $1 and step = 'first' order by scan, seq desc)`} order by seq`,
    "read" in where ? [ws, where.read] : [ws],
  );

type PersonSaid = { field: string; value: string | null; written: string };

function stateOf(answers: Row[], filed: ReadonlySet<string>): PageState | null {
  const told = (step: Step) => (answers.find((a) => a.step === step) as Told | undefined) ?? null;
  const first = told("first");
  if (!first) return null;
  const second = told("second");
  const scan = scanOf(answers[0].scan);
  if (!scan) return null;
  const page = pageText(scan.id);
  const values = Object.keys(scan.fields).map((field): ValueState => {
    const [a, b] = [first, second].map((reader) => reader?.said.find((s) => s.field === field));
    const person = answers.filter((row) => row.step === "person" && (row.said as PersonSaid).field === field).at(-1);
    return {
      field,
      label: label(field),
      standing: standing(page, a, b),
      first: a ?? null,
      second: b ?? null,
      place: (a && findOnPage(page, a)) ?? a?.box ?? b?.box ?? null,
      ask: asWritten(field, [a, b].flatMap((said) => said?.label ?? [])),
      person: person ? { value: (person.said as PersonSaid).value, written: (person.said as PersonSaid).written, id: person.reader, by: person.person ?? person.reader } : null,
    };
  });
  const open = values.filter((v) => v.standing !== "seen" && !v.person);
  const isFiled = filed.has(documentId(scan.id));
  return {
    readId: answers[0].readId,
    scan: scan.id,
    first: heard(first),
    second: second && heard(second),
    values,
    upTo: answers.at(-1)!.seq,
    next: open.length === 0 ? (scan.belongs && !isFiled ? "file" : "done") : second ? "person" : "second",
    filed: isFiled,
  };
}

const filedOn = async (db: Db, ws: string) => new Set((await db.query<{ id: string }>("select id from credentialing.document where workspace_id = $1 and id like 'scan/%'", [ws])).map((d) => d.id));

/** The newest reading of each page on this desk. */
export async function loadPages(db: Db, ws: string): Promise<Record<string, PageState>> {
  const [answers, filed] = await Promise.all([load(db, ws, { newest: true }), filedOn(db, ws)]);
  const states = SCANS.map((scan) => stateOf(answers.filter((a) => a.scan === scan.id), filed)).filter((state) => state !== null);
  return Object.fromEntries(states.map((state) => [state.scan, state]));
}

const CHANGED = "This page has changed since you opened it. Please review it again.";

/** The newest reading of a page, if this is it. An older one cannot be worked on any more. */
export async function newest(db: Db, ws: string, readId: string): Promise<PageState> {
  const state = Object.values(await loadPages(db, ws)).find((page) => page.readId === readId);
  must(state, CHANGED);
  return state;
}

/** Counted under one lock before the call is made, so many at once cannot slip past the limit together. */
export async function mayCall(db: Db, ws: string, openedFrom: string | null, model: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(hashtext('credentialing.model_call'))");
    const [n] = await tx.query<{ desk: number; address: number; all: number }>(
      `select (select count(*)::int from credentialing.model_call where workspace_id = $1) as desk,
              (select count(*)::int from credentialing.model_call where opened_from = $2 and called_at > now() - interval '1 day') as address,
              (select count(*)::int from credentialing.model_call where called_at > now() - interval '1 day') as "all"`,
      [ws, openedFrom],
    );
    if (n.desk >= READ_LIMITS.perDesk || n.address >= READ_LIMITS.perAddressADay || n.all >= READ_LIMITS.fromEveryoneADay) return false;
    await tx.query("insert into credentialing.model_call (workspace_id, opened_from, model) values ($1, $2, $3)", [ws, openedFrom, model]);
    return true;
  });
}

/** Only the names of our own pages get here, so nobody can ask for another file. */
const picture = async (scan: Scan) => (await readFile(path.join(process.cwd(), "public", "scans", `${scan.id}.jpg`))).toString("base64");

export interface Outside {
  readers?: Record<Step, PageReader>;
  openedFrom?: string | null;
}

/** Live if it can be, and otherwise what the same model said when it was recorded. Either way it says which. */
async function askReader(ctx: Context, scan: Scan, step: Step, fields: string[], notes: Note[], { readers = readersFor(), openedFrom = null }: Outside): Promise<Told> {
  const reader = readers[step];
  const only = (answer: Pick<Answer, "said">) => answer.said.filter((s) => fields.includes(s.field));
  if (reader.ready() && (await mayCall(ctx.db, ctx.workspaceId, openedFrom, reader.model))) {
    try {
      const answer = await reader.read({
        jpeg: await picture(scan),
        width: scan.width,
        height: scan.height,
        fields: Object.fromEntries(fields.map((f) => [f, scan.fields[f]])),
        ...(notes.length > 0 && { notes }),
      });
      return { ...answer, said: only(answer), reader: reader.model, how: "live", notes };
    } catch (error) {
      console.error(`${reader.name} did not read the page.`, error instanceof Error ? error.message : error);
    }
  }
  const saved = (recorded as unknown as Record<string, Record<Step, (Answer & { model: string }) | undefined> | undefined>)[scan.id]?.[step];
  must(saved, "The AI did not respond. Try again in a minute.");
  return { said: only(saved), reader: saved.model, how: "recorded", ms: saved.ms, tokensIn: saved.tokensIn, tokensOut: saved.tokensOut, notes: [] };
}

const save = (tx: Db, ctx: Context, readId: string, scan: Scan, step: Step, told: Told) =>
  insert(tx, "page_answer", [
    {
      workspace_id: ctx.workspaceId,
      read_id: readId,
      scan: scan.id,
      step,
      reader: told.reader,
      how: told.how,
      said: told.said,
      ms: Math.round(told.ms),
      tokens_in: told.tokensIn,
      tokens_out: told.tokensOut,
      notes: told.notes.map((n) => n.id),
      at: ctx.now.toISOString(),
    },
  ]);

/** Whoever changes what is known about a page waits for whoever is filing it, and the other way around. */
const holdFile = (tx: Db, ws: string, scan: Scan) =>
  tx.query("select id from credentialing.credential_case where workspace_id = $1 and id = $2 for no key update", [ws, scan.belongs?.caseId ?? null]);

const IN_THE_FILE = "This page is already in the file.";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const readPage = (ctx: Context, scanId: string, outside: Outside = {}): Promise<Result> =>
  onDesk(ctx, "have a page read", COORDINATOR, async (change) => {
    const scan = scanOf(scanId);
    must(scan, "This page was not found.");
    must(!(await filedOn(ctx.db, ctx.workspaceId)).has(documentId(scan.id)), IN_THE_FILE);
    const fields = Object.keys(scan.fields);
    const told = await askReader(ctx, scan, "first", fields, await notesFor(ctx.db, ctx.workspaceId, scan.id, fields), outside);
    const seen = told.said.filter((s) => findOnPage(pageText(scan.id), s)).length;
    return change(async ({ tx, log }) => {
      await holdFile(tx, ctx.workspaceId, scan);
      must(!(await filedOn(tx, ctx.workspaceId)).has(documentId(scan.id)), IN_THE_FILE);
      await save(tx, ctx, randomUUID(), scan, "first", told);
      const recorded = told.how === "live" ? "" : " (a recorded result)";
      const helped = told.notes.length > 0 ? `, with ${count(told.notes.length, "note")} from staff` : "";
      const copied = `It copied ${count(told.said.length, "value")}. The text recognition tool found ${seen} of them on the page.`;
      await log("page_read", `Had the AI read the page "${scan.title}"${recorded}${helped}. ${copied}`, {
        model: told.reader,
        how: told.how,
        prompt: SCAN_PROMPT_VERSION,
        notes: told.notes.map((n) => n.id),
      });
      return "Read.";
    });
  });

/** What was asked of the first reader is asked again. That it is a second look, and what the first one said, is left out. */
export const readAgain = (ctx: Context, readId: string, outside: Outside = {}): Promise<Result> =>
  onDesk(ctx, "have a page read again", COORDINATOR, async (change) => {
    const state = await newest(ctx.db, ctx.workspaceId, readId);
    must(state.next === "second", "This page does not need a second AI model.");
    const scan = scanOf(state.scan)!;
    const open = state.values.filter((v) => v.standing !== "seen").map((v) => v.field);
    const told = await askReader(ctx, scan, "second", open, [], outside);
    return change(async ({ tx, log }) => {
      const again = await newest(tx, ctx.workspaceId, readId);
      must(again.next === "second", "Someone else already ran the second AI model.");
      await save(tx, ctx, readId, scan, "second", told);
      const agreed = open.filter((field) => standing([], state.values.find((v) => v.field === field)!.first ?? undefined, told.said.find((s) => s.field === field)) === "agree").length;
      await log("page_read", `Had a second AI read ${count(open.length, "value")} on "${scan.title}"${told.how === "live" ? "" : " (a recorded result)"}. The two agree on ${agreed}.`, { model: told.reader, how: told.how, prompt: SCAN_PROMPT_VERSION });
      return "Read again.";
    });
  });

/** Someone looks at the page. Either one of the readers is right, or they type what is written there, or it is not there at all. */
export type Verdict = { right: Step } | { written: string } | { absent: true };

/** What someone typed, with the words in front of it that a reader copied, and as it is. */
const linesOf = (v: ValueState, written: string) => [v.first?.label ?? "", v.second?.label ?? "", ""].map((before) => (written.startsWith(before) ? written : `${before} ${written}`));

/** The words for the file. */
const quoteFor = (v: ValueState, value: string, written: string) => linesOf(v, written).find((quote) => fits(v.field, { value, quote })) ?? null;

export const sayWhatItSays = (ctx: Context, readId: string, field: string, verdict: Verdict): Promise<Result> =>
  onDesk(ctx, "enter a value the AI could not confirm", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const scan = scanOf((await newest(tx, ctx.workspaceId, readId)).scan)!;
      await holdFile(tx, ctx.workspaceId, scan);
      const state = await newest(tx, ctx.workspaceId, readId);
      must(!state.filed, IN_THE_FILE);
      const value = state.values.find((v) => v.field === field);
      must(value, "That value is not needed for this page.");
      must(value.standing !== "seen", "The text recognition tool already found this one on the page.");
      must(state.second, "Run the second AI model first.");
      let answer: PersonSaid = { field, value: null, written: "" };
      if ("right" in verdict) {
        const reader = verdict.right === "first" ? value.first : value.second;
        must(reader, "That model did not find it.");
        answer = { field, value: reader.value, written: reader.quote };
      } else if ("written" in verdict) {
        const written = noSsn(verdict.written);
        const found = linesOf(value, written).map((line) => valueIn(field, line)).find((v) => v !== null);
        must(found, `That does not look like the ${label(field)}. ${value.ask}`);
        answer = { field, value: found, written };
      }
      must(!scan.belongs || answer.value === null || quoteFor(value, answer.value, answer.written), `This is not a valid value. ${value.ask}`);
      const { title } = scan;
      const said = answer.value;
      await insert(tx, "page_answer", [
        {
          workspace_id: ctx.workspaceId,
          read_id: readId,
          scan: state.scan,
          step: "person",
          reader: ctx.person.id,
          how: "person",
          said: answer,
          at: ctx.now.toISOString(),
        },
      ]);
      await log("page_answered", said === null ? `Reviewed "${title}" and could not find or read the ${label(field)}.` : `Reviewed "${title}": the ${label(field)} is ${said}.`, {
        first: value.first?.value ?? null,
        second: value.second?.value ?? null,
        person: said,
      });
      return "Saved.";
    }),
  );

/** Puts the page into the file it belongs to, with every value and who read it. `upTo` is the last answer they saw. */
export async function fileThePage(ctx: Context, scanId: string, readId: string, upTo: number): Promise<Result> {
  const scan = scanOf(scanId);
  const tried = "add a page to a file";
  if (!scan?.belongs)
    return onDesk(ctx, tried, COORDINATOR, async () => {
      must(false, "This page does not belong to a file.");
      return "";
    });
  const { caseId, requirementId, target } = scan.belongs;
  return onFile(ctx, tried, caseId, COORDINATOR, async ({ tx, ws, today, file, log }) => {
    openFile(file);
    const now = await newest(tx, ws, readId);
    must(now.scan === scan.id, CHANGED);
    must(!now.filed, IN_THE_FILE);
    must(now.upTo === upTo, CHANGED);
    must(now.next === "file", "Some values still need to be reviewed by a person.");
    const document = {
      id: documentId(scan.id),
      kind: scan.kind!,
      title: scan.title,
      target,
      body: textOf(pageText(scan.id)),
      receivedOn: today,
      requestId: openRequest(file, requirementId, target)?.id ?? null,
    };
    const reader = (await load(tx, ws, { read: readId })).find((row) => row.step === "first")!.reader;
    const readings = now.values.flatMap((v): Reading[] => {
      if (v.person?.value === null) return [];
      const base = { id: `${document.id}/${v.field}`, documentId: document.id, field: v.field, grounded: true };
      if (v.standing === "seen") return [{ ...base, value: v.first!.value, quote: `${v.first!.label} ${v.first!.quote}`.trim(), readBy: "ai", reader: `${reader} ${SCAN_PROMPT_VERSION}` }];
      return [{ ...base, value: v.person!.value!, quote: quoteFor(v, v.person!.value!, v.person!.written)!, readBy: "person", reader: v.person!.id }];
    });
    await insert(tx, "document", [rows.documentRow(ws, caseId, document)]);
    await insert(tx, "reading", readings.map((reading) => rows.readingRow(ws, caseId, reading)));
    const byHand = readings.filter((r) => r.readBy === "person").length;
    const left = now.values.length - readings.length;
    const whoRead = `The AI read ${count(readings.length - byHand, "value")}, and a person read ${byHand}.`;
    const summary = `Added the page "${scan.title}" to the file. ${whoRead}${left ? ` ${left === 1 ? "One value" : `${left} values`} could not be read.` : ""}`;
    await log("filed", summary, { document: document.id });
    return "Added to the file.";
  });
}
