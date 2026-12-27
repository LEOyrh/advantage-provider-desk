// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "@/domain/dates";
import { sameValue } from "@/domain/page";
import type { ValueState } from "@/server/scans";
import type { Sample } from "./sample";

/** What is known about a sample page before anybody reads it: who made it, and what it really says. */

export const Source = ({ of: { source } }: { of: Sample }) => (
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

/** These pages are samples, so the right answers are known. That is how the readers were scored. */
export function Truth({ sample, values, two }: { sample: Sample; values: ValueState[]; two: boolean }) {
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
                <strong>{value === null ? "not on the page" : longDate(value)}</strong>.{" "}
                <span className={right[0] && (!asked || right[1]) ? "text-soft" : "font-semibold text-flag"}>
                  {asked
                    ? (right[0] && right[1] ? "Both AI models were correct." : !right[0] && !right[1] ? "Both AI models were wrong." : `Only the ${right[0] ? "first" : "second"} AI was correct.`)
                    : right[0]
                      ? "The AI was correct."
                      : "The AI was wrong."}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}
