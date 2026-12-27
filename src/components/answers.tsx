// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { LISTS, OWNER_FROM, PROFESSIONS, STEPS, chaptersFor, isDone, isListStep, openStep, operatorText, stepsFor, type Answers, type ListStep, type StepId } from "@/domain/application";
import { monthName } from "@/domain/dates";
import { FACILITY_QUESTIONS, OPERATED, QUESTIONS, spelledOut, type Job } from "@/domain/form";
import { FACILITY_TYPES } from "@/domain/policy";
import { PART } from "@/domain/typed";
import { Tick } from "./tick";

type Row = [asked: string, answer: string];
const said = (value: string) => (value === "yes" ? "Yes" : value === "no" ? "No" : "");
const jobDates = (job: Job) => `${monthName(job.from)} to ${job.to === "present" ? "now" : monthName(job.to)}`;

/** The entries of a list step. Each row has the dates, city or share first, and then the name. */
export function listed(step: ListStep, a: Answers): Row[] {
  if (step === "work") return a.jobs.map((job) => [jobDates(job), job.place]);
  if (step === "sites") return a.sites.map((site) => [`${site.city}, Oklahoma`, site.name]);
  return a.owners.map((owner) => [`Owns ${owner.share}%`, owner.name]);
}

/** The questions and answers of one step. An empty answer means the question is still open. */
export function rowsOf(step: StepId, a: Answers): Row[] {
  switch (step) {
    case "npi":
      return [["NPI number", a.npi]];
    case "you":
      return [
        ["Full legal name", a.name],
        ...(a.otherName ? [["Another name you have used", a.otherName] as Row] : []),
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
      return a.jobs.length === 0 ? [["Jobs", ""]] : [...listed(step, a), ...(a.gapNote ? [["Time with no job listed", a.gapNote] as Row] : [])];
    case "number":
      return [["NPI number", a.orgNpi]];
    case "organization":
      return [
        ["Legal name", a.orgName],
        ["Type of organization", FACILITY_TYPES[a.orgType] ?? ""],
        [OPERATED, operatorText(a.operatedBy)],
      ];
    case "sites":
      return a.sites.length === 0 ? [["Places", ""]] : listed(step, a);
    case "owners":
      return a.owners.length === 0 ? [["Owners", a.noOwners === "yes" ? `Nobody owns ${OWNER_FROM}% or more` : ""]] : listed(step, a);
    case "officer":
      return [
        ["Name", a.officer],
        ["Title", a.officerTitle],
      ];
    default: {
      const question = [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => (STEPS.find((s) => s.id === step)!.fields as readonly string[]).includes(q.answer))!;
      const note = question.answer === "boardCertified" || question.answer === "controlledDrugs" ? "" : a[`${question.answer}Note`];
      return [[question.text, said(a[question.answer])], ...(note ? [["Your explanation", note] as Row] : [])];
    }
  }
}

const Blank = () => (
  <span className="block h-5 border-b-2 border-dotted border-[#8592a1]">
    <span className="sr-only">Not answered yet</span>
  </span>
);

/**
 * The form as filled in so far, shown beside the question, with the current part highlighted. Each title is a submit
 * button of the form on the page, so typed answers are sent when the applicant changes parts.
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
                  {isListStep(id) && answers[LISTS[id].field].length > 0 && <span className="block text-soft">{asked}</span>}
                  {answer === "Yes" || answer === "No" || asked === OPERATED ? `${asked}: ${answer}` : answer}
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
      {chaptersFor(answers).map(({ title, steps }: { title: string; steps: readonly StepId[] }) => (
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
          {openStep(answers, today) ? "See all your answers" : "Review and sign"}
        </button>
      </p>
    </div>
  );
}

/** Every question with its answer and a link to change it, for the final check before signing. */
export function AllAnswers({ answers, today }: { answers: Answers; today: string }) {
  return (
    <ol className="divide-y divide-line">
      {stepsFor(answers).map((step) => {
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
