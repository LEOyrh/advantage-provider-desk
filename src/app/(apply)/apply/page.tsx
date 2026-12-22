// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { NoticeList } from "@/components/notices";
import { getDb } from "@/db/client";
import { STEPS, isDone, openStep } from "@/domain/application";
import { dayIn, longDate } from "@/domain/dates";
import { PLAN } from "@/domain/policy";
import { loadDraft, loadSigned } from "@/server/applications";
import { RULES } from "@/server/auth";
import { currentAccount } from "@/server/desk";
import { findTakenUp } from "@/server/invitations";
import { loadNews } from "@/server/notices";
import { currentInvitation } from "@/server/session";
import { tryOut } from "../../(account)/actions";
import { acceptInvitation, openNews, useMadeUpDoctor as fillInMadeUpDoctor } from "../actions";

export const metadata: Metadata = { title: "Apply" };

export default async function Apply() {
  const account = await currentAccount();
  const db = account && (await getDb());
  const [draft, sent, news] = db ? await Promise.all([loadDraft(db, account.id), loadSigned(db, account.id), loadNews(db, account.id)]) : [null, [], []];
  const today = dayIn(new Date());
  const done = draft?.started ? STEPS.filter((step) => isDone(step.id, draft.answers, today)).length : 0;
  const next = draft && openStep(draft.answers, today);
  const invited = await currentInvitation();
  const invitedBy = db && draft?.answers.npi ? (await findTakenUp(db, account.id, draft.answers.npi))?.from : undefined;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-8">
        {news.length > 0 && (
          <section className="sheet overflow-hidden">
            <h2 className="px-6 pt-6 pb-3 sm:px-8">New for you</h2>
            <NoticeList notices={news} action={openNews} wide />
          </section>
        )}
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
        {invited && account && (
          <section className="sheet p-6 sm:p-8">
            <h1>{invited.letter.from} invited you</h1>
            <p className="mt-3 mb-6 max-w-[56ch] text-lg">Your name, NPI number and specialty are filled in already. The rest takes about ten minutes, and each answer is saved.</p>
            <ActionForm action={acceptInvitation} fields={{ code: invited.code }} submit="Start my application" busy="One moment" />
          </section>
        )}
        <section className="sheet p-6 sm:p-8">
          <h1 className={invited && account ? "text-2xl" : undefined}>{done > 0 ? "Welcome back" : invited && account ? "Or start without the invitation" : sent.length > 0 ? "Send another" : "Join the plan’s network"}</h1>
          {done > 0 ? (
            <p className="mt-3 text-lg">
              {done} of {STEPS.length} parts are done. {next ? "You can go on where you stopped." : "All that is left is to look it over and sign."}
            </p>
          ) : (
            <p className="mt-3 max-w-[56ch] text-lg">
              It takes about ten minutes. We ask one thing at a time and save each answer, so you can stop at any point and come back.
            </p>
          )}
          {!account && (
            <ol className="mt-4 list-decimal space-y-1 pl-6">
              <li>Create an account. It keeps your answers, and nobody else can sign for you.</li>
              <li>Answer {STEPS.length} short parts about your license, your work and your record.</li>
              <li>Look it over and sign. Then the plan’s staff check it.</li>
            </ol>
          )}
          {invitedBy && <p className="mt-2 text-soft">{invitedBy} invited you, and sees how far you are. Never what you answer.</p>}
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            {account ? (
              <Link href={next ? `/apply/${next}` : "/apply/check"} className={invited ? "btn btn-quiet px-6 py-3 text-lg text-ink no-underline" : "btn px-6 py-3 text-lg text-white no-underline"}>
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
              <div className="mt-3">
                <ActionForm action={tryOut} fields={{}} submit="Look around without an account" busy="One moment" quiet />
                <p className="mt-2">No email and no password. It closes after a day, or when you are away for {RULES.idleMinutes} minutes.</p>
              </div>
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
