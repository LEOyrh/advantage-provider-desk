// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useState } from "react";
import type { Step } from "@/extraction/readers";
import type { Heard, PageState } from "@/server/scans";

/** Progress messages shown while an AI is reading. They are illustrative and don't report the actual step. */
const WORK: Record<Step, string[]> = {
  first: [
    "Preparing the page",
    "Reading the small print",
    "Reading the handwriting",
    "Reading around marks on the page",
    "Matching each date to its label",
    "Copying the values",
  ],
  second: ["Starting a second reading", "Reading the page separately", "Checking the unclear parts", "Reading the handwriting", "Copying the values"],
};

/**
 * What each reader did, in order. `asked` is the number of values they looked for, and `open` is how many still need a
 * person.
 */
export function ReaderSteps({ page, busy, asked, open }: { page: PageState | undefined; busy: Step | null; asked: number; open: number }) {
  const values = page?.values ?? [];
  const found = values.filter((v) => v.standing === "seen").length;
  return (
    <ol className="mt-3 list-decimal space-y-2 pl-5 marker:font-bold marker:text-soft">
      <li>
        {busy === "first" ? <Working key="first" step="first" /> : page && <Told by={page.first} did={`looked for ${asked} values`} />}
      </li>
      {page && (
        <li>
          <strong>Tesseract</strong>, a text recognition tool,{" "}
          {page.text?.how === "recorded"
            ? "is not available right now. The app looked for those values in the words that Tesseract found on this page earlier. It"
            : "looked for those values next to their labels on the page. It"}{" "}
          found {found === values.length ? "all of them" : `${found} of ${values.length}`}.
          {page.text?.how === "live" && <span className="text-soft"> Live. It took {page.text.seconds!.toFixed(1)} seconds.</span>}
        </li>
      )}
      {busy === "second" && (
        <li>
          <Working key="second" step="second" />
        </li>
      )}
      {page?.second && !busy && (
        <li>
          <Told
            by={page.second}
            did={`read the other ${values.length - found}. It was not told what the first AI answered, because that could influence its own answer`}
          />
        </li>
      )}
      {page?.second && !busy && (
        <li>
          {open === 0
            ? "A person confirmed the rest."
            : <strong className="text-wait">{open === 1 ? "One value needs" : `${open} values need`} review by a person.</strong>}
        </li>
      )}
    </ol>
  );
}

const Told = ({ by, did }: { by: Heard; did: string }) => (
  <>
    <strong>{by.name}</strong>
    {by.from && ` from ${by.from}`} {did}.{" "}
    <span className="text-soft">
      {by.how === "live" ? "Live." : "The AI model is not available right now, so this is a recorded result."} It
      took {by.seconds.toFixed(1)} seconds and cost ${by.dollars.toFixed(4)}.
    </span>
    {by.notes.length > 0 && (
      <span className="mt-1 block text-pen">
        It had {by.notes.length === 1 ? "a note" : `${by.notes.length} notes`} from
        staff: {by.notes.map(({ id, note }) => <q key={id} className="mr-1">{note}</q>)}
      </span>
    )}
  </>
);

/** The elapsed time is measured, but the messages only show that the AI is still working. */
function Working({ step }: { step: Step }) {
  const [tenths, setTenths] = useState(0);
  useEffect(() => {
    const clock = setInterval(() => setTenths((t) => t + 1), 100);
    return () => clearInterval(clock);
  }, []);
  const words = WORK[step];
  return (
    <>
      <span className="sr-only">
        {step === "first" ? "The first AI is reading the page." : "A second AI is reading the remaining values."}
      </span>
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
