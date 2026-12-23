// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { FormSoFar, listed } from "@/components/answers";
import { ListForm, QuestionForm, StepForm } from "@/components/apply-form";
import { getDb } from "@/db/client";
import {
  LISTS, OWNER_FROM, PROFESSIONS, STEPS, aboutWhom, couldBeReal, gapText, gapsIn, isDone, itemText, sharesOf, stepsFor, type Answers, type Item, type ListStep, type StepId,
} from "@/domain/application";
import { dayIn } from "@/domain/dates";
import { FACILITY_QUESTIONS, QUESTIONS, type FacilityQuestion, type Question } from "@/domain/form";
import { FACILITY_TYPES, PLAN } from "@/domain/policy";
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
  // A part of the other form, for example from an old bookmark.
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
          <span className="text-soft">Your answers are saved whichever way you go.</span>
        </p>
      </div>
      <aside aria-label="Your form so far" className="lg:sticky lg:top-6">
        <details className="sheet lg:hidden">
          <summary className="px-4 py-3 font-semibold">Your form so far</summary>
          <div className="border-t border-line">{form}</div>
        </details>
        <div className="sheet hidden lg:block">
          <h2 className="border-b-2 border-ink px-4 py-3">Your form so far</h2>
          {form}
        </div>
      </aside>
    </div>
  );
}

const HELD = "A yes does not decide anything by itself. A committee of clinicians reads what you write.";

/** Which question a step asks, what to say before it, and what to ask after a yes. */
const YES_NO: Partial<Record<StepId, { question: Question | FacilityQuestion; help: string; after?: { label: string; hint: string } }>> = {
  board: { question: "boardCertified", help: "Many good clinicians are not. In Oklahoma a plan may not turn you down for that alone." },
  controlled: { question: "controlledDrugs", help: "If you do, we will ask you for your DEA certificate and your Oklahoma registration." },
  discipline: { question: "discipline", help: `${HELD} A plan asks the boards too, so an old case is better told here.`, after: { label: "What happened?", hint: "One or two sentences. What it was, when, and which board." } },
  privileges: { question: "privileges", help: HELD, after: { label: "What happened?", hint: "One or two sentences. What it was, when, and where." } },
  felony: { question: "felony", help: HELD, after: { label: "What was it for?", hint: "One or two sentences. What it was for, when, and in which state." } },
  limits: { question: "limits", help: "We ask so that you can get what you need. Please do not write a diagnosis.", after: { label: "What do you need to work safely?", hint: "For example, no night shifts, or a stool in the exam room." } },
  drugs: { question: "drugs", help: HELD, after: { label: "What should the plan know?", hint: "For example, that you are in a treatment program." } },
  agencies: {
    question: "agencyAction",
    help: `${HELD} Most hospitals have had a finding at some time.`,
    after: { label: "What happened?", hint: "One or two sentences. What it was, when, which agency, and how it ended." },
  },
  barred: { question: "barred", help: HELD, after: { label: "What happened?", hint: "One or two sentences. Who it was, for what, and when." } },
};

/** What a list asks for. */
const LIST: Record<ListStep, { title: string; help: string }> = {
  work: { title: `Where have you worked in the last ${PLAN.workHistoryYears} years?`, help: "Add one job at a time, in any order. The month and year are enough." },
  sites: { title: "Where does it see members?", help: "Add each building where people are treated. Every one of them has to be licensed." },
  owners: { title: "Who owns it?", help: `Add every person or company that owns ${OWNER_FROM} percent or more, directly or through another company. We look each of them up on the federal exclusion list.` },
};

function ask(step: StepId, draft: Draft, today: string, invited: boolean): { title: string; help: ReactNode; body: ReactNode } {
  const a = draft.answers;
  const yesNo = YES_NO[step];
  if (yesNo) {
    const { question, help, after } = yesNo;
    const note = `${question}Note` as keyof Answers;
    return {
      title: [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => q.answer === question)!.text,
      help: <p>{help}</p>,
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
              { name: "otherName", label: "Another name you have worked under", hint: "Leave it empty if there is none. A board may still have the old one.", value: a.otherName },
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
        help: <p>If there is more than one place, start with the main one. The others can be added later.</p>,
        body: (
          <StepForm
            action={saveAnswers}
            step={step}
            today={today}
            ask={[
              { name: "clinic", label: "Clinic or hospital", value: a.clinic },
              { name: "city", label: "City in Oklahoma", value: a.city },
              { name: "employed", label: "Are you employed there?", value: a.employed, kind: "choice" },
              { name: "tribal", label: "Is it run by a tribal health program?", hint: "If it is and you work for it, federal law lets you use a license from another state.", value: a.tribal, kind: "choice" },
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
            Every organization that bills for care has one. It is not the number of a doctor who works there. We look it up in the national registry. Not sure?{" "}
            <a href="https://npiregistry.cms.hhs.gov/search" target="_blank" rel="noreferrer">
              Find it by the organization’s name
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
              { name: "orgName", label: "Legal name", hint: "As it is on the license", value: a.orgName, fill: "organization" },
              { name: "orgType", label: "What it is", value: a.orgType, kind: "choice", options: FACILITY_TYPES },
            ]}
          />
        ),
      };
    }
    case "officer":
      return {
        title: "Who signs for it?",
        help: <p>That has to be you, and you need the right to sign contracts for {a.orgName || "the organization"}. At the end you sign with this name.</p>,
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
            Every clinician has one. We look it up in the national registry, so you have less to type. Not sure?{" "}
            <a href="https://npiregistry.cms.hhs.gov/search" target="_blank" rel="noreferrer">
              Find it by your name
            </a>
            .
          </p>
        ),
        body: <StepForm action={saveAnswers} step={step} today={today} ask={[{ name: "npi", label: "NPI number", hint: "10 digits", value: a.npi, kind: "digits" }]} />,
      };
  }
}

/** What the registry said, before asking someone to type what it did not. */
function lookedUp({ answers, registry }: Draft, invited: boolean): { title: string; help: ReactNode } {
  const organization = answers.applicant === "organization";
  const { npi } = aboutWhom(answers);
  const title = organization ? "What kind of organization is it?" : "Tell us about you";
  const change = <Link href={organization ? "/apply/number" : "/apply/npi"}>Change the number</Link>;
  if (!npi) return { title, help: <p>As it is on {organization ? "the" : "your"} license.</p> };
  if (!couldBeReal(npi)) {
    if (invited) return { title: "Is this you?", help: <p>This came with your invitation. Change whatever is out of date.</p> };
    return { title, help: <p>{npi} is not a number that anyone can have, so there was nothing to look up. If you made it up to try this out, go on. If it is a real one, check the digits. {change}</p> };
  }
  if (!registry) return { title, help: <p>We could not look this number up, so please type this in. The plan can look it up later.</p> };
  if (registry.outcome !== "answered") return { title, help: <p>The national registry did not answer, so please type this in. The plan can ask it again.</p> };
  if (!registry.answer?.found) return { title, help: <p>The national registry has nobody with the number {npi}. Please check it. {change}</p> };
  return { title: organization ? "Is this it?" : "Is this you?", help: <p>We filled this in from the national registry. Change whatever is out of date. {change}</p> };
}

/** What is on a list so far, each with a way to take it off, and the boxes for the next one. */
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
              hint: `Gaps are normal. Rules ask for a sentence about any that are longer than ${PLAN.longestUnexplainedGapMonths} months. If it was a job, add it above.`,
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
        <p className="mt-3 max-w-[60ch]">Together that is {shares}%. This is right if one of them owns part of another. If not, look at the numbers again.</p>
      )}
      {form}
    </>
  );
}
