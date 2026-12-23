// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { applyAgain } from "@/app/actions";
import { againStatement } from "@/domain/application";
import type { CaseDocument } from "@/domain/types";
import { SignForm } from "./apply-form";
import { Paper } from "./paper";

export interface AgainProps {
  caseId: string;
  organization: boolean;
  /** The application they sent, as they signed it. */
  form: CaseDocument;
  signer: string;
  shown: string;
  password: string | null | "not asked";
}

/** After a no, or after the end of their place in the network. They read what they sent, say what is new, and sign. */
export function ApplyAgain({ caseId, organization, form, signer, shown, password }: AgainProps) {
  const statement = againStatement(organization);
  return (
    <section aria-labelledby="again" className="sheet mt-6 p-6">
      <h2 id="again">Apply again</h2>
      <p className="mt-2 max-w-[62ch]">
        You do not have to fill anything in twice. Your application and your papers come along, and every source is asked again. This is a new application and not an appeal, so
        your right to appeal stays as it is.
      </p>
      <details className="mt-4">
        <summary className="text-pen">Read the application you sent</summary>
        <div className="mt-3">
          <Paper document={form} readings={[]} typed={false} />
        </div>
      </details>
      <div className="mt-5 max-w-[62ch]">
        <SignForm action={applyAgain} shown={shown} agrees={statement.agrees} signer={signer} password={password}>
          <input type="hidden" name="caseId" value={caseId} />
          <div>
            <label className="label" htmlFor="changed">
              What has changed since then, if anything
            </label>
            <textarea id="changed" name="changed" rows={3} maxLength={1000} className="field" />
          </div>
          <p>{statement.says}</p>
        </SignForm>
      </div>
    </section>
  );
}
