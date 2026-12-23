// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/app/actions";
import { sameName, type StepId } from "@/domain/application";
import { Tick } from "./tick";
import type { Job } from "@/domain/form";
import { useChecked, type Save } from "./use-checked";

/**
 * The forms of the guided application. They work before the page has finished loading and without JavaScript, because
 * each one is a real form. The browser checks every box with the rules of the server, and the server checks again.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Wrong({ id, children }: { id: string; children?: string }) {
  return (
    <p id={id} role="alert" className="mt-1 font-semibold text-flag empty:hidden">
      {children}
    </p>
  );
}

/** What the browser says about a box: that it is right, or something to look at twice. */
interface Seen {
  wrong?: string;
  right?: boolean;
  caution?: string;
}

function Label({ children, right, id }: { children: string; right?: boolean; id?: string }) {
  const text = (
    <>
      {children}
      {right && <Tick className="ml-2 inline size-4 align-[-0.1em]" />}
    </>
  );
  return id ? (
    <label className="label" htmlFor={id}>
      {text}
    </label>
  ) : (
    <legend className="label">{text}</legend>
  );
}

/** Someone wanted to go to another part while something here was wrong. They decide, and nothing gets lost quietly. */
function HeldBack({ to }: { to: string | null }) {
  if (!to) return null;
  return (
    <p className="border-l-4 border-flag pl-4">
      What is marked above is not saved like this. Put it right, or{" "}
      <button type="submit" name="to" value={to} data-anyway className="font-semibold text-pen underline underline-offset-[0.18em]">
        leave it out and go on
      </button>
      .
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

function Field({ name, label, hint, value, kind, options = YES_NO, fill = "off", wrong, right, caution }: Ask & Seen) {
  const id = useId();
  const [digits, setDigits] = useState(kind === "digits" ? value.length : 0);
  const about = `${id}${name}-hint ${id}${name}-wrong ${id}${name}-caution`;
  const input = { id: `${id}${name}`, name, defaultValue: value, "aria-invalid": Boolean(wrong), "aria-describedby": about, autoComplete: fill, className: "field" };
  const below = (
    <>
      {hint && (
        <p id={`${id}${name}-hint`} className="mt-1 text-soft">
          {hint}
          {digits > 0 && digits !== 10 && <span aria-hidden>, and you have {digits}</span>}
        </p>
      )}
      <Wrong id={`${id}${name}-wrong`}>{wrong}</Wrong>
      <p id={`${id}${name}-caution`} role="status" className="mt-1 max-w-[52ch] empty:hidden">
        {caution}
      </p>
    </>
  );
  if (kind === "birthday" || kind === "choice") {
    return (
      <fieldset data-field={name}>
        <Label right={right}>{label}</Label>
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
    <div data-field={name}>
      <Label id={input.id} right={right}>
        {label}
      </Label>
      {kind === "note" ? (
        <textarea {...input} rows={3} />
      ) : kind === "digits" ? (
        <input {...input} inputMode="numeric" className="field max-w-60 text-lg" onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").length)} />
      ) : (
        <input {...input} />
      )}
      {below}
    </div>
  );
}

export function StepForm({ action, step, today, ask }: { action: Save; step: StepId; today: string; ask: Ask[] }) {
  const { props, pending, problem, isRight, cautionOn, heldBackFrom } = useChecked(action, step, today);
  return (
    <form {...props} className="space-y-6">
      <input type="hidden" name="step" value={step} />
      {ask.map((question) => (
        <Field key={question.name} {...question} wrong={problem(question.name)} right={isRight(question.name)} caution={cautionOn(question.name)} />
      ))}
      <HeldBack to={heldBackFrom} />
      <button type="submit" disabled={pending} className="btn px-6 py-2.5 text-lg">
        {pending ? "Saving" : "Save and continue"}
      </button>
    </form>
  );
}

interface Question {
  action: Save;
  step: StepId;
  today: string;
  name: string;
  value: string;
  /** What to ask after a yes. Without it, a yes is all there is to say. */
  after?: { name: string; label: string; hint?: string; value: string };
}

/** The next question appears where the last one was. A second tap on that one must not answer this one before anyone has read it. */
const READ_FIRST_MS = 700;

/** One question, two buttons of the same size. A yes that needs a sentence asks for it right there. */
export function QuestionForm({ action, step, today, name, value, after }: Question) {
  const { props, pending, problem, isRight, heldBackFrom } = useChecked(action, step, today);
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
        <div className="mt-6 space-y-4" data-field={after.name}>
          {/* For whoever goes to another part from here: the yes is said. It stands behind the two buttons, so a no still counts first. */}
          <input type="hidden" name={name} value="yes" />
          <div>
            <Label id={id} right={isRight(after.name)}>
              {after.label}
            </Label>
          <textarea ref={note} id={id} name={after.name} defaultValue={after.value} rows={4} aria-invalid={Boolean(wrong)} aria-describedby={`${id}-hint ${id}-wrong`} className="field" />
          {after.hint && (
            <p id={`${id}-hint`} className="mt-1 text-soft">
              {after.hint}
            </p>
          )}
            <Wrong id={`${id}-wrong`}>{wrong}</Wrong>
          </div>
          <HeldBack to={heldBackFrom} />
          <button type="submit" name={name} value="yes" disabled={pending} className="btn px-6 py-2.5 text-lg">
            {pending ? "Saving" : "Save and continue"}
          </button>
        </div>
      )}
    </form>
  );
}

/** One job at a time. They are put in order for you. */
function JobFields({ see, pending }: { see: (part: string) => Seen; pending: boolean }) {
  const [still, setStill] = useState(false);
  const id = useId();
  const [place, from, to] = ["place", "from", "to"].map(see);
  return (
    <div className="space-y-4">
      <div data-field="place">
        <Label id={id} right={place.right}>
          Where you worked, and the city
        </Label>
        <input id={id} name="place" autoComplete="off" aria-invalid={Boolean(place.wrong)} aria-describedby={`${id}-place`} className="field" />
        <Wrong id={`${id}-place`}>{place.wrong}</Wrong>
      </div>
      <fieldset data-field="from">
        <Label right={from.right}>You started in</Label>
        <DateInputs name="from" value="" wrong={Boolean(from.wrong)} about={`${id}-from`} />
        <Wrong id={`${id}-from`}>{from.wrong}</Wrong>
      </fieldset>
      <label className="flex w-fit items-center gap-2">
        <input type="checkbox" name="still" checked={still} onChange={(event) => setStill(event.target.checked)} className="size-5" />
        I still work here
      </label>
      {!still && (
        <fieldset data-field="to">
          <Label right={to.right}>You left in</Label>
          <DateInputs name="to" value="" wrong={Boolean(to.wrong)} about={`${id}-to`} />
          <Wrong id={`${id}-to`}>{to.wrong}</Wrong>
        </fieldset>
      )}
      <Wrong id={`${id}-wrong`}>{see("jobs").wrong}</Wrong>
      <button type="submit" name="add" value="job" disabled={pending} className="btn btn-quiet">
        {pending ? "Adding it" : "Add this job"}
      </button>
    </div>
  );
}

/** Another job and the question about a gap are one form, so whatever was typed is sent with either button. */
export function WorkForm({ action, today, jobs, gap }: { action: Save; today: string; jobs: Job[]; gap?: Ask }) {
  const { props, pending, problem, isRight, heldBackFrom } = useChecked(action, "work", today, jobs);
  const [open, setOpen] = useState(false);
  const first = jobs.length === 0;
  const see = (part: string): Seen => ({ wrong: problem(part), right: isRight(part) });
  const wrong = ["place", "from", "to", "jobs"].some((part) => problem(part));
  const job = <JobFields see={see} pending={pending} />;
  return (
    <form {...props} className={first ? "" : "mt-4 space-y-7"}>
      <input type="hidden" name="step" value="work" />
      {first ? (
        <div className="space-y-6">
          {job}
          <HeldBack to={heldBackFrom} />
        </div>
      ) : (
        <>
          <details open={open || wrong} onToggle={(event) => setOpen(event.currentTarget.open)}>
            <summary className="font-semibold text-pen">Add another job</summary>
            <div className="mt-4">{job}</div>
          </details>
          {gap && <Field {...gap} {...see(gap.name)} />}
          <HeldBack to={heldBackFrom} />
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
  /** The name on the form. Another one cannot sign it. */
  signer: string;
  /** Only for someone who looks around without an account of their own. */
  password: string | null;
  children: ReactNode;
}

export function SignForm({ action, shown, agrees, signer, password, children }: SignFormProps) {
  const [state, run, pending] = useActionState(action, null);
  const [name, setName] = useState("");
  const [visible, setVisible] = useState(false);
  const [found, setFound] = useState<Partial<Record<"agreed" | "typedName" | "password", string>>>({});
  const [left, setLeft] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const error = !pending && state && !state.ok ? state.error : "";
  const matches = sameName(name, signer);
  const nameWrong = found.typedName ?? (left && name.trim() && !matches ? `Your form says ${signer}. Type it like that.` : undefined);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [found]);
  const check = (event: FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const wrong: typeof found = {};
    if (!data.has("agreed")) wrong.agreed = "Tick this first. It says that you agree to sign here.";
    if (!matches) wrong.typedName = name.trim() ? `Your form says ${signer}. Type it like that.` : "Type your name.";
    if (!data.get("password")) wrong.password = "Type your password.";
    setFound(wrong);
    if (Object.keys(wrong).length > 0) event.preventDefault();
  };
  const settle = (key: keyof typeof found) => found[key] && setFound((before) => ({ ...before, [key]: undefined }));
  return (
    <form ref={form} action={run} noValidate onSubmit={check} className="space-y-6" onReset={(event) => event.preventDefault()}>
      <input type="hidden" name="shown" value={shown} />
      {children}
      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="agreed" value="yes" aria-invalid={Boolean(found.agreed)} aria-describedby={`${id}agreed-wrong`} onChange={() => settle("agreed")} className="mt-0.5 size-5 shrink-0" />
          <span>{agrees}</span>
        </label>
        <Wrong id={`${id}agreed-wrong`}>{found.agreed}</Wrong>
      </div>
      <div>
        <Label id={`${id}name`} right={matches}>
          Type your full name to sign
        </Label>
        <input
          id={`${id}name`}
          name="typedName"
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            settle("typedName");
          }}
          onBlur={() => setLeft(true)}
          aria-invalid={Boolean(nameWrong)}
          aria-describedby={`${id}name-wrong ${id}error`}
          className="field"
        />
        <Wrong id={`${id}name-wrong`}>{nameWrong}</Wrong>
        <p aria-hidden className="mt-3 h-14 overflow-hidden border-b border-ink pl-2 font-signature text-5xl leading-[3.6rem] whitespace-nowrap text-pen">
          {name}
        </p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}password`}>
          Your password, so nobody else can sign for you
        </label>
        <input id={`${id}password`} name="password" type={visible ? "text" : "password"} autoComplete={password ? "off" : "current-password"} defaultValue={password ?? undefined} onChange={() => settle("password")} aria-invalid={Boolean(found.password)} aria-describedby={`${id}password-wrong ${id}error`} className="field" />
        <Wrong id={`${id}password-wrong`}>{found.password}</Wrong>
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
