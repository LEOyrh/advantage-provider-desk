// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { StepId } from "@/domain/application";
import { FACILITY_QUESTIONS, QUESTIONS, type FacilityQuestion, type Question } from "@/domain/form";

/** The yes and no questions, with what to say around them. The first application and the full review both ask them. */

export const HELD = "A yes does not decide anything by itself. A committee of clinicians reads what you write.";

interface Words {
  question: Question | FacilityQuestion;
  /** A yes goes to the committee, and people should know that before they answer. */
  held?: true;
  help?: string;
  /** What to ask after a yes. */
  after?: { label: string; hint: string };
}

export const WORDS: Partial<Record<StepId, Words>> = {
  board: { question: "boardCertified", help: "Many good clinicians are not. In Oklahoma a plan may not turn you down for that alone." },
  controlled: { question: "controlledDrugs", help: "If you do, we will ask you for your DEA certificate and your Oklahoma registration." },
  discipline: { question: "discipline", held: true, help: "A plan asks the boards too, so an old case is better told here.", after: { label: "What happened?", hint: "One or two sentences. What it was, when, and which board." } },
  privileges: { question: "privileges", held: true, after: { label: "What happened?", hint: "One or two sentences. What it was, when, and where." } },
  felony: { question: "felony", held: true, after: { label: "What was it for?", hint: "One or two sentences. What it was for, when, and in which state." } },
  limits: { question: "limits", help: "We ask so that you can get what you need. Please do not write a diagnosis.", after: { label: "What do you need to work safely?", hint: "For example, no night shifts, or a stool in the exam room." } },
  drugs: { question: "drugs", held: true, after: { label: "What should the plan know?", hint: "For example, that you are in a treatment program." } },
  agencies: {
    question: "agencyAction",
    held: true,
    help: "Most hospitals have had a finding at some time.",
    after: { label: "What happened?", hint: "One or two sentences. What it was, when, which agency, and how it ended." },
  },
  barred: { question: "barred", held: true, after: { label: "What happened?", hint: "One or two sentences. Who it was, for what, and when." } },
};

export const askedAs = (question: Question | FacilityQuestion) => [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => q.answer === question)!.text;
