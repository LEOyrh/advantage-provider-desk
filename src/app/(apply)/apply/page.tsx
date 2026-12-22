// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { STEPS, isDone, openStep } from "@/domain/application";
import { longDate } from "@/domain/dates";
import { PLAN } from "@/domain/policy";
import { dayIn, loadDraft, loadSigned } from "@/server/applications";
import { currentAccount } from "@/server/desk";
import { useMadeUpDoctor as fillInMadeUpDoctor } from "../actions";

export const metadata: Metadata = { title: "Apply" };

export default async function Apply() {
  const account = await currentAccount();
  const db = account && (await getDb());
  const [draft, sent] = db ? await Promise.all([loadDraft(db, account.id), loadSigned(db, account.id)]) : [null, []];
  const today = dayIn(new Date());
  const done = draft?.started ? STEPS.filter((step) => isDone(step.id, draft.answers, today)).length : 0;
  const next = draft && openStep(draft.answers, today);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-8">
        {sent.length > 0 && (
          <section className="sheet p-6 sm:p-8">
            <h2>What you sent</h2>
            <ul className="mt-3 divide-y divide-line">
              {sent.map((s) => (
                <li key={s.caseId} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                  <span>
                    <strong>{s.typedName}</strong>, signed {longDate(dayIn(new Date(s.signedAt)))}
                  </span>
                  <Link href={`/apply/sent/${s.caseId}`}>See where it stands</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="sheet p-6 sm:p-8">
          <h1>{done > 0 ? "Welcome back" : sent.length > 0 ? "Send another" : "Join the plan’s network"}</h1>
          {done > 0 ? (
            <p className="mt-3 text-lg">
              {done} of {STEPS.length} parts are done. {next ? "You can go on where you stopped." : "All that is left is to look it over and sign."}
            </p>
          ) : (
            <p className="mt-3 max-w-[56ch] text-lg">
              It takes about ten minutes. We ask one thing at a time and save each answer, so you can stop at any point and come back.
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            {account ? (
              <Link href={next ? `/apply/${next}` : "/apply/check"} className="btn px-6 py-3 text-lg text-white no-underline">
                {done > 0 ? "Continue" : "Start"}
              </Link>
            ) : (
              <>
                <Link href="/sign-up" className="btn px-6 py-3 text-lg text-white no-underline">
                  Create an account
                </Link>
                <span>
                  Have one? <Link href="/sign-in">Sign in</Link>
                </span>
              </>
            )}
          </div>
          <div className="mt-8 bg-marker p-4">
            <p>
              <strong>This is a prototype, not a real plan.</strong> Nothing you send is used to credential anyone. Leave out anything private, or let us fill it in for a doctor who
              does not exist.
            </p>
            {account ? (
              <form action={fillInMadeUpDoctor} className="mt-3">
                <button className="btn btn-quiet">{done > 0 ? "Replace my answers with a made-up doctor" : "Use a made-up doctor"}</button>
              </form>
            ) : (
              <p className="mt-2">You can choose that once you are signed in.</p>
            )}
          </div>
        </section>
      </div>
      <aside className="space-y-6 lg:pt-2">
        <div>
          <h2>What to have at hand</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Your NPI number</li>
            <li>Where you worked in the last {PLAN.workHistoryYears} years, with the months</li>
          </ul>
          <p className="mt-2 text-soft">Your license and other papers come later. We tell you which ones.</p>
        </div>
        <div>
          <h2>What we ask everyone</h2>
          <p className="mt-2 text-soft">
            Medicare rules make every plan ask about discipline, lost privileges, felonies and limits on your work. A yes does not decide anything by itself. People read what you wrote.
          </p>
        </div>
        <div>
          <h2>Who this is for</h2>
          <p className="mt-2 text-soft">One doctor or nurse practitioner. The form for hospitals and other facilities is not built yet.</p>
        </div>
      </aside>
    </div>
  );
}
