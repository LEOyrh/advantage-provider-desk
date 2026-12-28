// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/app/actions";
import { LISTS, OWNER_FROM, sameName, type ListStep, type StepId } from "@/domain/application";
import type { Lists } from "@/domain/typed";
import { Tick } from "./tick";
import { useChecked, type Save } from "./use-checked";

/**
 * The forms of the guided application. Each one is a real HTML form, so it works without JavaScript and before the page
 * has finished loading. The browser checks each field with the server's rules, and the server checks again.
 */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Wrong({ id, children }: { id: string; children?: string }) {
  return (
    <p id={id} role="alert" className="mt-1 font-semibold text-flag empty:hidden">
      {children}
    </p>
  );
}

/** The result of checking a field in the browser. A caution is a value that may be wrong but is allowed. */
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

/**
 * Shown when the applicant tries to leave a part that has invalid answers. They can correct the answers or continue
 * without saving them.
 */
function HeldBack({ to }: { to: string | null }) {
  if (!to) return null;
  return (
    <p className="note note-flag">
      The answers marked above are not saved. Correct them, or{" "}
      <button type="submit" name="to" value={to} data-anyway className="font-semibold text-link underline underline-offset-[0.18em]">
        skip them and continue
      </button>
      .
    </p>
  );
}

/** Month and year, plus the day for a birthday. A calendar picker is slow for dates that are decades ago. */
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
  /** A single line of text if not set. */
  kind?: "digits" | "number" | "birthday" | "note" | "choice";
  options?: Record<string, string>;
  /** The autocomplete value of the field. */
  fill?: string;
}

const YES_NO = { yes: "Yes", no: "No" };

export function Field({ name, label, hint, value, kind, options = YES_NO, fill = "off", wrong, right, caution }: Ask & Seen) {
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
      ) : kind === "number" ? (
        <input {...input} inputMode="decimal" className="field max-w-40" />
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
  /** The follow-up question after "Yes". Without it, choosing "Yes" submits the form. */
  after?: { name: string; label: string; hint?: string; value: string };
}

/**
 * The next question appears in the same place, so an accidental double click could answer it unread. Clicks in this
 * first period are ignored.
 */
const READ_FIRST_MS = 700;

/** A yes or no question. If "Yes" needs an explanation, the text field opens below the buttons. */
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
          {/* Keeps the "Yes" when the applicant moves to another part. It comes after the two buttons, so "No" is
              read first when clicked. */}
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

type See = (part: string) => Seen;

/** The fields for one job. Jobs can be entered in any order, because the app sorts them. */
function JobFields({ see }: { see: See }) {
  const [still, setStill] = useState(false);
  const id = useId();
  const [place, from, to] = ["place", "from", "to"].map(see);
  return (
    <>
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
    </>
  );
}

const SiteFields = ({ see }: { see: See }) => (
  <>
    <Field name="siteName" label="Name of the location" hint="As it appears on its license" value="" {...see("siteName")} />
    <Field name="siteCity" label="City in Oklahoma" value="" {...see("siteCity")} />
  </>
);

const OwnerFields = ({ see }: { see: See }) => (
  <>
    <Field name="ownerName" label="Name of the person or company" value="" {...see("ownerName")} />
    <Field name="ownerShare" label="Ownership share in percent" hint="For example 35 or 12.5" value="" kind="number" {...see("ownerShare")} />
  </>
);

const ADDED = {
  work: { one: "job", Fields: JobFields },
  sites: { one: "location", Fields: SiteFields },
  owners: { one: "owner", Fields: OwnerFields },
} as const;

/**
 * Nonprofits and county hospitals have no owners. An empty list doesn't confirm that, so the applicant has to check
 * this box.
 */
function Nobody({ none, onChange }: { none: boolean; onChange: (none: boolean) => void }) {
  return (
    <label className="flex w-fit items-center gap-2" data-field="owners">
      <input type="checkbox" name="noOwners" value="yes" checked={none} onChange={(event) => onChange(event.target.checked)} className="size-5" />
      Nobody owns {OWNER_FROM} percent or more
    </label>
  );
}

/** A list step. The new entry and the question about a gap share one form, so both are sent with either button. */
export function ListForm({ action, step, today, lists, gap, nobody = false }: { action: Save; step: ListStep; today: string; lists: Lists; gap?: Ask; nobody?: boolean }) {
  const { props, pending, problem, isRight, heldBackFrom } = useChecked(action, step, today, lists);
  const [open, setOpen] = useState(false);
  const [none, setNone] = useState(nobody);
  const { field, boxes } = LISTS[step];
  const { one, Fields } = ADDED[step];
  const first = lists[field].length === 0;
  const see = (part: string): Seen => ({ wrong: problem(part), right: isRight(part) });
  const wrong = [field, ...boxes].some((part) => problem(part));
  const adding = (
    <div className="space-y-4">
      <Fields see={see} />
      <Wrong id={`${field}-wrong`}>{problem(field)}</Wrong>
      <button type="submit" name="add" value={one} disabled={pending} className="btn btn-quiet">
        {pending ? "Adding" : `Add this ${one}`}
      </button>
    </div>
  );
  return (
    <form {...props} className={first ? "space-y-6" : "mt-4 space-y-7"}>
      <input type="hidden" name="step" value={step} />
      {first && step === "owners" && <Nobody none={none} onChange={setNone} />}
      {!first && (
        <details open={open || wrong} onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="font-semibold text-link">Add another {one}</summary>
          <div className="mt-4">{adding}</div>
        </details>
      )}
      {first && !none && adding}
      {gap && <Field {...gap} {...see(gap.name)} />}
      <HeldBack to={heldBackFrom} />
      {(!first || none) && (
        <button type="submit" disabled={pending} className="btn px-6 py-2.5 text-lg">
          {pending ? "Saving" : "Save and continue"}
        </button>
      )}
    </form>
  );
}

interface SignFormProps {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  shown: string;
  agrees: string;
  /** The name on the form. The typed name has to match it. */
  signer: string;
  /**
   * Prefilled for a visitor who looks around without an account of their own. The sample files have no accounts, so
   * they don't ask for one.
   */
  password: string | null | "not asked";
  /**
   * Checks the questions above the signature, if the form has any. Return true to stop the submission; the caller shows
   * the errors.
   */
  stopsAt?: (data: FormData) => boolean;
  children: ReactNode;
}

export function SignForm({ action, shown, agrees, signer, password, stopsAt, children }: SignFormProps) {
  const [state, run, pending] = useActionState(action, null);
  const [name, setName] = useState("");
  const [visible, setVisible] = useState(false);
  const [found, setFound] = useState<Partial<Record<"agreed" | "typedName" | "password", string>>>({});
  const [left, setLeft] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const error = !pending && state && !state.ok ? state.error : "";
  const matches = sameName(name, signer);
  const nameWrong = found.typedName ?? (left && name.trim() && !matches ? `Your form says ${signer}. Type your name the same way.` : undefined);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-wrong=true]")?.focus();
  }, [found]);
  const check = (event: FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const wrong: typeof found = {};
    if (!data.has("agreed")) wrong.agreed = "Check this box to agree to sign electronically.";
    if (!matches) wrong.typedName = name.trim() ? `Your form says ${signer}. Type your name the same way.` : "Type your name.";
    if (password !== "not asked" && !data.get("password")) wrong.password = "Type your password.";
    const stopped = stopsAt?.(data) ?? false;
    setFound(wrong);
    if (stopped || Object.keys(wrong).length > 0) event.preventDefault();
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
        <div aria-hidden className="@container mt-3 h-14 overflow-hidden border-b border-ink">
          <p className="pl-2 font-signature leading-[3.6rem] whitespace-nowrap text-pen" style={{ fontSize: `min(3rem, ${Math.round(230 / Math.max(name.length, 1))}cqi)` }}>
            {name}
          </p>
        </div>
      </div>
      <div hidden={password === "not asked"}>
        <label className="label" htmlFor={`${id}password`}>
          Your password, to confirm that you are signing
        </label>
        <input id={`${id}password`} name="password" type={visible ? "text" : "password"} autoComplete={password ? "off" : "current-password"} defaultValue={password ?? undefined} onChange={() => settle("password")} aria-invalid={Boolean(found.password)} aria-describedby={`${id}password-wrong ${id}error`} className="field" />
        <Wrong id={`${id}password-wrong`}>{found.password}</Wrong>
        {password && <p className="mt-2 rounded-lg bg-marker px-3 py-2">This is filled in automatically for guest accounts. A provider would enter their own password here.</p>}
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
