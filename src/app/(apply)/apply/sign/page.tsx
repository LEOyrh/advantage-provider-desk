// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { SignForm } from "@/components/apply-form";
import { getDb } from "@/db/client";
import { dayIn } from "@/domain/dates";
import { aboutWhom, openStep, printed, statementFor } from "@/domain/application";
import { loadDraft, shownMark } from "@/server/applications";
import { trialPassword } from "@/server/accounts";
import { currentAccount, getDesk } from "@/server/desk";
import { signApplication } from "../../actions";

export const metadata: Metadata = { title: "Sign" };

export default async function Sign() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  const { answers, started } = await loadDraft(await getDb(), account.id);
  if (!started) redirect("/apply");
  if (openStep(answers, dayIn(new Date()))) redirect("/apply/check");
  const statement = statementFor(answers);
  const { name, signer } = aboutWhom(answers);
  const page = <div className="px-4 py-4 font-mono text-[0.8125rem] leading-relaxed break-words whitespace-pre-wrap">{printed(answers, null)}</div>;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-8">
      <section className="sheet p-6 sm:p-8">
        <h1>Sign {answers.applicant === "organization" ? `for ${name}` : "your application"}</h1>
        <div className="mt-6">
          <SignForm action={signApplication} shown={shownMark(answers)} agrees={statement.agrees} signer={signer} password={trialPassword((await getDesk()).secret, account)}>
            <p className="border-l-4 border-ink pl-4">{statement.says}</p>
          </SignForm>
        </div>
        <p className="mt-6 border-t border-line pt-5 text-soft">
          Need to make changes? <Link href="/apply/check">Go back to your answers</Link>. Nothing is submitted until you sign.
        </p>
      </section>
      <aside aria-label="The form you are signing">
        <details className="sheet lg:hidden">
          <summary className="px-4 py-3 font-semibold">Read the form you are signing</summary>
          <div className="border-t border-line">{page}</div>
        </details>
        <div className="sheet hidden lg:block">
          <h2 className="border-b-2 border-ink px-4 py-3">The form you are signing</h2>
          {page}
        </div>
      </aside>
    </div>
  );
}
