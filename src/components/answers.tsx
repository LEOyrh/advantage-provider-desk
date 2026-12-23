// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { CHAPTERS, PROFESSIONS, STEPS, isDone, openStep, type Answers, type StepId } from "@/domain/application";
import { monthName } from "@/domain/dates";
import { QUESTIONS, spelledOut, type Job } from "@/domain/form";
import { PART } from "@/domain/typed";
import { Tick } from "./tick";

const said = (value: string) => (value === "yes" ? "Yes" : value === "no" ? "No" : "");
export const jobDates = (job: Job) => `${monthName(job.from)} to ${job.to === "present" ? "now" : monthName(job.to)}`;

/** What was asked and what was answered, step by step. An empty answer is still open. */
export function rowsOf(step: StepId, a: Answers): [asked: string, answer: string][] {
  switch (step) {
    case "npi":
      return [["NPI number", a.npi]];
    case "you":
      return [
        ["Full legal name", a.name],
        ...(a.otherName ? [["Another name you have used", a.otherName] as [string, string]] : []),
        ["Date of birth", a.birthDate && spelledOut(a.birthDate)],
        ["Profession", (PROFESSIONS as Record<string, string>)[a.profession] ?? ""],
        ["Specialty", a.specialty],
      ];
    case "place":
      return [
        ["Clinic", a.clinic],
        ["City", a.city && `${a.city}, Oklahoma`],
        ["Employed there", said(a.employed)],
        ["Run by a tribal health program", said(a.tribal)],
      ];
    case "work":
      return a.jobs.length === 0 ? [["Jobs", ""]] : [...a.jobs.map((job): [string, string] => [jobDates(job), job.place]), ...(a.gapNote ? [["Time with no job listed", a.gapNote] as [string, string]] : [])];
    default: {
      const question = QUESTIONS.find((q) => (STEPS.find((s) => s.id === step)!.fields as readonly string[]).includes(q.answer))!;
      const note = question.answer === "boardCertified" || question.answer === "controlledDrugs" ? "" : a[`${question.answer}Note`];
      return [[question.text, said(a[question.answer])], ...(note ? [["What you wrote about it", note] as [string, string]] : [])];
    }
  }
}

const Blank = () => (
  <span className="block h-5 border-b-2 border-dotted border-[#8592a1]">
    <span className="sr-only">Not answered yet</span>
  </span>
);

/**
 * The form filling up beside the question, and the way to every part of it. The part being answered is under the marker.
 * Each title is a button of the form on this page, so whoever jumps to another part takes along what they have typed.
 */
export function FormSoFar({ answers, now, today }: { answers: Answers; now: StepId; today: string }) {
  const part = (id: StepId) => {
    const { title } = STEPS.find((s) => s.id === id)!;
    const rows = rowsOf(id, answers);
    const question = rows[0][1] === "Yes" || rows[0][1] === "No" || rows[0][0].endsWith("?");
    const done = isDone(id, answers, today);
    return (
      <li key={id} aria-current={id === now ? "step" : undefined} className={`border-t border-line px-4 py-2.5 ${id === now ? "bg-marker" : ""}`}>
        <div className="flex items-end justify-between gap-4">
          <span className="flex items-baseline gap-2">
            {done ? <Tick className="size-3.5 shrink-0 translate-y-0.5" /> : <span aria-hidden className="size-3.5 shrink-0 translate-y-0.5 rounded-full border-2 border-[#8592a1]" />}
            {id === now ? (
              <strong>{title}</strong>
            ) : (
              <button type="submit" form={PART} name="to" value={id} className="text-left font-semibold hover:underline">
                {title}
              </button>
            )}
            <span className="sr-only">{done ? "Done" : "Still open"}</span>
          </span>
          {question && <span className="w-16 shrink-0 text-right">{rows[0][1] || <Blank />}</span>}
        </div>
        {!question &&
          rows.map(([asked, answer], i) => (
            <div key={i} className="mt-1 ml-5.5 break-words">
              {answer ? (
                <>
                  <span className="sr-only">{asked}: </span>
                  {id === "work" && <span className="block text-soft">{asked}</span>}
                  {answer === "Yes" || answer === "No" ? `${asked}: ${answer}` : answer}
                </>
              ) : (
                <Blank />
              )}
            </div>
          ))}
      </li>
    );
  };
  return (
    <div className="text-sm">
      {CHAPTERS.map(({ title, steps }) => (
        <section key={title} className="border-b-2 border-line">
          <h3 className="flex justify-between gap-4 px-4 pt-3 pb-1.5 text-base">
            {title}
            <span className="font-normal text-soft">
              {steps.filter((id) => isDone(id, answers, today)).length} of {steps.length}
            </span>
          </h3>
          <ol>{steps.map(part)}</ol>
        </section>
      ))}
      <p className="px-4 py-3">
        <button type="submit" form={PART} name="to" value="check" className="font-semibold text-pen underline underline-offset-[0.18em]">
          {openStep(answers, today) ? "See all your answers" : "Check it all and sign"}
        </button>
      </p>
    </div>
  );
}

/** Every question in full with its answer, and a way back to each one. */
export function AllAnswers({ answers, today }: { answers: Answers; today: string }) {
  return (
    <ol className="divide-y divide-line">
      {STEPS.map((step) => {
        const done = isDone(step.id, answers, today);
        return (
          <li key={step.id} className="py-5">
            <div className="flex items-baseline justify-between gap-6">
              <h2>{step.title}</h2>
              <Link href={`/apply/${step.id}`} className={done ? "" : "font-semibold text-flag"}>
                {done ? "Change" : "Answer this"}
                <span className="sr-only">: {step.title}</span>
              </Link>
            </div>
            <dl className="mt-2 space-y-2">
              {rowsOf(step.id, answers).map(([asked, answer], i) => (
                <div key={i} className="sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
                  <dt className="text-soft">{asked}</dt>
                  <dd className="break-words">{answer || <Blank />}</dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
