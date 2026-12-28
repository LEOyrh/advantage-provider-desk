// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "@/domain/dates";
import { againStatement, type Known } from "@/domain/review";
import type { CaseDocument } from "@/domain/types";
import { Paper } from "./paper";
import { ReviewForm } from "./review-form";

export interface AgainProps {
  caseId: string;
  known: Known;
  /** The forms the applicant has signed so far, newest first. */
  before: CaseDocument[];
  today: string;
  signer: string;
  shown: string;
  password: string | null | "not asked";
}

export const SignedBefore = ({ forms }: { forms: CaseDocument[] }) =>
  forms.map((form) => (
    <details key={form.id} className="mt-4">
      <summary className="text-link">Read what you signed on {longDate(form.receivedOn)}</summary>
      <div className="mt-3">
        <Paper document={form} readings={[]} typed={false} />
      </div>
    </details>
  ));

/**
 * Lets a provider apply again after a decline or after leaving the network. They review their data, answer the
 * questions again and sign.
 */
export function ApplyAgain({ known, before, ...rest }: AgainProps) {
  const { says, agrees } = againStatement(known.subject.kind === "organization");
  return (
    <section aria-labelledby="again" className="sheet mt-6 p-6">
      <h2 id="again">Apply again</h2>
      <p className="mt-2 max-w-[62ch]">
        Your application and documents are copied, so you only answer the questions that may have changed. We check every source again. This is a new application, not an appeal, and it does not affect your right to appeal.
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
