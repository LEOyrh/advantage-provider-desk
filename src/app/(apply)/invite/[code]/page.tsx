// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { getDb } from "@/db/client";
import { withLetters } from "@/domain/invitation";
import { PLAN } from "@/domain/policy";
import { currentAccount } from "@/server/desk";
import { findByCode, type Letter } from "@/server/invitations";
import { acceptInvitation } from "../../actions";

/** The address holds the code, so no search engine may keep it. Other sites never see it: next.config.ts has the rule. */
export const metadata: Metadata = { title: "Your invitation", robots: { index: false, follow: false } };

export default async function Invite({ params }: PageProps<"/invite/[code]">) {
  const { code } = await params;
  const letter = await findByCode(await getDb(), code);
  if (!letter) {
    return (
      <Short title="This link does not work any more">
        <p className="mt-3">It may have been replaced by a newer one. Ask the person who sent it.</p>
        <p className="mt-4">
          You can also <Link href="/apply">apply without an invitation</Link>.
        </p>
      </Short>
    );
  }
  if (letter.startedAt) return started(letter);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <article className="sheet p-6 sm:p-10">
        <p className="mb-6 bg-marker p-4">
          <strong>This is a prototype, not a real plan.</strong> Nothing you send is used to credential anyone. Leave out anything private.
        </p>
        <h1 className="text-4xl">We would like you in our network</h1>
        <p className="mt-5 max-w-[56ch] text-lg">
          {letter.name}, this is your invitation to apply. It takes about ten minutes. We ask one thing at a time and save each answer, so you can stop at any point and come back.
        </p>
        <h2 className="mt-8">We have already filled this in</h2>
        <dl className="mt-3 max-w-md divide-y divide-line border-y border-line">
          {[
            ["Name", withLetters(letter)],
            ["NPI number", letter.npi],
            ["Specialty", letter.specialty],
            ["City", letter.city],
          ].map(
            ([label, value]) =>
              value && (
                <div key={label} className="flex justify-between gap-6 py-2">
                  <dt className="text-soft">{label}</dt>
                  <dd className="text-right font-semibold">{value}</dd>
                </div>
              ),
          )}
        </dl>
        <p className="mt-2 text-soft">It comes from the public national registry. You can change it in the next step.</p>
        <p aria-hidden className="mt-8 overflow-hidden font-signature text-5xl leading-tight text-pen">
          {letter.from}
        </p>
        <p className="text-soft">{letter.from}, provider recruiting</p>
        <div className="mt-8 [&_.btn]:px-6 [&_.btn]:py-3 [&_.btn]:text-lg">
          <ActionForm action={acceptInvitation} fields={{ code }} submit="Start my application" busy="One moment" />
        </div>
      </article>
      <aside className="space-y-6 lg:pt-2">
        <div>
          <h2>What to have at hand</h2>
          <p className="mt-2">Where you worked in the last {PLAN.workHistoryYears} years, with the months. Your license and other papers come later.</p>
        </div>
        <div>
          <h2>Who sees what</h2>
          <p className="mt-2 text-soft">
            {letter.from} sees how far you are, and never what you answer. Your answers go to the credentialing team when you sign, and not before.
          </p>
        </div>
        <div>
          <h2>Not you?</h2>
          <p className="mt-2 text-soft">Then close this page. Nothing starts until you press the button.</p>
        </div>
      </aside>
    </div>
  );
}

async function started(letter: Letter) {
  const account = await currentAccount();
  if (letter.accountId === null || letter.accountId !== account?.id) {
    return (
      <Short title="This invitation is in use">
        <p className="mt-3">
          Somebody has started an application with it. If that was you, <Link href="/sign-in">sign in</Link> to go on. If not, tell {letter.from}.
        </p>
      </Short>
    );
  }
  return (
    <Short title={letter.sentAt ? "You have sent your application" : "You have started already"}>
      <p className="mt-6">
        <Link href="/apply" className="btn inline-block px-6 py-3 text-lg text-white no-underline">
          {letter.sentAt ? "See where it stands" : "Go on"}
        </Link>
      </p>
    </Short>
  );
}

const Short = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="sheet max-w-2xl p-6 sm:p-8">
    <h1>{title}</h1>
    {children}
  </section>
);
