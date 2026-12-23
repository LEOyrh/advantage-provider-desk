// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { BOXES, shareBox, type Known } from "@/domain/review";
import type { Db } from "@/db/client";
import type { CaseFile } from "@/domain/types";
import { startOf } from "@/server/carry";
import { againMark, reviewMark, type SigningReview } from "@/server/sign-review";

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
export async function signingReview(db: Db, ws: string, file: CaseFile, change: Change = {}) {
  const { known, before } = await startOf(db, ws, file);
  return signing(known, reviewMark(known, before), change);
}
/** What somebody sends who applies again. */
export async function signingAgain(db: Db, ws: string, file: CaseFile, change: Change = {}) {
  const { known, before } = await startOf(db, ws, file);
  return signing(known, againMark(known, before), change);
}
