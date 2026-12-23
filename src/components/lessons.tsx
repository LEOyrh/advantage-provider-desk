// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState, type FormEvent } from "react";
import { approve, stop, teach, type LessonAnswer } from "@/app/actions";
import type { Lesson } from "@/server/lessons";

export type Run = (work: () => Promise<LessonAnswer>) => Promise<boolean>;

/** For whoever just settled a value that the first AI got wrong. */
export function Teach({ readId, field, label, missed, run }: { readId: string; field: string; label: string; missed: boolean; run: Run }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  if (!open)
    return (
      <button type="button" className="text-pen underline underline-offset-[0.18em]" onClick={() => setOpen(true)}>
        Write a note for the AI
      </button>
    );
  return (
    <form
      className="mt-2 basis-full border-l-4 border-pen pl-4"
      onSubmit={async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const note = String(new FormData(event.currentTarget).get("note"));
        setPending(true);
        if (await run(() => teach(readId, field, note))) setOpen(false);
        setPending(false);
      }}
    >
      <label>
        <span className="block font-semibold">
          The first AI {missed ? "did not find" : "got"} the {label}
          {missed ? "" : " wrong"}. What should it know next time?
        </span>
        <span className="block text-sm text-soft">Write where to look or how to read it. Leave out what this page says.</span>
        <textarea name="note" className="field mt-1" rows={2} required minLength={10} maxLength={200} autoFocus />
      </label>
      <div className="mt-2 flex gap-2">
        <button className="btn" disabled={pending}>
          Save the note
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Every note, who stands behind it, and whether the AI gets it. */
export function Lessons({ lessons, me, others, run }: { lessons: Lesson[]; me: string | null; others: string[]; run: Run }) {
  const [pending, setPending] = useState<string | null>(null);
  const act = async (id: string, work: () => Promise<LessonAnswer>) => {
    setPending(id);
    await run(work);
    setPending(null);
  };
  return (
    <section aria-labelledby="taught" className="mt-10 max-w-[80ch]">
      <h2 id="taught">What people taught the AI</h2>
      <p className="mt-1 text-soft">
        Whoever settles a value the first AI got wrong can leave it a note. Once a second person approves the note, the AI gets it with every page that looks like the one it was written for. The
        second AI never gets notes, and every check stays the same.
      </p>
      {lessons.length === 0 ? (
        <p className="mt-3">No notes yet. On the medical license from 1945, the first AI usually misses the state.</p>
      ) : (
        <ul className="mt-3 border-t border-line">
          {lessons.map(({ id, title, label, note, by, approvedBy, stoppedBy, given }) => (
            <li key={id} className="border-b border-line py-4">
              <p className={`text-lg ${stoppedBy ? "text-soft line-through decoration-1" : ""}`}>{note}</p>
              <p className="mt-1 text-sm text-soft">
                About the {label}. {by.name} wrote it after checking <q>{title}</q>.
              </p>
              <p className={`mt-1 font-semibold ${stoppedBy ? "text-soft" : approvedBy ? "text-pen" : "text-wait"}`}>
                {stoppedBy
                  ? `Not used any more. ${stoppedBy} ${approvedBy ? "stopped" : "turned down"} it.`
                  : approvedBy
                    ? `In use. ${approvedBy} approved it. The AI got it ${given === 0 ? "with no page so far" : given === 1 ? "with 1 page" : `with ${given} pages`}.`
                    : by.id === me
                      ? `Waits for a second person. ${others.length > 0 ? `Switch to ${others[0]} in the bar on top to approve it.` : ""}`
                      : "Waits for a second person."}
              </p>
              {me && !stoppedBy && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {!approvedBy && by.id !== me && (
                    <button type="button" className="btn" disabled={pending === id} onClick={() => act(id, () => approve(id))}>
                      Approve this note
                    </button>
                  )}
                  <button type="button" className="btn btn-quiet" disabled={pending === id} onClick={() => act(id, () => stop(id))}>
                    {approvedBy ? "Stop using it" : "Turn it down"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
