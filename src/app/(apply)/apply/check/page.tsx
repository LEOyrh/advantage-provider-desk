// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { AllAnswers } from "@/components/answers";
import { getDb } from "@/db/client";
import { dayIn } from "@/domain/dates";
import { STEPS, aboutWhom, openStep } from "@/domain/application";
import { loadDraft } from "@/server/applications";
import { currentAccount } from "@/server/desk";

export const metadata: Metadata = { title: "Check your answers" };

export default async function Check() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  const { answers, started } = await loadDraft(await getDb(), account.id);
  if (!started) redirect("/apply");
  const today = dayIn(new Date());
  const open = openStep(answers, today);
  return (
    <div className="mx-auto max-w-3xl">
      <section className="sheet p-6 sm:p-8">
        <h1>Check your answers</h1>
        <p className="mt-3 text-soft">These are all the answers you gave{answers.applicant === "organization" && aboutWhom(answers).name && ` about ${aboutWhom(answers).name}`}, and only these will be submitted. Correct anything that is wrong.</p>
        <AllAnswers answers={answers} today={today} />
        <div className="border-t-2 border-teal pt-6">
          {open ? (
            <>
              <p className="mb-4">This part is not complete: {STEPS.find((s) => s.id === open)!.title}.</p>
              <Link href={`/apply/${open}`} className="btn inline-block px-6 py-2.5 text-lg text-white no-underline">
                Complete this part
              </Link>
            </>
          ) : (
            <Link href="/apply/sign" className="btn inline-block px-6 py-2.5 text-lg text-white no-underline">
              Everything is correct, continue to sign
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
