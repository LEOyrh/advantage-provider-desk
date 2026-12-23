// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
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
  organization: { title: "I sign for an organization", who: `For a hospital, a clinic or an agency, in ${ORGANIZATION_STEPS.length} short parts`, other: "Apply for an organization instead" },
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
            <h2 className="px-6 pt-6 pb-3 sm:px-8">New for you</h2>
            <NoticeList notices={news} action={openNews} wide />
          </section>
        )}
        {sent.length > 0 && (
          <section className="sheet p-6 sm:p-8">
            <h2>What you sent</h2>
            <ul className="mt-3 divide-y divide-line">
              {sent.map((s) => (
                <li key={`${s.caseId} ${s.signedAt}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                  <span>
                    <strong>{s.about}</strong>, signed {s.organization && `by ${s.typedName} `}
                    {longDate(dayIn(new Date(s.signedAt)))}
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
              {done} of {steps.length} parts {about && `for ${about} `}are done. {next ? "You can go on where you stopped." : "All that is left is to look it over and sign."}
            </p>
          ) : (
            <p className="mt-3 max-w-[56ch] text-lg">
              It takes about ten minutes. We ask one thing at a time and save each answer, so you can stop at any point and come back.
            </p>
          )}
          {!account && (
            <ol className="mt-4 list-decimal space-y-1 pl-6">
              <li>Create an account. It keeps your answers, and nobody else can sign for you.</li>
              <li>Answer a few short parts. A clinician has {PERSON_STEPS.length} of them, and an organization {ORGANIZATION_STEPS.length}.</li>
              <li>Look it over and sign. Then the plan’s staff check it.</li>
            </ol>
          )}
          {invitedBy && <p className="mt-2 text-soft">{invitedBy} invited you, and sees how far you are. Never what you answer.</p>}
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
                    Have one? <Link href="/sign-in">Sign in</Link>
                  </span>
                </>
              )}
            </div>
          )}
          <div className="mt-8 bg-marker p-4">
            <p>
              <strong>This is a prototype, not a real plan.</strong> Nothing you send is used to credential anyone. Leave out anything private, or let us fill it in for a doctor or
              a hospital that does not exist.{done > 0 && " That replaces your answers."}
            </p>
            {account ? (
              <form action={fillIn} className="mt-3 flex flex-wrap gap-3">
                <button name="as" value="person" className="btn btn-quiet">
                  Use a made-up doctor
                </button>
                <button name="as" value="organization" className="btn btn-quiet">
                  Use a made-up hospital
                </button>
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
            <li>The NPI number, your own or that of the organization</li>
            <li>For yourself: where you worked in the last {PLAN.workHistoryYears} years, with the months</li>
            <li>For an organization: its places, and who owns {OWNER_FROM} percent or more</li>
          </ul>
          <p className="mt-2 text-soft">The license and other papers come later. We tell you which ones.</p>
        </div>
        <div>
          <h2>What we ask everyone</h2>
          <p className="mt-2 text-soft">
            Medicare rules make every plan ask clinicians about discipline, lost privileges, felonies and limits on their work. An organization is asked what Medicare asks when one enrolls. A yes does not
            decide anything by itself. People read what you wrote.
          </p>
        </div>
        <div>
          <h2>Does your hospital apply for you?</h2>
          <p className="mt-2 text-soft">
            If you only see patients in the hospital, it can list you on its roster and you need no application of your own. <Link href="/docs/product/organizations">Who needs one</Link>
          </p>
        </div>
      </aside>
    </div>
  );
}
