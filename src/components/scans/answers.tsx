// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { sameValue } from "@/domain/page";
import type { Step } from "@/extraction/readers";
import type { Lesson } from "@/server/lessons";
import type { PageState, ValueState } from "@/server/scans";
import { Teach, type Run } from "../lessons";
import { Source, Truth } from "./about-sample";
import { ReaderSteps } from "./reader-steps";
import type { Sample } from "./sample";
import type { Say } from "./use-scan-reading";
import { Decide, Value } from "./value";

/** A person looks at this value first, because the state board finds a license by its number. */
const REVIEW_FIRST = "license_number";

interface Props {
  sample: Sample;
  page: PageState | undefined;
  /** The values that still need a person, or the second reader. */
  open: ValueState[];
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
export function Answers({ sample, page, open, busy, mayRead, point, lessons, learn, onRead, onSecond, onSay, onFile }: Props) {
  const [field, setField] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  /** Goes up whenever someone settles a value or picks one, and takes the keyboard to what comes next. */
  const [moved, setMoved] = useState(0);
  const next = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (moved) next.current?.focus();
  }, [moved]);
  const values = page?.values ?? [];
  const asksPerson = Boolean(page?.second) && mayRead;
  const current = asksPerson && !page!.filed ? (open.find((v) => v.field === field) ?? open.find((v) => v.field === REVIEW_FIRST) ?? open[0] ?? null) : null;

  return (
    <>
      <ReaderSteps page={page} busy={busy} asked={sample.asked} open={open.length} />

      {page?.next === "second" && !busy && mayRead && (
        <button type="button" className="btn mt-4" onClick={onSecond}>
          Read with a second AI
        </button>
      )}

      {page && (
        <ul className="mt-5 border-t border-line">
          {values.map((v) => (
            <li
              key={v.field}
              className="border-b border-line py-3"
              onMouseEnter={() => point(v.field)}
              onMouseLeave={() => point(null)}
              onFocus={() => point(v.field)}
              onBlur={() => point(null)}
            >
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
                    <button
                      type="button"
                      className="text-pen underline underline-offset-[0.18em]"
                      onClick={() => {
                        setField(v.field);
                        setMoved((n) => n + 1);
                      }}
                    >
                      {v.person ? "Review again" : "Review this value"}
                    </button>
                  )}
                  {asksPerson && wrongFirst(v) && !lessons.some((l) => l.field === v.field) && (
                    <Teach readId={page.readId} field={v.field} label={v.label} missed={!v.first} run={learn} />
                  )}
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
              This page is in the file
              of {sample.file?.name}. {sample.file && <Link href={sample.file.link}>Open the item it belongs to</Link>}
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
