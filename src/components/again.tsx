// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "@/domain/dates";
import { againStatement, type Known } from "@/domain/review";
import type { CaseDocument } from "@/domain/types";
import { Paper } from "./paper";
import { ReviewForm } from "./review-form";

export interface AgainProps {
  caseId: string;
  known: Known;
  /** What they signed so far, newest first. */
  before: CaseDocument[];
  today: string;
  signer: string;
  shown: string;
  password: string | null | "not asked";
}

/** Each form they have signed so far, to open and read. */
export const SignedBefore = ({ forms }: { forms: CaseDocument[] }) =>
  forms.map((form) => (
    <details key={form.id} className="mt-4">
      <summary className="text-pen">Read what you signed on {longDate(form.receivedOn)}</summary>
      <div className="mt-3">
        <Paper document={form} readings={[]} typed={false} />
      </div>
    </details>
  ));

/** After a no, or after the end of their place in the network. They read what they sent, answer the questions again and sign. */
export function ApplyAgain({ known, before, ...rest }: AgainProps) {
  const { says, agrees } = againStatement(known.subject.kind === "organization");
  return (
    <section aria-labelledby="again" className="sheet mt-6 p-6">
      <h2 id="again">Apply again</h2>
      <p className="mt-2 max-w-[62ch]">
        Your application and your papers come along, so you only answer the questions that can have a new answer. We ask every source again. This is a new application and not an
        appeal, so your right to appeal stays as it is.
      </p>
      <div className="mt-6 max-w-[66ch]">
        <ReviewForm
          {...rest}
          known={known}
          says={says}
          agrees={agrees}
          before={<SignedBefore forms={before} />}
          again
        />
      </div>
    </section>
  );
}
