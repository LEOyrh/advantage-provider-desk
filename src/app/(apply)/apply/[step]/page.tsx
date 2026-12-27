// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { FormSoFar, listed } from "@/components/answers";
import { ListForm, QuestionForm, StepForm } from "@/components/apply-form";
import { HELD, WORDS, askedAs } from "@/components/questions";
import { getDb } from "@/db/client";
import {
  LISTS, OWNER_FROM, PROFESSIONS, STEPS, aboutWhom, gapText, gapsIn, isDone, itemText, sharesOf, stepsFor, type Answers, type Item,
  type ListStep, type StepId,
} from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { couldBeReal } from "@/domain/npi";
import { FACILITY_TYPES, OPERATED_BY, PLAN } from "@/domain/policy";
import { PART } from "@/domain/typed";
import { loadDraft, type Draft } from "@/server/applications";
import { currentAccount } from "@/server/desk";
import { findTakenUp } from "@/server/invitations";
import { removeItem, saveAnswers } from "../../actions";

const stepOf = (id: string) => STEPS.find((step) => step.id === id);

export async function generateMetadata({ params }: PageProps<"/apply/[step]">): Promise<Metadata> {
  return { title: stepOf((await params).step)?.title };
}

export default async function Step({ params }: PageProps<"/apply/[step]">) {
  const step = stepOf((await params).step);
  if (!step) notFound();
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  const draft = await loadDraft(await getDb(), account.id);
  const today = dayIn(new Date());
  const steps: readonly { id: StepId }[] = stepsFor(draft.answers);
  const at = steps.findIndex((s) => s.id === step.id);
  // This step belongs to the form for the other kind of applicant, for example from an old bookmark.
  if (at === -1) redirect("/apply");
  const invited = draft.answers.npi !== "" && (await findTakenUp(await getDb(), account.id, draft.answers.npi)) !== null;
  const { title, help, body } = ask(step.id, draft, today, invited);
  const form = <FormSoFar answers={draft.answers} now={step.id} today={today} />;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
      <div>
        <p className="text-soft">
          Part {at + 1} of {steps.length}
        </p>
        <div aria-hidden className="mt-2 flex gap-1">
          {steps.map((s) => (
            <span key={s.id} className={`h-1.5 grow rounded-full ${s.id === step.id ? "bg-pen" : isDone(s.id, draft.answers, today) ? "bg-ink" : "bg-line"}`} />
          ))}
        </div>
        <section className="sheet mt-5 p-6 sm:p-8">
          <h1>{title}</h1>
          <div className="mt-3 mb-7 max-w-[60ch] space-y-3 text-soft">{help}</div>
          {body}
        </section>
        <p className="mt-4 flex justify-between gap-6">
          <button type="submit" form={PART} name="to" value={at === 0 ? "start" : steps[at - 1].id} className="text-pen underline underline-offset-[0.18em]">
            Back
          </button>
          <span className="text-soft">Your answers are saved.</span>
        </p>
      </div>
      <aside aria-label="Your form" className="lg:sticky lg:top-6">
        <details className="sheet lg:hidden">
          <summary className="px-4 py-3 font-semibold">Your form</summary>
          <div className="border-t border-line">{form}</div>
        </details>
        <div className="sheet hidden lg:block">
          <h2 className="border-b-2 border-ink px-4 py-3">Your form</h2>
          {form}
        </div>
      </aside>
    </div>
  );
}

/** The title and help text of each list step. */
const LIST: Record<ListStep, { title: string; help: string }> = {
  work: { title: `Where have you worked in the last ${PLAN.workHistoryYears} years?`, help: "Add one job at a time in any order. You only need the month and year." },
  sites: { title: "Where do you see members?", help: "Add each building where you see members. Each one needs its own license, unless the plan accepts a letter instead." },
  owners: { title: "Who owns the organization?", help: `Add every person or company that owns ${OWNER_FROM} percent or more, directly or through another company. We check each of them against the federal exclusion list.` },
};

function ask(step: StepId, draft: Draft, today: string, invited: boolean): { title: string; help: ReactNode; body: ReactNode } {
  const a = draft.answers;
  const words = WORDS[step];
  if (words) {
    const { question, held, help, after } = words;
    const note = `${question}Note` as keyof Answers;
    return {
      title: askedAs(question),
      help: <p>{[held && HELD, help].filter(Boolean).join(" ")}</p>,
      body: <QuestionForm key={`${step} ${a[question]} ${a[note]}`} action={saveAnswers} step={step} today={today} name={question} value={a[question]} after={after && { ...after, name: note, value: String(a[note]) }} />,
    };
  }
  switch (step) {
    case "you": {
      const { title, help } = lookedUp(draft, invited);
      return {
        title,
        help,
        body: (
          <StepForm
            key={a.npi}
            action={saveAnswers}
            step={step}
            today={today}
            ask={[
              { name: "name", label: "Full legal name", value: a.name, fill: "name" },
              { name: "otherName", label: "Another name you have worked under", hint: "Leave this empty if there is none. A licensing board may still have a record under an earlier name.", value: a.otherName },
              { name: "birthDate", label: "Date of birth", value: a.birthDate, kind: "birthday" },
              { name: "profession", label: "Profession", value: a.profession, kind: "choice", options: PROFESSIONS },
              { name: "specialty", label: "Specialty", value: a.specialty },
            ]}
          />
        ),
      };
    }
    case "place":
      return {
        title: "Where will you see the plan’s patients?",
        help: <p>If you work at more than one location, start with the main one. You can add the others later.</p>,
        body: (
          <StepForm
            action={saveAnswers}
            step={step}
            today={today}
            ask={[
              { name: "clinic", label: "Clinic or hospital", value: a.clinic },
              { name: "city", label: "City in Oklahoma", value: a.city },
              { name: "employed", label: "Are you employed there?", value: a.employed, kind: "choice" },
              { name: "tribal", label: "Is it run by a tribal health program?", hint: "If you are employed by a tribal health program, federal law allows you to use a license from another state.", value: a.tribal, kind: "choice" },
            ]}
          />
        ),
      };
    case "work":
    case "sites":
    case "owners":
      return { title: LIST[step].title, help: <p>{LIST[step].help}</p>, body: <OnTheList step={step} answers={a} today={today} /> };
    case "number":
      return {
        title: "What is the organization’s NPI number?",
        help: (
          <p>
            Every organization that bills for care has its own NPI number, separate from the numbers of its doctors. We look it up in the national registry. If you are not sure,{" "}
            <a href="https://npiregistry.cms.hhs.gov/search" target="_blank" rel="noreferrer">
              search by the organization’s name
            </a>
            .
          </p>
        ),
        body: <StepForm action={saveAnswers} step={step} today={today} ask={[{ name: "orgNpi", label: "NPI number", hint: "10 digits", value: a.orgNpi, kind: "digits" }]} />,
      };
    case "organization": {
      const { title, help } = lookedUp(draft, false);
      return {
        title,
        help,
        body: (
          <StepForm
            key={a.orgNpi}
            action={saveAnswers}
            step={step}
            today={today}
            ask={[
              { name: "orgName", label: "Legal name", hint: "As it appears on the license", value: a.orgName, fill: "organization" },
              { name: "orgType", label: "Type of organization", value: a.orgType, kind: "choice", options: FACILITY_TYPES },
              { name: "operatedBy", label: "Who operates it?", hint: "We ask because the plan can accept a letter from some of these facilities instead of a state license or a liability policy.", value: a.operatedBy, kind: "choice", options: OPERATED_BY },
            ]}
          />
        ),
      };
    }
    case "officer":
      return {
        title: "Who will sign for the organization?",
        help: <p>This has to be you, because you will sign with this name at the end. You also have to be authorized to sign contracts for {a.orgName || "the organization"}.</p>,
        body: (
          <StepForm
            action={saveAnswers}
            step={step}
            today={today}
            ask={[
              { name: "officer", label: "Your full name", value: a.officer, fill: "name" },
              { name: "officerTitle", label: "Your title", hint: "For example, administrator or chief executive officer", value: a.officerTitle, fill: "organization-title" },
            ]}
          />
        ),
      };
    default:
      return {
        title: "What is your NPI number?",
        help: (
          <p>
            We look it up in the national registry to fill in some of your information. If you are not sure,{" "}
            <a href="https://npiregistry.cms.hhs.gov/search" target="_blank" rel="noreferrer">
              search by your name
            </a>
            .
          </p>
        ),
        body: <StepForm action={saveAnswers} step={step} today={today} ask={[{ name: "npi", label: "NPI number", hint: "10 digits", value: a.npi, kind: "digits" }]} />,
      };
  }
}

/** Tells the applicant what the NPI registry returned, before they fill in the rest. */
function lookedUp({ answers, registry }: Draft, invited: boolean): { title: string; help: ReactNode } {
  const organization = answers.applicant === "organization";
  const { npi } = aboutWhom(answers);
  const title = organization ? "What kind of organization is it?" : "Tell us about you";
  const change = <Link href={organization ? "/apply/number" : "/apply/npi"}>Change the number</Link>;
  if (!npi) return { title, help: <p>As it appears on {organization ? "the" : "your"} license.</p> };
  if (!couldBeReal(npi)) {
    if (invited) return { title: "Is this you?", help: <p>This information came with your invitation. Correct anything that is out of date.</p> };
    return { title, help: <p>{npi} is not a valid NPI number, so we could not look it up. If you made up a number to try the demo, you can continue. If it is your real number, check the digits. {change}</p> };
  }
  if (!registry) return { title, help: <p>We could not look up this number, so please enter your information. The plan can look it up later.</p> };
  if (registry.outcome !== "answered") return { title, help: <p>The national registry did not respond, so please enter your information. The plan can check it again later.</p> };
  if (!registry.answer?.found) return { title, help: <p>The national registry has no provider with the number {npi}. Please check it. {change}</p> };
  return { title: organization ? "Is this the right organization?" : "Is this you?", help: <p>We filled this in from the national registry. Correct anything that is out of date. {change}</p> };
}

/** The entries of a list so far, each with a button to remove it, and the form to add another. */
function OnTheList({ step, answers, today }: { step: ListStep; answers: Answers; today: string }) {
  const items: Item[] = answers[LISTS[step].field];
  const gaps = step === "work" ? gapsIn(answers.jobs, today) : [];
  const { jobs, sites, owners } = answers;
  const form = (
    <ListForm
      key={items.map((item) => itemText(step, item)).join("\n")}
      action={saveAnswers}
      step={step}
      today={today}
      lists={{ jobs, sites, owners }}
      nobody={answers.noOwners === "yes"}
      gap={
        gaps.length > 0
          ? {
              name: "gapNote",
              label: `What did you do ${gapText(gaps)}?`,
              hint: `Gaps are common, but we are required to ask about any gap longer than ${PLAN.longestUnexplainedGapMonths} months. If you had a job during this time, add it above.`,
              value: answers.gapNote,
              kind: "note",
            }
          : undefined
      }
    />
  );
  if (items.length === 0) return form;
  const shares = step === "owners" ? sharesOf(owners) : 0;
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {listed(step, answers).map(([detail, name], i) => (
          <li key={itemText(step, items[i])} className="flex items-center justify-between gap-4 py-3">
            <span>
              <strong className="break-words">{name}</strong>
              <span className="block text-soft">{detail}</span>
            </span>
            <form action={removeItem}>
              <input type="hidden" name="step" value={step} />
              <input type="hidden" name="item" value={itemText(step, items[i])} />
              <button className="text-pen underline underline-offset-[0.18em]">
                Remove<span className="sr-only"> {name}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
      {shares > 100 && (
        <p className="mt-3 max-w-[60ch]">Together that is {shares}%. This can be correct if one owner owns part of another. If not, please check the numbers.</p>
      )}
      {form}
    </>
  );
}
