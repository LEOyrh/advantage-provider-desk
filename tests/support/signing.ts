// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { BOXES, shareBox, type Known } from "@/domain/review";
import type { CaseFile } from "@/domain/types";
import { againMark, formOn } from "@/server/again";
import { knownOn, reviewMark, type SigningReview } from "@/server/sign-review";
import { evaluate } from "@/domain/evaluate";

/** The form of a full review or a second application, filled in the way a browser sends it: every box, and the shares as the plan has them. */
export const typedFor = (known: Known, change: Record<string, string> = {}): Record<string, string> => ({
  ...Object.fromEntries(BOXES.map((box) => [box, ""])),
  ...Object.fromEntries(["boardCertified", "controlledDrugs", "discipline", "privileges", "felony", "limits", "drugs", "agencyAction", "barred"].map((box) => [box, "no"])),
  ...(known.subject.kind === "organization" ? { officer: "Marian Oakes", officerTitle: "Administrator" } : {}),
  ...Object.fromEntries(known.owners.map((owner, i) => [shareBox(i), owner.share])),
  stillRight: "yes",
  ...change,
});

type Change = Partial<Omit<SigningReview, "typed">> & { typed?: Record<string, string> };
const signing = (known: Known, shown: string, { typed, ...change }: Change): SigningReview => {
  const all = typedFor(known, typed);
  return { typed: all, typedName: known.subject.kind === "organization" ? all.officer : known.subject.name, agreed: true, shown, ...change };
};

/** What a provider sends for the full review that is open. */
export const signingReview = (file: CaseFile, change: Change = {}) => signing(knownOn(file), reviewMark(knownOn(file)), change);
/** What somebody sends who applies again after this file. */
export const signingAgain = (file: CaseFile, change: Change = {}) => {
  const form = file.decision && formOn(evaluate(file, file.decision.decidedOn));
  return signing(knownOn(file), form ? againMark(knownOn(file), form) : "", change);
};
