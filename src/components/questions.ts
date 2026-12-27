// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { StepId } from "@/domain/application";
import { FACILITY_QUESTIONS, QUESTIONS, type FacilityQuestion, type Question } from "@/domain/form";

/** The yes or no questions and their help texts, used by both the first application and the full review. */

export const HELD = "Answering yes does not automatically lead to a decline. A committee of clinicians reviews your explanation.";

interface Words {
  question: Question | FacilityQuestion;
  /** "Yes" sends the file to the committee, and the applicant is told this before answering. */
  held?: true;
  help?: string;
  /** The follow-up question after "Yes". */
  after?: { label: string; hint: string };
}

export const WORDS: Partial<Record<StepId, Words>> = {
  board: { question: "boardCertified", help: "Many good clinicians are not board certified. In Oklahoma, a plan cannot decline you only for that." },
  controlled: { question: "controlledDrugs", help: "If you do, we will ask you for your DEA certificate and your Oklahoma registration." },
  discipline: { question: "discipline", held: true, help: "We also check with the boards, so please include older cases.", after: { label: "What happened?", hint: "In one or two sentences, describe what it was, when, and which board was involved." } },
  privileges: { question: "privileges", held: true, after: { label: "What happened?", hint: "In one or two sentences, describe what it was, when, and where." } },
  felony: { question: "felony", held: true, after: { label: "What was it for?", hint: "In one or two sentences, describe what it was for, when, and in which state." } },
  limits: { question: "limits", help: "We ask so that you can get the support you need to work safely. Please do not include a diagnosis.", after: { label: "What do you need to work safely?", hint: "For example, no night shifts, or a stool in the exam room." } },
  drugs: { question: "drugs", held: true, after: { label: "What should the plan know?", hint: "For example, that you are in a treatment program." } },
  agencies: {
    question: "agencyAction",
    held: true,
    help: "Many hospitals have had a finding at some point.",
    after: { label: "What happened?", hint: "In one or two sentences, describe what it was, when, which agency was involved and how it was resolved." },
  },
  barred: { question: "barred", held: true, after: { label: "What happened?", hint: "In one or two sentences, describe who it was, what it was for, and when." } },
};

export const askedAs = (question: Question | FacilityQuestion) => [...QUESTIONS, ...FACILITY_QUESTIONS].find((q) => q.answer === question)!.text;
