// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "@/db/client";
import * as rows from "@/db/rows";
import { insert } from "@/db/rows";
import { openRequest } from "@/domain/evaluate";
import { fits, hint, label, valueIn } from "@/domain/fields";
import { findOnPage, standing, textOf, type Box, type Said, type Standing } from "@/domain/page";
import type { Reading } from "@/domain/types";
import { readerOf, readersFor, type Step } from "@/extraction/readers";
import { SCAN_PROMPT_VERSION, costOf, type Answer, type PageReader } from "@/extraction/scan";
import recorded from "@/extraction/scans.json";
import { pageText } from "@/extraction/page-text";
import { SCANS, documentId, scanOf, type Scan } from "@/seed/scans";
import { COORDINATOR, must, noSsn, onDesk, onFile, openFile, type Context, type Result } from "./commands";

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
}

/** One AI's answer, for people to look at. */
export interface Heard {
  name: string;
  from: string;
  how: "live" | "recorded";
  seconds: number;
  dollars: number;
}

export interface ValueState {
  field: string;
  label: string;
  hint: string;
  standing: Standing;
  first: Said | null;
  second: Said | null;
  /** Where to look: where the text reader found it, or else where an AI says it is. */
  place: Box | null;
  /** What a person said. A null value means the page does not say it. */
  person: { value: string | null; written: string; id: string; by: string } | null;
}

export interface PageState {
  readId: string;
  scan: string;
  first: Heard;
  second: Heard | null;
  values: ValueState[];
  /** What comes next. */
  next: "second" | "person" | "file" | "done";
  filed: boolean;
}

const heard = ({ reader, how, ms, tokensIn, tokensOut }: Told): Heard => {
  const { name, from, price } = readerOf(reader);
  return { name, from, how, seconds: ms / 1000, dollars: costOf({ price }, { tokensIn, tokensOut }) };
};

interface Row {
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
}

const load = (db: Db, ws: string, where: { read: string } | { newest: true }) =>
  db.query<Row>(
    `select read_id as "readId", scan, step, reader, how, said, ms, tokens_in as "tokensIn", tokens_out as "tokensOut",
            (select name from credentialing.person p where p.workspace_id = $1 and p.id = reader) as person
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
      hint: hint(field),
      standing: standing(page, a, b),
      first: a ?? null,
      second: b ?? null,
      place: (a && findOnPage(page, a)) ?? a?.box ?? b?.box ?? null,
      person: person ? { value: (person.said as PersonSaid).value, written: (person.said as PersonSaid).written, id: person.reader, by: person.person ?? person.reader } : null,
    };
  });
  const open = values.filter((v) => v.standing !== "seen" && !v.person);
  const isFiled = filed.has(documentId(scan.id));
  return { readId: answers[0].readId, scan: scan.id, first: heard(first), second: second && heard(second), values, next: open.length === 0 ? (scan.belongs && !isFiled ? "file" : "done") : second ? "person" : "second", filed: isFiled };
}

const filedOn = async (db: Db, ws: string) => new Set((await db.query<{ id: string }>("select id from credentialing.document where workspace_id = $1 and id like 'scan/%'", [ws])).map((d) => d.id));

/** The newest reading of each page on this desk. */
export async function loadPages(db: Db, ws: string): Promise<Record<string, PageState>> {
  const [answers, filed] = await Promise.all([load(db, ws, { newest: true }), filedOn(db, ws)]);
  const states = SCANS.map((scan) => stateOf(answers.filter((a) => a.scan === scan.id), filed)).filter((state) => state !== null);
  return Object.fromEntries(states.map((state) => [state.scan, state]));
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
async function askReader(ctx: Context, scan: Scan, step: Step, fields: string[], { readers = readersFor(), openedFrom = null }: Outside): Promise<Told> {
  const reader = readers[step];
  const only = (answer: Pick<Answer, "said">) => answer.said.filter((s) => fields.includes(s.field));
  if (reader.ready() && (await mayCall(ctx.db, ctx.workspaceId, openedFrom, reader.model))) {
    try {
      const answer = await reader.read({ jpeg: await picture(scan), width: scan.width, height: scan.height, fields: Object.fromEntries(fields.map((f) => [f, scan.fields[f]])) });
      return { ...answer, said: only(answer), reader: reader.model, how: "live" };
    } catch (error) {
      console.error(`${reader.name} did not read the page.`, error instanceof Error ? error.message : error);
    }
  }
  const saved = (recorded as unknown as Record<string, Record<Step, (Answer & { model: string }) | undefined> | undefined>)[scan.id]?.[step];
  must(saved, "The AI did not answer. Try again in a minute.");
  return { said: only(saved), reader: saved.model, how: "recorded", ms: saved.ms, tokensIn: saved.tokensIn, tokensOut: saved.tokensOut };
}

const save = (tx: Db, ctx: Context, readId: string, scan: Scan, step: Step, told: Told) =>
  insert(tx, "page_answer", [
    { workspace_id: ctx.workspaceId, read_id: readId, scan: scan.id, step, reader: told.reader, how: told.how, said: told.said, ms: Math.round(told.ms), tokens_in: told.tokensIn, tokens_out: told.tokensOut, at: ctx.now.toISOString() },
  ]);

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const readPage = (ctx: Context, scanId: string, outside: Outside = {}): Promise<Result> =>
  onDesk(ctx, "have a page read", COORDINATOR, async (change) => {
    const scan = scanOf(scanId);
    must(scan, "There is no such page.");
    const told = await askReader(ctx, scan, "first", Object.keys(scan.fields), outside);
    const seen = told.said.filter((s) => findOnPage(pageText(scan.id), s)).length;
    return change(async ({ tx, log }) => {
      await save(tx, ctx, randomUUID(), scan, "first", told);
      await log("page_read", `Had the AI read the page "${scan.title}"${told.how === "live" ? "" : " (a recorded answer)"}. It copied ${count(told.said.length, "value")}. The text reader found ${seen} of them on the page.`, { model: told.reader, how: told.how, prompt: SCAN_PROMPT_VERSION });
      return "Read.";
    });
  });

/** What was asked of the first reader is asked again. That it is a second look, and what the first one said, is left out. */
export const readAgain = (ctx: Context, readId: string, outside: Outside = {}): Promise<Result> =>
  onDesk(ctx, "have a page read again", COORDINATOR, async (change) => {
    const state = stateOf(await load(ctx.db, ctx.workspaceId, { read: readId }), new Set());
    must(state, "That page has not been read yet.");
    must(state.next === "second", "This page needs no second reader.");
    const scan = scanOf(state.scan)!;
    const open = state.values.filter((v) => v.standing !== "seen").map((v) => v.field);
    const told = await askReader(ctx, scan, "second", open, outside);
    return change(async ({ tx, log }) => {
      const again = stateOf(await load(tx, ctx.workspaceId, { read: readId }), new Set());
      must(again?.next === "second", "Someone else already asked the second reader.");
      await save(tx, ctx, readId, scan, "second", told);
      const agreed = open.filter((field) => standing([], state.values.find((v) => v.field === field)!.first ?? undefined, told.said.find((s) => s.field === field)) === "agree").length;
      await log("page_read", `Had a second AI read ${count(open.length, "value")} on "${scan.title}"${told.how === "live" ? "" : " (a recorded answer)"}. The two agree on ${agreed}.`, { model: told.reader, how: told.how, prompt: SCAN_PROMPT_VERSION });
      return "Read again.";
    });
  });

/** Someone looks at the page. Either one of the readers is right, or they type what is written there, or it is not there at all. */
export type Verdict = { right: Step } | { written: string } | { absent: true };

/** The words for the file: what stands in front of the value, as a reader copied it, and the value as it is written. */
const quoteFor = (v: ValueState, value: string, written: string) =>
  [v.first?.label, v.second?.label, ""].map((before) => `${before ?? ""} ${written}`.trim()).find((quote) => fits(v.field, { value, quote })) ?? null;

export const sayWhatItSays = (ctx: Context, readId: string, field: string, verdict: Verdict): Promise<Result> =>
  onDesk(ctx, "answer for the AI", COORDINATOR, (change) =>
    change(async ({ tx, log }) => {
      const state = stateOf(await load(tx, ctx.workspaceId, { read: readId }), await filedOn(tx, ctx.workspaceId));
      must(state, "That page has not been read yet.");
      must(!state.filed, "This page is already in the file.");
      const value = state.values.find((v) => v.field === field);
      must(value, "Nobody asked for that value.");
      must(value.standing !== "seen", "The text reader already found this one on the page.");
      must(state.second, "Ask the second reader first.");
      const scan = scanOf(state.scan)!;
      let answer: PersonSaid = { field, value: null, written: "" };
      if ("right" in verdict) {
        const reader = verdict.right === "first" ? value.first : value.second;
        must(reader, "That reader did not find it.");
        answer = { field, value: reader.value, written: reader.quote };
      } else if ("written" in verdict) {
        const written = noSsn(verdict.written);
        const found = valueIn(field, written);
        must(found, `That does not look like the ${label(field)}. ${hint(field)}`);
        answer = { field, value: found, written };
      }
      must(!scan.belongs || answer.value === null || quoteFor(value, answer.value, answer.written), `The rules cannot use it like this. ${hint(field)}`);
      const { title } = scan;
      const said = answer.value;
      await insert(tx, "page_answer", [{ workspace_id: ctx.workspaceId, read_id: readId, scan: state.scan, step: "person", reader: ctx.person.id, how: "person", said: answer, at: ctx.now.toISOString() }]);
      await log("page_answered", said === null ? `Looked at "${title}": it does not say the ${label(field)}.` : `Looked at "${title}": the ${label(field)} is ${said}.`, {
        first: value.first?.value ?? null,
        second: value.second?.value ?? null,
        person: said,
      });
      return "Saved.";
    }),
  );

/** Puts the page into the file it belongs to, with every value and who read it. */
export async function fileThePage(ctx: Context, readId: string): Promise<Result> {
  const state = stateOf(await load(ctx.db, ctx.workspaceId, { read: readId }), new Set());
  const scan = state && scanOf(state.scan);
  if (!scan?.belongs) return { ok: false, error: "This page does not belong to a file." };
  const { caseId, requirementId, target } = scan.belongs;
  return onFile(ctx, "put a page into a file", caseId, COORDINATOR, async ({ tx, ws, today, file, log }) => {
    openFile(file);
    const now = stateOf(await load(tx, ws, { read: readId }), new Set(file.documents.map((d) => d.id)));
    must(now, "That page has not been read yet.");
    must(!now.filed, "This page is already in the file.");
    must(now.next === "file", "Some values still need a person to look at them.");
    const document = { id: documentId(scan.id), kind: scan.kind!, title: scan.title, target, body: textOf(pageText(scan.id)), receivedOn: today, requestId: openRequest(file, requirementId, target)?.id ?? null };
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
    await log("filed", `Put the page "${scan.title}" into the file. The AI read ${count(readings.length - byHand, "value")}, and a person read ${byHand}.`, { document: document.id });
    return "In the file.";
  });
}
