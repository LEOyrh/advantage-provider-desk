// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { ActionForm } from "@/components/action-form";
import { NoticeList } from "@/components/notices";
import { getDb } from "@/db/client";
import { ORGANIZATION_STEPS, OWNER_FROM, PERSON_STEPS, aboutWhom, isDone, openStep, stepsFor, type Applicant } from "@/domain/application";
import { dayIn, longDate } from "@/domain/dates";
import { PLAN } from "@/domain/policy";
import { loadDraft, loadSigned } from "@/server/applications";
import { RULES } from "@/server/auth";
import { currentAccount } from "@/server/desk";
import { findTakenUp } from "@/server/invitations";
import { loadNews } from "@/server/notices";
import { currentInvitation } from "@/server/session";
import { tryOut } from "../../(account)/actions";
import { acceptInvitation, openNews, startAs, useMadeUp as fillIn } from "../actions";

export const metadata: Metadata = { title: "Apply" };

/** Who can apply here. */
const WHO: Record<Applicant, { title: string; who: string; other: string }> = {
  person: { title: "I am a doctor or a nurse practitioner", who: `For yourself, in ${PERSON_STEPS.length} short parts`, other: "Apply for yourself instead" },
  organization: { title: "I am applying for an organization", who: `For a hospital, a clinic or an agency, in ${ORGANIZATION_STEPS.length} short parts`, other: "Apply for an organization instead" },
};

export default async function Apply() {
  const account = await currentAccount();
  const db = account && (await getDb());
  const [draft, sent, news] = db ? await Promise.all([loadDraft(db, account.id), loadSigned(db, account.id), loadNews(db, account.id)]) : [null, [], []];
  const today = dayIn(new Date());
  const applicant = draft?.answers.applicant ?? "person";
  const other = applicant === "person" ? "organization" : "person";
  const steps = stepsFor({ applicant });
  const done = draft?.started ? steps.filter((step) => isDone(step.id, draft.answers, today)).length : 0;
  const about = draft ? aboutWhom(draft.answers).name : "";
  const next = draft && openStep(draft.answers, today);
  const invited = await currentInvitation();
  const invitedBy = db && applicant === "person" && draft?.answers.npi ? (await findTakenUp(db, account.id, draft.answers.npi))?.from : undefined;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-8">
        {news.length > 0 && (
          <section className="sheet overflow-hidden">
            <h2 className="px-6 pt-6 pb-3 sm:px-8">New updates</h2>
            <NoticeList notices={news} action={openNews} wide />
          </section>
        )}
        {sent.length > 0 && (
          <section className="sheet p-6 sm:p-8">
            <h2>Submitted applications</h2>
            <ul className="mt-3 divide-y divide-line">
              {sent.map((s) => (
                <li key={`${s.caseId} ${s.signedAt}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                  <span>
                    <strong>{s.about}</strong>, signed {s.organization && `by ${s.typedName} `}
                    {longDate(dayIn(new Date(s.signedAt)))}
                  </span>
                  <Link href={`/apply/sent/${s.caseId}`}>View status</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {invited && account && (
          <section className="sheet p-6 sm:p-8">
            <h1>{invited.letter.from} invited you</h1>
            <p className="mt-3 mb-6 max-w-[56ch] text-lg">Your name, NPI number and specialty are already filled in. The rest should take about ten minutes, and each answer is saved.</p>
            <ActionForm action={acceptInvitation} fields={{ code: invited.code }} submit="Start my application" busy="One moment" />
          </section>
        )}
        <section className="sheet p-6 sm:p-8">
          <h1 className={invited && account ? "text-2xl" : undefined}>{done > 0 ? "Welcome back" : invited && account ? "Or start without the invitation" : sent.length > 0 ? "Submit another application" : "Join the plan’s network"}</h1>
          {done > 0 ? (
            <p className="mt-3 text-lg">
              {done} of {steps.length} parts {about && `for ${about} `}are done. {next ? "You can continue where you stopped." : "The only steps left are to review it and sign."}
            </p>
          ) : (
            <p className="mt-3 max-w-[56ch] text-lg">
              The application should take about ten minutes. With an account, each answer is saved, so you can stop at any point and return later.
            </p>
          )}
          {!account && (
            <ol className="mt-4 list-decimal space-y-1 pl-6">
              <li>Create an account so that only you can sign your application.</li>
              <li>Complete the short parts. A practitioner has {PERSON_STEPS.length} and an organization has {ORGANIZATION_STEPS.length}.</li>
              <li>Review and sign. The plan’s staff then review your application.</li>
            </ol>
          )}
          {invitedBy && <p className="mt-2 text-soft">{invitedBy} invited you and can see your progress but not your answers.</p>}
          {account && done === 0 ? (
            <form action={startAs} className="mt-6 grid gap-4 sm:grid-cols-2">
              {(["person", "organization"] as const).map((as) => (
                <button key={as} name="as" value={as} className="btn btn-quiet px-5 py-4 text-left">
                  <strong className="block text-lg">{WHO[as].title}</strong>
                  <span className="block font-normal text-soft">{WHO[as].who}</span>
                </button>
              ))}
            </form>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              {account ? (
                <>
                  <Link href={next ? `/apply/${next}` : "/apply/check"} className={invited ? "btn btn-quiet px-6 py-3 text-lg text-ink no-underline" : "btn px-6 py-3 text-lg text-white no-underline"}>
                    Continue
                  </Link>
                  <form action={startAs}>
                    <button name="as" value={other} className="text-pen underline underline-offset-[0.18em]">
                      {WHO[other].other}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link href="/sign-up" className="btn px-6 py-3 text-lg text-white no-underline">
                    Create an account
                  </Link>
                  <span>
                    Already have an account? <Link href="/sign-in">Sign in</Link>
                  </span>
                </>
              )}
            </div>
          )}
          <div className="mt-8 bg-marker p-4">
            <p>
              <strong>This is a prototype, not a real plan,</strong> so nothing you submit is used for credentialing. Please do not enter private information. You can also fill in the form with a sample doctor or hospital.{done > 0 && " That replaces your answers."}
            </p>
            {account ? (
              <form action={fillIn} className="mt-3 flex flex-wrap gap-3">
                <button name="as" value="person" className="btn btn-quiet">
                  Use a sample doctor
                </button>
                <button name="as" value="organization" className="btn btn-quiet">
                  Use a sample hospital
                </button>
              </form>
            ) : (
              <div className="mt-3">
                <ActionForm action={tryOut} fields={{}} submit="Look around without an account" busy="One moment" quiet />
                <p className="mt-2">You can fill in the application without an email address or a password. It closes after a day, or after {RULES.idleMinutes} minutes of inactivity.</p>
              </div>
            )}
          </div>
        </section>
      </div>
      <aside className="space-y-6 lg:pt-2">
        <div>
          <h2>What you will need</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Your NPI number or the organization’s NPI number</li>
            <li>If you apply for yourself, your work history for the last {PLAN.workHistoryYears} years, including the months</li>
            <li>If you apply for an organization, its locations and everyone who owns {OWNER_FROM} percent or more</li>
          </ul>
          <p className="mt-2 text-soft">Later we will tell you which documents we need, such as the license. This prototype does not accept real documents, so you will use samples.</p>
        </div>
        <div>
          <h2>What we ask everyone</h2>
          <p className="mt-2 text-soft">
            Medicare rules require every plan to ask practitioners about discipline, lost privileges, felonies and limits on their work. Organizations answer the same questions that Medicare asks when they enroll. Answering yes does not automatically lead to a decline, because a committee of clinicians reviews your explanation.
          </p>
        </div>
        <div>
          <h2>Does your hospital apply for you?</h2>
          <p className="mt-2 text-soft">
            If you only see patients in the hospital, the hospital can list you on its roster and you do not need your own application. <Link href="/docs/product/organizations">Who needs their own application</Link>
          </p>
        </div>
      </aside>
    </div>
  );
}
