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
  /** What the plan has about them. It is on the screen line by line, as it will be on the form. */
  known: Known;
  /** The application before this one, to read, for somebody who applies again. */
  before?: ReactNode;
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
 * The full review, and applying again: read what the plan has, answer the questions again, sign. An answer is looked at
 * as soon as it is given and a sentence when they leave the box. The server checks all of it again.
 */
export function ReviewForm({ caseId, known, before, today, signer, says, agrees, shown, password }: ReviewFormProps) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [looked, setLooked] = useState<ReadonlySet<string>>(new Set());
  const [tried, setTried] = useState(false);
  const { kind } = known.subject;
  const organization = kind === "organization";
  // Nobody has touched the shares before the first answer, so the boxes have what the plan has.
  const untouched = Object.fromEntries(known.owners.map((owner, i) => [shareBox(i), owner.share]));
  const problemsIn = (values: Record<string, string>) => reviewProblems(known, { ...untouched, ...values }, today);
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
      action={before ? applyAgain : signReview}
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
          <h3 id="have">1. What we have about {organization ? "the organization" : "you"}</h3>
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
            <Field name="stillRight" label={before ? "Is all of this still right, and everything in the application you sent?" : "Is all of this still right?"} value="" kind="choice" options={{ yes: "Yes, all of it", no: "No, something has changed" }} {...see("stillRight")} />
            <div className="hidden space-y-6 group-has-[input[value=no]:checked]:block">
              <Field name="changed" label="What has changed?" hint="One or two sentences. What it is now, and since when. Leave out Social Security numbers." value="" kind="note" {...see("changed")} />
              {organization && (
                <div className="space-y-5 border-l-4 border-line pl-4">
                  <p className="font-semibold">Who owns {OWNER_FROM}% or more now?</p>
                  {known.owners.map(({ name, share }, i) => (
                    <Field key={shareBox(i)} name={shareBox(i)} label={`${name}, share in percent`} hint={i === 0 ? "Write 0 for somebody who has sold theirs. We will ask you for proof of it." : undefined} value={share} kind="number" {...see(shareBox(i))} />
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
          <h3 id="ask">2. The questions we ask everybody again</h3>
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
          {wrong.size > 0 ? `${wrong.size} ${wrong.size === 1 ? "answer" : "answers"} to go before you can send it.` : "Everything is answered."}
        </p>
        <p>{says}</p>
      </section>
    </SignForm>
  );
}
