// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Image from "next/image";
import Link from "@/components/link";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type Ref } from "react";
import { askSecondReader, haveRead, putInFile, sayWhatPageSays, type PageAnswer } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { sameValue, type Box } from "@/domain/page";
import type { Step } from "@/extraction/readers";
import type { Lesson } from "@/server/lessons";
import type { Heard, PageState, ValueState } from "@/server/scans";
import { Lessons, Teach, type Run } from "./lessons";
import { ScanPicture, type Spot } from "./scan-picture";

export interface Sample {
  id: string;
  title: string;
  hard: string;
  width: number;
  height: number;
  /** How many values the readers are asked for. */
  asked: number;
  source: { who: string; link: string; rights: string } | null;
  /** What the page really says, by the name people know each value by. */
  truth: { field: string; label: string; value: string | null }[];
  /** The file this page can go into. */
  file: { name: string; link: string } | null;
}

interface Props {
  samples: Sample[];
  pages: Record<string, PageState>;
  lessons: Lesson[];
  /** Only a coordinator has pages read. */
  mayRead: boolean;
  coordinator: string;
  /** Who is looking, if they are a coordinator, and who else is one. */
  me: string | null;
  others: string[];
}

const DRAGGED = "text/x-page";
/** A person looks at this value first, because the state board finds a license by its number. */
const REVIEW_FIRST = "license_number";
const LOST = "That did not work. Check your connection, reload the page and try again.";

/** What it looks like the reader is doing. Shown only while it really is working. */
const WORK: Record<Step, string[]> = {
  first: ["Preparing the page", "Reading the small print", "Reading the handwriting", "Reading around marks on the page", "Matching each date to its label", "Copying the values"],
  second: ["Starting a second reading", "Reading the page separately", "Checking the unclear parts", "Reading the handwriting", "Copying the values"],
};

export function Scans({ samples, pages: before, lessons: known, mayRead, coordinator, me, others }: Props) {
  const [chosen, setChosen] = useState(samples[0].id);
  const [pages, setPages] = useState(before);
  const [lessons, setLessons] = useState(known);
  const [work, setWork] = useState<{ id: string; step: Step } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [looking, setLooking] = useState<string | null>(null);
  const bed = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  const sample = samples.find((s) => s.id === chosen)!;
  const busy = work?.id === chosen ? work.step : null;
  /** While a page is read again, what was known about it is out of sight. If that fails, it is still there. */
  const page = busy === "first" ? undefined : pages[chosen];
  const lies = Boolean(page || busy);
  const open = page?.values.filter((v) => v.standing !== "seen" && !v.person).length ?? 0;
  /** For someone who listens to the page. */
  const news = busy === "first" ? "The first AI is reading the page." : busy === "second" ? "A second AI is reading the remaining values." : !page ? "" : page.filed ? "This page is in the file." : open ? `${open} of ${page.values.length} values still need to be confirmed.` : "All values are confirmed.";

  const keep = (answer: PageAnswer): PageState | null => {
    const { page } = answer;
    if (page) setPages((all) => ({ ...all, [page.scan]: page }));
    if (!answer.ok) {
      setError(answer.error);
      return null;
    }
    setLessons(answer.lessons);
    return answer.page;
  };

  async function readBySecond(id: string, readId: string) {
    setWork({ id, step: "second" });
    keep(await askSecondReader(id, readId));
  }

  /** The first reader, and right after it the second one if anything is still open. */
  async function read(id: string) {
    if (work || !mayRead) return;
    setChosen(id);
    setError(null);
    setLooking(null);
    setWork({ id, step: "first" });
    // The button that was pressed goes away, so whoever uses the keyboard goes on from the heading.
    title.current?.focus({ preventScroll: true });
    bed.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    try {
      const first = keep(await haveRead(id));
      if (first?.next === "second") await readBySecond(id, first.readId);
    } catch {
      setError(LOST);
    } finally {
      setWork(null);
    }
  }

  /** Any other step. A lost connection is said out loud. */
  async function step(work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
    } catch {
      setError(LOST);
    } finally {
      setWork(null);
    }
  }

  const learn: Run = async (work) => {
    setError(null);
    try {
      const answer = await work();
      if (answer.ok) setLessons(answer.lessons);
      else setError(answer.error);
      return answer.ok;
    } catch {
      setError(LOST);
      return false;
    }
  };

  const hold = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes(DRAGGED)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  const drop = {
    onDragEnter: hold,
    onDragOver: hold,
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const id = event.dataTransfer.getData(DRAGGED);
      if (samples.some((s) => s.id === id)) void read(id);
    },
  };
  const drag = (id: string) => ({
    draggable: mayRead && !work,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(DRAGGED, id);
    },
  });

  const spots: Spot[] = page?.values.flatMap((v) => (v.place ? [{ field: v.field, box: v.place, look: v.person ? "person" : v.standing === "seen" ? "found" : "open", strong: looking === v.field } as const] : [])) ?? [];

  return (
    <>
      <fieldset disabled={Boolean(work)} className="mt-6 min-w-0">
        <legend className="font-bold">Choose a page</legend>
        <div className="mt-2 flex gap-3 overflow-x-auto pb-3">
          {samples.map((s) => (
            <label
              key={s.id}
              {...drag(s.id)}
              className={`sheet relative flex w-44 shrink-0 cursor-grab flex-col p-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen ${s.id === chosen ? "border-ink ring-1 ring-ink" : "hover:border-ink"}`}
            >
              <input
                type="radio"
                name="page"
                className="sr-only"
                checked={s.id === chosen}
                onChange={() => {
                  setChosen(s.id);
                  setError(null);
                  setLooking(null);
                }}
              />
              <span className="grid h-32 place-items-center overflow-hidden bg-ground">
                <Image src={`/scans/${s.id}-small.jpg`} alt="" width={s.width} height={s.height} unoptimized draggable={false} className="max-h-32 w-auto" />
              </span>
              <span className="mt-2 font-semibold leading-snug">{s.title}</span>
              <span className="text-sm text-soft">{s.hard}</span>
              {pages[s.id] && <span className="mt-auto pt-1 text-sm font-semibold text-pencil">{pages[s.id].filed ? "In the file" : "Read"}</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <div data-guide="reader" className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div
          ref={bed}
          {...(mayRead ? drop : {})}
          className={`scroll-mt-4 rounded-[3px] lg:sticky lg:top-4 lg:min-h-96 ${lies ? "" : "hidden lg:grid"} ${lies ? "" : `place-items-center border-2 border-dashed p-8 text-center ${over ? "border-pen bg-paper" : "border-[#8592a1]"}`}`}
        >
          {lies ? (
            <ScanPicture scan={sample} spots={busy === "first" ? [] : spots} reading={busy !== null} />
          ) : mayRead ? (
            <p className="pointer-events-none max-w-[32ch] text-lg">
              <strong className="block">{over ? "Release to read it" : "Drag a sample page here"}</strong>
              {!over && "Two AI models and a text recognition tool will read it."}
            </p>
          ) : (
            <p className="max-w-[32ch] text-soft">Only a coordinator can read pages. Switch to {coordinator} at the top of the page to try it.</p>
          )}
        </div>

        <section aria-labelledby="page-title" className="sheet p-5 sm:p-6">
          <h2 id="page-title" ref={title} tabIndex={-1} className="outline-none">
            {sample.title}
          </h2>
          <p role="status" className="sr-only">
            {news}
          </p>
          {lies ? (
            <Answers
              sample={sample}
              key={chosen}
              page={page}
              busy={busy}
              mayRead={mayRead && !work}
              point={setLooking}
              lessons={lessons.filter((l) => l.scan === chosen && !l.stoppedBy)}
              learn={learn}
              onRead={() => read(chosen)}
              onSecond={() => step(() => readBySecond(chosen, page!.readId))}
              onSay={(form) => step(async () => keep(await sayWhatPageSays({ scan: chosen, readId: page!.readId, ...form })))}
              onFile={() => step(async () => keep(await putInFile(chosen, page!.readId, page!.upTo)))}
            />
          ) : (
            <>
              <p className="mt-1 text-soft">{sample.hard}.</p>
              <Image {...drag(sample.id)} src={`/scans/${sample.id}.jpg`} alt={`The page: ${sample.title}`} width={sample.width} height={sample.height} unoptimized loading="eager" className={`mt-4 max-h-[30rem] w-auto border border-line ${mayRead ? "cursor-grab" : ""}`} />
              <Source of={sample} />
              {mayRead && (
                <button type="button" className="btn mt-4" disabled={Boolean(work)} onClick={() => read(sample.id)}>
                  Read this page
                </button>
              )}
            </>
          )}
          <p role="status" className="font-semibold text-flag [&:not(:empty)]:mt-4">
            {error}
          </p>
        </section>
      </div>
      <Lessons lessons={lessons} me={me} others={others} run={learn} />
    </>
  );
}

const Source = ({ of: { source } }: { of: Sample }) => (
  <p className="mt-3 text-sm text-soft">
    {source ? (
      <>
        {source.who.replace(/\.$/, "")}. {source.rights}.{" "}
        <a href={source.link} target="_blank" rel="noreferrer">
          View the source
        </a>
      </>
    ) : (
      "Created for this demo."
    )}
  </p>
);

type Say = { field: string; right?: Step; written?: string };

interface AnswersProps {
  sample: Sample;
  page: PageState | undefined;
  busy: Step | null;
  mayRead: boolean;
  point: (field: string | null) => void;
  /** The notes that were learned on this page and are not stopped. */
  lessons: Lesson[];
  learn: Run;
  onRead: () => void;
  onSecond: () => void;
  onSay: (form: Say) => Promise<void>;
  onFile: () => Promise<void>;
}

/** What each reader did, in the order it happened, and then every value with what is known about it. */
function Answers({ sample, page, busy, mayRead, point, lessons, learn, onRead, onSecond, onSay, onFile }: AnswersProps) {
  const [field, setField] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  /** Goes up whenever someone settles a value or picks one, and takes the keyboard to what comes next. */
  const [moved, setMoved] = useState(0);
  const next = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (moved) next.current?.focus();
  }, [moved]);
  const values = page?.values ?? [];
  const found = values.filter((v) => v.standing === "seen").length;
  const open = values.filter((v) => v.standing !== "seen" && !v.person);
  const asksPerson = Boolean(page?.second) && mayRead;
  const current = asksPerson && !page!.filed ? (open.find((v) => v.field === field) ?? open.find((v) => v.field === REVIEW_FIRST) ?? open[0] ?? null) : null;

  return (
    <>
      <ol className="mt-3 list-decimal space-y-2 pl-5 marker:font-bold marker:text-soft">
        <li>{busy === "first" ? <Working key="first" step="first" /> : page && <Told by={page.first} did={`looked for ${sample.asked} values`} />}</li>
        {page && (
          <li>
            A text recognition tool looked for those values next to their labels on the page. It found {found === values.length ? "all of them" : `${found} of ${values.length}`}.
          </li>
        )}
        {busy === "second" && (
          <li>
            <Working key="second" step="second" />
          </li>
        )}
        {page?.second && !busy && (
          <li>
            <Told by={page.second} did={`read the other ${values.length - found}. It was not told what the first AI answered, because that could influence its own answer`} />
          </li>
        )}
        {page?.second && !busy && (
          <li>{open.length === 0 ? "A person confirmed the rest." : <strong className="text-wait">{open.length === 1 ? "One value needs" : `${open.length} values need`} review by a person.</strong>}</li>
        )}
      </ol>

      {page?.next === "second" && !busy && mayRead && (
        <button type="button" className="btn mt-4" onClick={onSecond}>
          Read with a second AI
        </button>
      )}

      {page && (
        <ul className="mt-5 border-t border-line">
          {values.map((v) => (
            <li key={v.field} className="border-b border-line py-3" onMouseEnter={() => point(v.field)} onMouseLeave={() => point(null)} onFocus={() => point(v.field)} onBlur={() => point(null)}>
              <Value value={v} page={page} waits={busy === "second"} />
              {current?.field === v.field ? (
                <Decide
                  ref={next}
                  sample={sample}
                  value={v}
                  save={async (form) => {
                    await onSay(form);
                    setField(null);
                    setMoved((n) => n + 1);
                  }}
                />
              ) : (
                <div className="mt-1 flex flex-wrap gap-x-5">
                  {asksPerson && !page.filed && v.standing !== "seen" && (
                  <button type="button" className="text-pen underline underline-offset-[0.18em]" onClick={() => {
                      setField(v.field);
                      setMoved((n) => n + 1);
                    }}
                  >
                    {v.person ? "Review again" : "Review this value"}
                  </button>
                  )}
                  {asksPerson && wrongFirst(v) && !lessons.some((l) => l.field === v.field) && <Teach readId={page.readId} field={v.field} label={v.label} missed={!v.first} run={learn} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {page && !busy && (
        <div ref={current ? undefined : next} tabIndex={-1} className="outline-none">
          {page.filed ? (
            <p className="mt-4 font-semibold text-stamp">
              This page is in the file of {sample.file?.name}. {sample.file && <Link href={sample.file.link}>Open the item it belongs to</Link>}
            </p>
          ) : (
            page.next === "file" &&
            mayRead &&
            sample.file && (
              <button
                type="button"
                className="btn mt-4"
                disabled={filing}
                onClick={async () => {
                  setFiling(true);
                  await onFile();
                  setFiling(false);
                  setMoved((n) => n + 1);
                }}
              >
                {filing ? "Adding" : `Add it to the file of ${sample.file.name}`}
              </button>
            )
          )}
          <Truth sample={sample} values={values} two={page.second !== null} />
          <Source of={sample} />
          {mayRead && !page.filed && (
            <button type="button" className="btn btn-quiet mt-3" onClick={onRead}>
              Read it again
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Someone settled it, and the first AI had said something else or nothing. */
const wrongFirst = ({ first, person }: ValueState) => Boolean(person?.value && !(first && sameValue(first.value, person.value)));

const Told = ({ by, did }: { by: Heard; did: string }) => (
  <>
    <strong>{by.name}</strong>
    {by.from && ` from ${by.from}`} {did}.{" "}
    <span className="text-soft">
      {by.how === "live" ? "Live." : "The AI model is not available right now, so this is a recorded result."} It took {by.seconds.toFixed(1)} seconds and cost ${by.dollars.toFixed(4)}.
    </span>
    {by.notes.length > 0 && (
      <span className="mt-1 block text-pen">
        It had {by.notes.length === 1 ? "a note" : `${by.notes.length} notes`} from staff: {by.notes.map(({ id, note }) => <q key={id} className="mr-1">{note}</q>)}
      </span>
    )}
  </>
);

/** The seconds are real. The words are there to look at. */
function Working({ step }: { step: Step }) {
  const [tenths, setTenths] = useState(0);
  useEffect(() => {
    const clock = setInterval(() => setTenths((t) => t + 1), 100);
    return () => clearInterval(clock);
  }, []);
  const words = WORK[step];
  return (
    <>
      <span className="sr-only">{step === "first" ? "The first AI is reading the page." : "A second AI is reading the remaining values."}</span>
      <span aria-hidden className="flex items-baseline justify-between gap-4">
        <span>
          <strong key={Math.floor(tenths / 14)} className="scan-word">
            {words[Math.floor(tenths / 14) % words.length]}
          </strong>
        </span>
        <span className="tabular-nums text-soft">{(tenths / 10).toFixed(1)} s</span>
      </span>
    </>
  );
}

const pretty = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? longDate(value) : value);

function Value({ value: v, page, waits }: { value: ValueState; page: PageState; waits: boolean }) {
  const { first, second, person, standing } = v;
  const name = <span className="block text-soft first-letter:uppercase">{v.label}</span>;
  if (person)
    return (
      <>
        {name}
        <strong>{person.value === null ? "Not found" : pretty(person.value)}</strong>
        <span className="block text-pen">{person.value === null ? `${person.by} could not find or read this value.` : `${person.by} reviewed the page.`}</span>
      </>
    );
  if (standing === "seen")
    return (
      <>
        {name}
        <strong>{pretty(first!.value)}</strong>
        <span className="block text-sm text-soft">
          Text on the page <q className="quoted">{`${first!.label} ${first!.quote}`.trim()}</q>
        </span>
      </>
    );
  if (!page.second)
    return (
      <>
        {name}
        {first && <strong>{pretty(first.value)}</strong>}
        <span className="block text-sm text-wait">{waits ? "A second AI is reading it." : "The text recognition tool could not confirm this."}</span>
      </>
    );
  return (
    <>
      {name}
      {standing === "agree" ? (
        <>
          <strong>{pretty(first!.value)}</strong>
          <span className="block text-sm text-wait">Both AI models have the same value, but the text recognition tool could not confirm it, so a person needs to review it.</span>
        </>
      ) : standing === "none" ? (
        <span className="block text-wait">Neither AI model found this on the page.</span>
      ) : (
        <>
          {first && (
            <span className="block">
              <strong>{pretty(first.value)}</strong> according to {page.first.name}.
            </span>
          )}
          {second && (
            <span className="block">
              <strong>{pretty(second.value)}</strong> according to {page.second.name}.
            </span>
          )}
          <span className="block text-sm text-flag">{standing === "differ" ? "The two AI models have different values." : `${first ? page.second.name : page.first.name} did not find it.`}</span>
        </>
      )}
    </>
  );
}

/** One value for a person: the spot on the page, large, and the answers to choose from. */
function Decide({ ref, sample, value: v, save }: { ref: Ref<HTMLDivElement>; sample: Sample; value: ValueState; save: (form: Say) => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const say = async (answer: Omit<Say, "field">) => {
    setPending(true);
    await save({ field: v.field, ...answer });
    setPending(false);
  };
  const answers: [Step, string][] = [];
  if (v.first) answers.push(["first", v.first.value]);
  if (v.second && !(v.first && sameValue(v.first.value, v.second.value))) answers.push(["second", v.second.value]);
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label={`What is the ${v.label} on this page?`} className="mt-3 border-l-4 border-pen pl-4 outline-none">
      {v.place ? <CloseUp sample={sample} box={v.place} /> : <p className="text-soft">The location of this value is not known. Check the whole page.</p>}
      <p className="mt-3 font-semibold">What is the value on the page?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {answers.map(([right, said]) => (
          <button key={right} type="button" className="btn btn-quiet" disabled={pending} onClick={() => say({ right })}>
            {pretty(said)}
          </button>
        ))}
        <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => say({})}>
          I cannot find or read it
        </button>
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void say({ written: String(new FormData(event.currentTarget).get("written")) });
        }}
      >
        <label className="min-w-48 flex-1">
          <span className="block font-semibold">Or type the value</span>
          <span className="block text-sm text-soft">{v.ask}</span>
          <input name="written" className="field mt-1" required maxLength={200} autoComplete="off" />
        </label>
        <button className="btn" disabled={pending}>
          Save
        </button>
      </form>
    </div>
  );
}

/** The part of the page around a value, with some room to see what is next to it. */
function CloseUp({ sample: { id, title, width, height }, box: [left, top, right, bottom] }: { sample: Sample; box: Box }) {
  const room = Math.max(60, bottom - top);
  const [x, w] = [Math.max(0, left - 2 * room), Math.min(width, right + 2 * room)];
  const [y, h] = [Math.max(0, top - room), Math.min(height, bottom + room)];
  const [wide, tall] = [w - x, h - y];
  return (
    <div className="relative overflow-hidden border border-line bg-ground" style={{ aspectRatio: `${wide} / ${tall}` }}>
      <Image src={`/scans/${id}.jpg`} alt={`Close-up of ${title}`} width={width} height={height} unoptimized className="absolute max-w-none" style={{ width: `${(width / wide) * 100}%`, left: `${(-x / wide) * 100}%`, top: `${(-y / tall) * 100}%` }} />
    </div>
  );
}

/** These pages are samples, so the right answers are known. That is how the readers were scored. */
function Truth({ sample, values, two }: { sample: Sample; values: ValueState[]; two: boolean }) {
  return (
    <details className="mt-5">
      <summary className="text-pen">Show the correct values</summary>
      <dl className="mt-2">
        {sample.truth.map(({ field, label, value }) => {
          const v = values.find((one) => one.field === field);
          const right = [v?.first, v?.second].map((said) => (value === null ? !said : Boolean(said && sameValue(said.value, value))));
          const asked = two && v?.standing !== "seen";
          return (
            <div key={field} className="py-1">
              <dt className="mr-1 inline-block text-soft first-letter:uppercase">{label}:</dt>
              <dd className="inline">
                <strong>{value === null ? "not on the page" : pretty(value)}</strong>.{" "}
                <span className={right[0] && (!asked || right[1]) ? "text-soft" : "font-semibold text-flag"}>
                  {asked ? (right[0] && right[1] ? "Both AI models were correct." : !right[0] && !right[1] ? "Both AI models were wrong." : `Only the ${right[0] ? "first" : "second"} AI was correct.`) : right[0] ? "The AI was correct." : "The AI was wrong."}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}
