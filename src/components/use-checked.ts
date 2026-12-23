// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type FormEvent } from "react";
import { LISTS, isListStep, type Problem, type StepId } from "@/domain/application";
import { PART, caution, problemsTyped, type Lists } from "@/domain/typed";

/**
 * Checks a part of the application while someone fills it in, with the rules the server uses. A box is looked at when
 * someone leaves it, and again with every key once something is wrong with it. An empty box is only pointed out when
 * they try to go on. The server checks everything again, so a browser that skips all this gains nothing.
 */

export type StepState = { problems: Problem[] } | null;
export type Save = (state: StepState, form: FormData) => Promise<StepState>;

const keyOf = (problem: Problem) => problem.part ?? problem.field;
const boxOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>("[data-field]");
const NONE: Lists = { jobs: [], sites: [], owners: [] };
const isEmpty = (box: HTMLElement) =>
  [...box.querySelectorAll<HTMLInputElement>("input:not([type=hidden]), select, textarea")].every((input) => (input.type === "radio" || input.type === "checkbox" ? !input.checked : input.value.trim() === ""));

export function useChecked(action: Save, step: StepId, today: string, lists: Lists = NONE) {
  const [state, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  /** What the browser has found since the server last answered: a problem, or null where a box is right. */
  const [found, setFound] = useState<Record<string, string | null>>({});
  const [cautions, setCautions] = useState<Record<string, string | null>>({});
  /** Where someone wanted to go while something they typed was wrong. */
  const [heldBackFrom, setHeldBackFrom] = useState<string | null>(null);
  const [stops, setStops] = useState(0);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-wrong=true]")?.focus();
  }, [state, stops]);

  const problem = (key: string) => {
    if (pending) return undefined;
    if (key in found) return found[key] ?? undefined;
    return state?.problems.find((p) => keyOf(p) === key)?.text;
  };

  const look = (data: FormData) => {
    const all: Record<string, string> = {};
    for (const p of problemsTyped(step, data, lists, today)) all[keyOf(p)] ??= p.text;
    return all;
  };
  /** One box, and whatever was looked at before, because the end of a job can be wrong because of its start. */
  const lookAt = (key: string) => {
    const now = look(new FormData(form.current!));
    setFound((before) => Object.fromEntries([...new Set([...Object.keys(before), key])].map((k) => [k, now[k] ?? null])));
  };

  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    const box = boxOf(event.target);
    if (!box || box.contains(event.relatedTarget)) return;
    const key = box.dataset.field!;
    setCautions((before) => ({ ...before, [key]: caution(key, event.target.value) }));
    if (!isEmpty(box) || problem(key)) lookAt(key);
  };

  const onChange = (event: ChangeEvent<HTMLFormElement>) => {
    const key = boxOf(event.target)?.dataset.field;
    if (!key) return;
    const target = event.target as unknown as HTMLInputElement;
    // Nobody has to read about a name that is only half typed. A number says by itself when it is complete.
    if (key === "npi" || key === "orgNpi" || cautions[key]) setCautions((before) => ({ ...before, [key]: caution(key, target.value) }));
    if (problem(key) || target.type === "radio") lookAt(key);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const by = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = new FormData(form.current!);
    if (by?.name) data.set(by.name, by.value);
    const wrong = look(data);
    const leaving = by?.name === "to";
    if (leaving) {
      // Going somewhere else is always fine. Losing something without a word is not.
      const typed = new Set([...form.current!.querySelectorAll<HTMLElement>("[data-field]")].filter((box) => !isEmpty(box)).map((box) => box.dataset.field!));
      // The boxes of a job belong together: half a job is something someone typed. The same goes for a place or an owner.
      const together: readonly string[] = isListStep(step) ? LISTS[step].boxes : [];
      if (together.some((key) => typed.has(key))) together.forEach((key) => typed.add(key));
      for (const key of Object.keys(wrong)) if (!typed.has(key) || "anyway" in by.dataset) delete wrong[key];
    }
    if (Object.keys(wrong).length === 0) {
      setFound({});
      setHeldBackFrom(null);
      return;
    }
    event.preventDefault();
    setFound(wrong);
    setHeldBackFrom(leaving ? by.value : null);
    setStops((n) => n + 1);
  };

  return {
    props: { id: PART, ref: form, action: run, noValidate: true, onBlur, onChange, onSubmit, onReset: (event: FormEvent) => event.preventDefault() },
    pending,
    problem,
    isRight: (key: string) => !pending && found[key] === null,
    cautionOn: (key: string) => (problem(key) ? undefined : (cautions[key] ?? undefined)),
    heldBackFrom,
  };
}
