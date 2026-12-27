// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "@/components/link";
import { useActionState, useId, useState } from "react";
import { compareList, takeList } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { WORKS_AS, needsOwnReview } from "@/domain/roster";
import type { Comparison, Row } from "@/domain/roster-list";

interface Props {
  organizationId: string;
  name: string;
  places: { id: string; name: string }[];
  /** A sample list to try, if the demo has one for this organization. */
  sample: string | null;
}

/** Compares a pasted staff list with the current roster and shows the changes before saving them. */
export function RosterForm({ organizationId, name, places, sample }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [whole, setWhole] = useState("");
  const [asked, setAsked] = useState("");
  const [compared, compare, comparing] = useActionState(compareList, null);
  const [taken, take, taking] = useActionState(takeList, null);
  const now = `${whole} ${text}`;
  // Hide the comparison once the list in the field has changed, because it no longer applies.
  const answer = !comparing && asked === now ? compared : null;

  if (taken?.ok) {
    return (
      <div className="sheet max-w-3xl p-6" role="status">
        <p className="text-lg font-semibold text-stamp">Done.</p>
        <p className="mt-2">{taken.message}</p>
        <p className="mt-4">
          <Link href={`/network/${organizationId}`} className="btn">
            See everyone at {name}
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <form action={compare} onSubmit={() => setAsked(now)} onReset={(event) => event.preventDefault()} className="sheet max-w-4xl space-y-5 p-6">
        <input type="hidden" name="organizationId" value={organizationId} />
        <div>
          <label className="label" htmlFor={`${id}text`}>
            Their list
          </label>
          <p id={`${id}help`} className="mb-2 max-w-[70ch] text-soft">
            Paste the list from the spreadsheet including its first row, or choose a CSV file. It needs a column for the NPI and one for the name. Include location, role, title, directory and start date if you have them.
          </p>
          <textarea id={`${id}text`} name="text" required rows={9} spellCheck={false} aria-describedby={`${id}help`} value={text} onChange={(event) => setText(event.target.value)} className="field overflow-x-auto whitespace-pre [tab-size:28]" />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="btn btn-quiet cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2">
              Choose a CSV file
              <input type="file" className="sr-only" accept=".csv,.tsv,.txt,text/csv" onChange={async (event) => setText((await event.target.files?.[0]?.text()) ?? text)} />
            </label>
            {sample && (
              <button type="button" className="btn btn-quiet" onClick={() => setText(sample)}>
                Use the sample list
              </button>
            )}
          </div>
        </div>
        <fieldset>
          <legend className="label">Is this a complete list of everyone who works there?</legend>
          {(
            [
              ["yes", "Yes. Anyone who is not on the list has left."],
              ["no", "No, it only has new people and changes. No one has left."],
            ] as const
          ).map(([value, says]) => (
            <label key={value} className="mt-1 flex items-baseline gap-2">
              <input type="radio" name="whole" value={value} required checked={whole === value} onChange={() => setWhole(value)} />
              {says}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="submit" disabled={comparing} className="btn">
            {comparing ? "Comparing" : "Compare with the roster"}
          </button>
          <span className="text-soft">Nothing is saved yet.</span>
        </div>
      </form>

      <div aria-live="polite">
        {answer && !answer.ok && (
          <section className="max-w-4xl border-l-4 border-flag pl-4">
            <h2>{answer.problems.length === 1 ? "One error needs to be corrected first" : `${answer.problems.length} errors need to be corrected first`}</h2>
            <p className="text-soft">The list cannot be saved until every row is valid, because a mistyped number could remove the wrong person from the roster.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {answer.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </section>
        )}
        {answer?.ok && <Changes comparison={answer.comparison} places={places} />}
        {answer?.ok && answer.comparison.added.length + answer.comparison.left.length + answer.comparison.changed.length > 0 && (
          <form action={take} onReset={(event) => event.preventDefault()} className="mt-6 space-y-4">
            {Object.entries({ organizationId, text, whole, mark: answer.mark }).map(([field, value]) => (
              <input key={field} type="hidden" name={field} value={value} />
            ))}
            {answer.comparison.look.length > 0 && (
              <div className="max-w-4xl bg-marker p-4">
                <h3>Please review this first</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {answer.comparison.look.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
                <label className="mt-3 flex items-baseline gap-2 font-semibold">
                  <input type="checkbox" name="looked" value="yes" required />I confirmed with the organization that the list is correct.
                </label>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="submit" disabled={taking} className="btn">
                {taking ? "Updating" : "Update the roster"}
              </button>
              <p role="status" className="font-semibold text-flag">
                {!taking && taken && !taken.ok ? taken.error : ""}
              </p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Changes({ comparison: { added, left, changed, same }, places }: { comparison: Comparison; places: Props["places"] }) {
  const place = (id: string) => places.find((p) => p.id === id)?.name ?? id;
  const letters = ({ name, profession }: { name: string; profession: string }) => (profession ? `${name}, ${profession}` : name);
  const needs = (row: Row) => (needsOwnReview(row) ? "Needs a separate review." : `${WORKS_AS[row.worksAs]}. Checked against the exclusion list immediately.`);
  return (
    <section className="max-w-5xl">
      <h2>Changes in this list</h2>
      {added.length + left.length + changed.length === 0 && <p className="mt-2">There are no changes. The list matches the roster.</p>}
      <div className="mt-3 grid gap-x-8 gap-y-6 md:grid-cols-3">
        {added.length > 0 && (
          <Group title="New" count={added.length}>
            {added.map((row) => (
              <li key={`${row.npi} ${row.locationId}`}>
                <strong>{letters(row)}</strong>
                <span className="block">{place(row.locationId)}</span>
                <span className="block text-soft">{needs(row)}</span>
              </li>
            ))}
          </Group>
        )}
        {left.length > 0 && (
          <Group title="Left" count={left.length}>
            {left.map((line) => (
              <li key={line.id}>
                <strong>{letters(line)}</strong>
                <span className="block">{place(line.locationId)}</span>
                <span className="block text-soft">
                  There since {longDate(line.startedOn)}.{line.stillAt.length > 0 && ` Still at ${line.stillAt.map(place).join(" and ")}.`}
                </span>
              </li>
            ))}
          </Group>
        )}
        {changed.length > 0 && (
          <Group title="Changed" count={changed.length}>
            {changed.map(({ was, now, what }) => (
              <li key={was.id}>
                <strong>{letters(now)}</strong>
                <span className="block">{place(now.locationId)}</span>
                <span className="block text-soft">{what.join(". ")}</span>
              </li>
            ))}
          </Group>
        )}
      </div>
      {same > 0 && <p className="mt-4 text-soft">{same === 1 ? "One entry stays" : `${same} entries stay`} the same.</p>}
    </section>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="border-t-2 border-ink pt-2">
      <h3>
        {title} ({count})
      </h3>
      <ul className="mt-2 space-y-3">{children}</ul>
    </div>
  );
}
