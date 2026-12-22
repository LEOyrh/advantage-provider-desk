// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { PROFESSIONS, STEPS, isDone, type Answers, type StepId } from "@/domain/application";
import { monthName } from "@/domain/dates";
import { QUESTIONS, spelledOut, type Job } from "@/domain/form";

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

/** The form filling up beside the question. The part being answered is under the marker. */
export function FormSoFar({ answers, now }: { answers: Answers; now: StepId }) {
  return (
    <ol className="text-sm">
      {STEPS.map((step) => {
        const rows = rowsOf(step.id, answers);
        const question = rows[0][1] === "Yes" || rows[0][1] === "No" || rows[0][0].endsWith("?");
        return (
          <li key={step.id} aria-current={step.id === now ? "step" : undefined} className={`border-b border-line px-4 py-2.5 last:border-0 ${step.id === now ? "bg-marker" : ""}`}>
            <div className="flex items-end justify-between gap-4">
              <Link href={`/apply/${step.id}`} className="font-semibold text-ink no-underline hover:underline">
                {step.title}
              </Link>
              {question && <span className="w-16 text-right">{rows[0][1] || <Blank />}</span>}
            </div>
            {!question &&
              rows.map(([asked, answer], i) => (
                <div key={i} className="mt-1 break-words">
                  {answer ? (
                    <>
                      <span className="sr-only">{asked}: </span>
                      {step.id === "work" && <span className="block text-soft">{asked}</span>}
                      {answer === "Yes" || answer === "No" ? `${asked}: ${answer}` : answer}
                    </>
                  ) : (
                    <Blank />
                  )}
                </div>
              ))}
          </li>
        );
      })}
    </ol>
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
