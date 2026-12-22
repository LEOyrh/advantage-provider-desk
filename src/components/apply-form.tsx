// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";
import type { Problem } from "@/domain/application";

/**
 * The forms of the guided application. They work before the page has finished loading and without JavaScript, because
 * each one is a real form. What counts as a good answer is decided on the server and only shown here.
 */

export type StepState = { problems: Problem[] } | null;
type Save = (state: StepState, form: FormData) => Promise<StepState>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Runs the action, keeps what was typed when the answer is no, and puts the cursor where the problem is. */
function useSave(action: Save) {
  const [state, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.problems.length) form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-wrong=true]")?.focus();
  }, [state]);
  const problem = (name: string) => (pending ? undefined : state?.problems.find((p) => p.field === name)?.text);
  const props = { ref: form, action: run, noValidate: true, onReset: (event: React.FormEvent) => event.preventDefault() };
  return { props, pending, problem };
}

function Wrong({ id, children }: { id: string; children?: string }) {
  return (
    <p id={id} role="alert" className="mt-1 font-semibold text-flag empty:hidden">
      {children}
    </p>
  );
}

/** A month and a year, and a day when it is asked for. A calendar is a slow way to get to 1984. */
function DateInputs({ name, value, wrong, about, birthday }: { name: string; value: string; wrong: boolean; about?: string; birthday?: boolean }) {
  const [year = "", month = "", day = ""] = value.split("-");
  const shared = { "aria-invalid": wrong, "aria-describedby": about, className: "field" };
  return (
    <div className="flex flex-wrap gap-3">
      <label className="grow basis-32">
        <span className="block text-soft">Month</span>
        <select name={`${name}Month`} defaultValue={month} autoComplete={birthday ? "bday-month" : "off"} {...shared}>
          <option value="">Choose</option>
          {MONTHS.map((text, i) => (
            <option key={text} value={String(i + 1).padStart(2, "0")}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {birthday && (
        <label className="w-20">
          <span className="block text-soft">Day</span>
          <input name={`${name}Day`} defaultValue={day.replace(/^0/, "")} inputMode="numeric" maxLength={2} autoComplete="bday-day" {...shared} />
        </label>
      )}
      <label className="w-28">
        <span className="block text-soft">Year</span>
        <input name={`${name}Year`} defaultValue={year} inputMode="numeric" maxLength={4} autoComplete={birthday ? "bday-year" : "off"} {...shared} />
      </label>
    </div>
  );
}

export interface Ask {
  name: string;
  label: string;
  hint?: string;
  value: string;
  /** Text on one line unless it says otherwise. */
  kind?: "digits" | "birthday" | "note" | "choice";
  options?: Record<string, string>;
  /** What the browser may fill in by itself. */
  fill?: string;
}

const YES_NO = { yes: "Yes", no: "No" };

function Field({ name, label, hint, value, kind, options = YES_NO, fill = "off", wrong }: Ask & { wrong?: string }) {
  const id = useId();
  const about = `${id}${name}-hint ${id}${name}-wrong`;
  const input = { id: `${id}${name}`, name, defaultValue: value, "aria-invalid": Boolean(wrong), "aria-describedby": about, autoComplete: fill, className: "field" };
  const below = (
    <>
      {hint && (
        <p id={`${id}${name}-hint`} className="mt-1 text-soft">
          {hint}
        </p>
      )}
      <Wrong id={`${id}${name}-wrong`}>{wrong}</Wrong>
    </>
  );
  if (kind === "birthday" || kind === "choice") {
    return (
      <fieldset>
        <legend className="label">{label}</legend>
        {kind === "birthday" ? (
          <DateInputs name={name} value={value} wrong={Boolean(wrong)} about={about} birthday />
        ) : (
          <div className={options === YES_NO ? "flex gap-6" : "space-y-1"}>
            {Object.entries(options).map(([key, text]) => (
              <label key={key} className="flex items-center gap-2 py-1">
                <input type="radio" name={name} value={key} defaultChecked={value === key} data-wrong={Boolean(wrong)} aria-describedby={about} className="size-5" />
                {text}
              </label>
            ))}
          </div>
        )}
        {below}
      </fieldset>
    );
  }
  return (
    <div>
      <label className="label" htmlFor={input.id}>
        {label}
      </label>
      {kind === "note" ? <textarea {...input} rows={3} /> : <input {...input} {...(kind === "digits" && { inputMode: "numeric", className: "field max-w-60 text-lg" })} />}
      {below}
    </div>
  );
}

export function StepForm({ action, step, ask }: { action: Save; step: string; ask: Ask[] }) {
  const { props, pending, problem } = useSave(action);
  return (
    <form {...props} className="space-y-6">
      <input type="hidden" name="step" value={step} />
      {ask.map((question) => (
        <Field key={question.name} {...question} wrong={problem(question.name)} />
      ))}
      <button type="submit" disabled={pending} className="btn px-6 py-2.5 text-lg">
        {pending ? "Saving" : "Save and continue"}
      </button>
    </form>
  );
}

interface Question {
  action: Save;
  step: string;
  name: string;
  value: string;
  /** What to ask after a yes. Without it, a yes is all there is to say. */
  after?: { name: string; label: string; hint?: string; value: string };
}

/** The next question appears where the last one was. A second tap on that one must not answer this one before anyone has read it. */
const READ_FIRST_MS = 700;

/** One question, two buttons of the same size. A yes that needs a sentence asks for it right there. */
export function QuestionForm({ action, step, name, value, after }: Question) {
  const { props, pending, problem } = useSave(action);
  const [yes, setYes] = useState(value === "yes" && Boolean(after));
  const note = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const wrong = after && problem(after.name);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, []);
  const tooSoon = (event: React.MouseEvent) => {
    if (performance.now() - shownAt.current >= READ_FIRST_MS) return false;
    event.preventDefault();
    return true;
  };
  const choice = (chosen: boolean) => `btn min-h-16 text-xl ${chosen ? "" : "btn-quiet"}`;
  return (
    <form {...props}>
      <input type="hidden" name="step" value={step} />
      <div className="grid grid-cols-2 gap-4">
        <button
          type="submit"
          name={name}
          value="yes"
          disabled={pending}
          aria-expanded={after ? yes : undefined}
          className={choice(after ? yes : value === "yes")}
          onClick={(event) => {
            if (tooSoon(event) || !after) return;
            event.preventDefault();
            setYes(true);
            setTimeout(() => note.current?.focus());
          }}
        >
          Yes
        </button>
        <button type="submit" name={name} value="no" disabled={pending} className={choice(value === "no" && !yes)} onClick={tooSoon}>
          No
        </button>
      </div>
      {after && yes && (
        <div className="mt-6">
          <label className="label" htmlFor={id}>
            {after.label}
          </label>
          <textarea ref={note} id={id} name={after.name} defaultValue={after.value} rows={4} aria-invalid={Boolean(wrong)} aria-describedby={`${id}-hint ${id}-wrong`} className="field" />
          {after.hint && (
            <p id={`${id}-hint`} className="mt-1 text-soft">
              {after.hint}
            </p>
          )}
          <Wrong id={`${id}-wrong`}>{wrong}</Wrong>
          <button type="submit" name={name} value="yes" disabled={pending} className="btn mt-4 px-6 py-2.5 text-lg">
            {pending ? "Saving" : "Save and continue"}
          </button>
        </div>
      )}
    </form>
  );
}

/** One job at a time. They are put in order for you. */
function JobFields({ wrong, pending }: { wrong?: string; pending: boolean }) {
  const [still, setStill] = useState(false);
  const id = useId();
  return (
    <div className="space-y-4">
      <div>
        <label className="label" htmlFor={id}>
          Where you worked, and the city
        </label>
        <input id={id} name="place" autoComplete="off" aria-invalid={Boolean(wrong)} aria-describedby={`${id}-wrong`} className="field" />
      </div>
      <fieldset>
        <legend className="label">You started in</legend>
        <DateInputs name="from" value="" wrong={Boolean(wrong)} about={`${id}-wrong`} />
      </fieldset>
      <label className="flex w-fit items-center gap-2">
        <input type="checkbox" name="still" checked={still} onChange={(event) => setStill(event.target.checked)} className="size-5" />
        I still work here
      </label>
      {!still && (
        <fieldset>
          <legend className="label">You left in</legend>
          <DateInputs name="to" value="" wrong={Boolean(wrong)} about={`${id}-wrong`} />
        </fieldset>
      )}
      <Wrong id={`${id}-wrong`}>{wrong}</Wrong>
      <button type="submit" name="add" value="job" disabled={pending} className="btn btn-quiet">
        {pending ? "Adding it" : "Add this job"}
      </button>
    </div>
  );
}

/** Another job and the question about a gap are one form, so whatever was typed is sent with either button. */
export function WorkForm({ action, first, gap }: { action: Save; first?: boolean; gap?: Ask }) {
  const { props, pending, problem } = useSave(action);
  const [open, setOpen] = useState(false);
  const wrong = problem("jobs");
  const job = <JobFields wrong={wrong} pending={pending} />;
  return (
    <form {...props} className={first ? "" : "mt-4 space-y-7"}>
      <input type="hidden" name="step" value="work" />
      {first ? (
        job
      ) : (
        <>
          <details open={open || Boolean(wrong)} onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary className="font-semibold text-pen">Add another job</summary>
            <div className="mt-4">{job}</div>
          </details>
          {gap && <Field {...gap} wrong={problem(gap.name)} />}
          <button type="submit" disabled={pending} className="btn px-6 py-2.5 text-lg">
            {pending ? "Saving" : "Save and continue"}
          </button>
        </>
      )}
    </form>
  );
}

/** The signature. The name appears in ink while it is typed, so nobody signs without noticing. */
interface SignFormProps {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  shown: string;
  agrees: string;
  /** Only for someone who looks around without an account of their own. */
  password: string | null;
  children: ReactNode;
}

export function SignForm({ action, shown, agrees, password, children }: SignFormProps) {
  const [state, run, pending] = useActionState(action, null);
  const [name, setName] = useState("");
  const [visible, setVisible] = useState(false);
  const id = useId();
  const error = !pending && state && !state.ok ? state.error : "";
  return (
    <form action={run} className="space-y-6" onReset={(event) => event.preventDefault()}>
      <input type="hidden" name="shown" value={shown} />
      {children}
      <label className="flex items-start gap-3">
        <input type="checkbox" name="agreed" value="yes" className="mt-0.5 size-5 shrink-0" />
        <span>{agrees}</span>
      </label>
      <div>
        <label className="label" htmlFor={`${id}name`}>
          Type your full name to sign
        </label>
        <input id={`${id}name`} name="typedName" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} aria-describedby={`${id}error`} className="field" />
        <p aria-hidden className="mt-3 h-14 overflow-hidden border-b border-ink pl-2 font-signature text-5xl leading-[3.6rem] whitespace-nowrap text-pen">
          {name}
        </p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}password`}>
          Your password, so nobody else can sign for you
        </label>
        <input id={`${id}password`} name="password" type={visible ? "text" : "password"} autoComplete={password ? "off" : "current-password"} defaultValue={password ?? undefined} aria-describedby={`${id}error`} className="field" />
        {password && <p className="mt-2 bg-marker px-3 py-2">You are only looking around, so we filled this in. A provider types their own password here.</p>}
        <label className="mt-2 flex w-fit items-center gap-2">
          <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
          Show password
        </label>
      </div>
      <p id={`${id}error`} role="alert" className="font-semibold text-flag empty:hidden">
        {error}
      </p>
      <button type="submit" disabled={pending} className="btn px-6 py-2.5 text-lg">
        {pending ? "Signing" : "Sign and send"}
      </button>
    </form>
  );
}
