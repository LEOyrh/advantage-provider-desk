// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Image from "next/image";
import { useState, type FormEvent, type Ref } from "react";
import { longDate } from "@/domain/dates";
import { sameValue, type Box } from "@/domain/page";
import type { Step } from "@/extraction/readers";
import type { PageState, ValueState } from "@/server/scans";
import type { Sample } from "./sample";
import type { Say } from "./use-scan-reading";

/** One value on a page, and what is known about it. `waits` says that the second reader is working on it. */
export function Value({ value: v, page, waits }: { value: ValueState; page: PageState; waits: boolean }) {
  const { first, second, person, standing } = v;
  const name = <span className="block text-soft first-letter:uppercase">{v.label}</span>;
  if (person)
    return (
      <>
        {name}
        <strong>{person.value === null ? "Not found" : longDate(person.value)}</strong>
        <span className="block text-pen">
          {person.value === null ? `${person.by} could not find or read this value.` : `${person.by} reviewed the page.`}
        </span>
      </>
    );
  if (standing === "seen")
    return (
      <>
        {name}
        <strong>{longDate(first!.value)}</strong>
        <span className="block text-sm text-soft">
          Text on the page <q className="quoted">{`${first!.label} ${first!.quote}`.trim()}</q>
        </span>
      </>
    );
  if (!page.second)
    return (
      <>
        {name}
        {first && <strong>{longDate(first.value)}</strong>}
        <span className="block text-sm text-wait">
          {waits ? "A second AI is reading it." : "The text recognition tool could not confirm this."}
        </span>
      </>
    );
  return (
    <>
      {name}
      {standing === "agree" ? (
        <>
          <strong>{longDate(first!.value)}</strong>
          <span className="block text-sm text-wait">
            Both AI models have the same value, but the text recognition tool could not confirm it, so a person needs to review it.
          </span>
        </>
      ) : standing === "none" ? (
        <span className="block text-wait">Neither AI model found this on the page.</span>
      ) : (
        <>
          {first && (
            <span className="block">
              <strong>{longDate(first.value)}</strong> according to {page.first.name}.
            </span>
          )}
          {second && (
            <span className="block">
              <strong>{longDate(second.value)}</strong> according to {page.second.name}.
            </span>
          )}
          <span className="block text-sm text-flag">
            {standing === "differ"
              ? "The two AI models have different values."
              : `${first ? page.second.name : page.first.name} did not find it.`}
          </span>
        </>
      )}
    </>
  );
}

interface DecideProps {
  ref: Ref<HTMLDivElement>;
  sample: Sample;
  value: ValueState;
  save: (form: Say) => Promise<void>;
}

/** One value for a person: the spot on the page, large, and the answers to choose from. */
export function Decide({ ref, sample, value: v, save }: DecideProps) {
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
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={`What is the ${v.label} on this page?`}
      className="mt-3 border-l-4 border-pen pl-4 outline-none"
    >
      {v.place
        ? <CloseUp sample={sample} box={v.place} />
        : <p className="text-soft">The location of this value is not known. Check the whole page.</p>}
      <p className="mt-3 font-semibold">What is the value on the page?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {answers.map(([right, said]) => (
          <button key={right} type="button" className="btn btn-quiet" disabled={pending} onClick={() => say({ right })}>
            {longDate(said)}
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
      <Image
        src={`/scans/${id}.jpg`}
        alt={`Close-up of ${title}`}
        width={width}
        height={height}
        unoptimized
        className="absolute max-w-none"
        style={{ width: `${(width / wide) * 100}%`, left: `${(-x / wide) * 100}%`, top: `${(-y / tall) * 100}%` }}
      />
    </div>
  );
}
