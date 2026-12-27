// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState, type ChangeEvent, type FocusEvent, type ReactNode } from "react";
import { applyAgain, signReview } from "@/app/actions";
import { OWNER_FROM } from "@/domain/application";
import { BOXES, NEW_OWNERS, askedAgain, profileOf, reviewProblems, shareBox, type Known } from "@/domain/review";
import { Field, SignForm } from "./apply-form";
import { HELD, WORDS, askedAs } from "./questions";

export interface ReviewFormProps {
  caseId: string;
  /** The plan's current data about the provider. The page shows the same rows that the signed form will contain. */
  known: Known;
  /** The forms the provider signed earlier, if there are any. */
  before: ReactNode;
  /**
   * True for a new application after a decline or after leaving the network. False for the full review of a network
   * provider.
   */
  again: boolean;
  today: string;
  signer: string;
  says: string;
  agrees: string;
  shown: string;
  password: string | null | "not asked";
}

const boxOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>("[data-field]")?.dataset.field;
const typedIn = (data: FormData) => Object.fromEntries(BOXES.map((box) => [box, String(data.get(box) ?? "")]));

/**
 * The form for a full review and for applying again. A choice is checked when it is made, and typed text when the field
 * loses focus. The server checks everything again.
 */
export function ReviewForm({ caseId, known, before, again, today, signer, says, agrees, shown, password }: ReviewFormProps) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [looked, setLooked] = useState<ReadonlySet<string>>(new Set());
  const [tried, setTried] = useState(false);
  const { kind } = known.subject;
  const organization = kind === "organization";
  const problemsIn = (values: Record<string, string>) => reviewProblems(known, values, today);
  const wrong = new Map(problemsIn(typed).map(({ field, text }) => [field, text]));
  const see = (field: string) => ({ wrong: tried || looked.has(field) ? wrong.get(field) : undefined, right: looked.has(field) && !wrong.has(field) });

  const look = (field: string) => setLooked((before) => (before.has(field) ? before : new Set([...before, field])));
  const onChange = (event: ChangeEvent<HTMLElement>) => {
    const input = event.target as unknown as HTMLInputElement;
    const field = boxOf(input);
    if (!field) return;
    setTyped(typedIn(new FormData(input.form!)));
    if (input.type === "radio") look(field);
  };
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const input = event.target as unknown as HTMLInputElement;
    const field = boxOf(input);
    if (field && input.type !== "radio" && input.value.trim()) look(field);
  };

  return (
    <SignForm
      action={again ? applyAgain : signReview}
      shown={shown}
      agrees={agrees}
      signer={organization ? (typed.officer ?? "") : signer}
      password={password}
      stopsAt={(data) => {
        const values = typedIn(data);
        setTyped(values);
        setTried(true);
        return problemsIn(values).length > 0;
      }}
    >
      <input type="hidden" name="caseId" value={caseId} />
      <div onChange={onChange} onBlur={onBlur} className="space-y-8">
        <section aria-labelledby="have">
          <h3 id="have">1. Our information about {organization ? "the organization" : "you"}</h3>
          <dl className="mt-3 divide-y divide-line border-y border-line">
            {profileOf(known).map(([label, value]) => (
              <div key={`${label} ${value}`} className="grid gap-x-6 py-2 sm:grid-cols-[14rem_1fr]">
                <dt className="text-soft">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {before}
          <div className="group mt-5 space-y-5">
            <Field name="stillRight" label={before ? "Is all of this still correct, including everything you signed before?" : "Is all of this still correct?"} value="" kind="choice" options={{ yes: "Yes, everything is correct", no: "No, something has changed" }} {...see("stillRight")} />
            <div className="hidden space-y-6 group-has-[input[value=no]:checked]:block">
              <Field name="changed" label="What has changed?" hint="In one or two sentences, describe what it is now and since when. Do not include Social Security numbers." value="" kind="note" {...see("changed")} />
              {organization && (
                <div className="space-y-5 border-l-4 border-line pl-4">
                  <p className="font-semibold">Who owns {OWNER_FROM}% or more now?</p>
                  {known.owners.map(({ name, share }, i) => (
                    <Field key={shareBox(i)} name={shareBox(i)} label={`${name}, share in percent`} hint={i === 0 ? "Enter 0 for an owner who has sold their share. We will ask you for proof of the sale." : undefined} value={share} kind="number" {...see(shareBox(i))} />
                  ))}
                  {NEW_OWNERS.map((box, i) => (
                    <div key={box.name} className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
                      <Field name={box.name} label={i === 0 ? "A new owner, if there is one" : "Another new owner"} value="" {...see(box.name)} />
                      <Field name={box.share} label="Share in percent" value="" kind="number" {...see(box.share)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="ask">
          <h3 id="ask">2. Questions we ask everyone again</h3>
          <p className="mt-1 max-w-[62ch] text-soft">{HELD}</p>
          <ol className="mt-4 space-y-6">
            {askedAgain(kind).map(({ id, fields }) => {
              const words = WORDS[id];
              if (!words) {
                return (
                  <li key={id} className="space-y-4">
                    <Field name="officer" label="Your name" value="" fill="name" {...see("officer")} />
                    <Field name="officerTitle" label="Your title" hint="For example, administrator or chief executive officer" value="" fill="organization-title" {...see("officerTitle")} />
                  </li>
                );
              }
              const { question, after } = words;
              return (
                <li key={id} className="group">
                  <Field name={question} label={askedAs(question)} value="" kind="choice" {...see(question)} />
                  {after && (
                    <div className="mt-3 hidden border-l-4 border-line pl-4 group-has-[input[value=yes]:checked]:block">
                      <Field name={fields[1]!} label={after.label} hint={after.hint} value="" kind="note" {...see(fields[1]!)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      <section aria-labelledby="sign" className="space-y-4 pt-3">
        <h3 id="sign">3. Sign</h3>
        <p role="status" className={wrong.size > 0 ? "text-soft" : "font-semibold text-pen"}>
          {wrong.size > 0 ? `${wrong.size} ${wrong.size === 1 ? "answer" : "answers"} left before you can send it.` : "All questions are answered."}
        </p>
        <p>{says}</p>
      </section>
    </SignForm>
  );
}
