// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type FormEvent } from "react";
import { LISTS, isListStep, type Problem, type StepId } from "@/domain/application";
import { PART, caution, problemsTyped, type Lists } from "@/domain/typed";

/**
 * Checks a part of the application in the browser with the server's rules. A field is checked when it loses focus, and
 * on every change while it has an error. Empty fields are reported only when the applicant tries to continue. The
 * server checks everything again, so bypassing these checks has no effect.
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
  /** Browser results since the last server response: an error text, or null for a field that is correct. */
  const [found, setFound] = useState<Record<string, string | null>>({});
  const [cautions, setCautions] = useState<Record<string, string | null>>({});
  /** The part the applicant tried to open while an answer was invalid. */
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
  /**
   * Checks one field again, along with every field checked before, because the end date of a job depends on its start
   * date.
   */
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
    // Don't warn about a half-typed name. An NPI number has a fixed length, so it can be checked while typing.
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
      // The applicant can always leave this part, but has to be told if an answer they typed won't be saved.
      const typed = new Set([...form.current!.querySelectorAll<HTMLElement>("[data-field]")].filter((box) => !isEmpty(box)).map((box) => box.dataset.field!));
      // The fields of a job, location or owner are checked as a group, so a partly filled entry also counts as typed.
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
