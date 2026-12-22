// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { acceptInvitation, openInvitation, type Opened } from "@/app/(apply)/actions";
import { withLetters } from "@/domain/invitation";
import { PLAN } from "@/domain/policy";
import { ActionForm } from "./action-form";
import { useCodeInLink } from "./code-in-link";

/** The invitation somebody opens. Only their browser knows the code in the address, so it asks for the letter itself. */
export function OpenLetter() {
  const code = useCodeInLink();
  const [answer, setAnswer] = useState<{ to: string; opened: Opened | null } | null>(null);
  useEffect(() => {
    if (code === null) return;
    let left = false;
    const show = (opened: Opened | null) => {
      if (!left) setAnswer({ to: code, opened });
    };
    openInvitation(code).then(show, () => show(null));
    return () => {
      left = true;
    };
  }, [code]);
  if (code === null || answer?.to !== code) {
    return (
      <Short title="Opening your invitation">
        <noscript>
          <p className="mt-3">This page needs JavaScript, which is turned off in your browser.</p>
        </noscript>
      </Short>
    );
  }
  return <Letter code={code} opened={answer.opened} />;
}

/** `opened` is null when the site did not answer. */
export function Letter({ code, opened }: { code: string; opened: Opened | null }) {
  if (!opened) {
    return (
      <Short title="Your invitation did not open">
        <p className="mt-3">The connection may be down. Load this page again in a minute.</p>
      </Short>
    );
  }
  if (opened.state === "gone") {
    return (
      <Short title="This link does not work any more">
        <p className="mt-3">It may have been replaced by a newer one. Ask the person who sent it.</p>
        <p className="mt-4">
          You can also <Link href="/apply">apply without an invitation</Link>.
        </p>
      </Short>
    );
  }
  if (opened.state === "used") {
    return (
      <Short title="This invitation is in use">
        <p className="mt-3">
          Somebody has started an application with it. If that was you, <Link href="/sign-in">sign in</Link> to go on. If not, ask {opened.from} for a new link.
        </p>
      </Short>
    );
  }
  if (opened.state === "yours") {
    return opened.sent ? (
      <Short title="You have sent your application">
        <p className="mt-6">
          <Link href="/apply" className="btn inline-block px-6 py-3 text-lg text-white no-underline">
            See where it stands
          </Link>
        </p>
      </Short>
    ) : (
      <Short title="You have started already">
        <div className="mt-6">
          <Start code={code} words="Go on" />
        </div>
      </Short>
    );
  }
  const { letter } = opened;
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
        <div className="mt-8">
          <Start code={code} words="Start my application" />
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

const Start = ({ code, words }: { code: string; words: string }) => (
  <div className="[&_.btn]:px-6 [&_.btn]:py-3 [&_.btn]:text-lg">
    <ActionForm action={acceptInvitation} fields={{ code }} submit={words} busy="One moment" />
  </div>
);

const Short = ({ title, children }: { title: string; children?: ReactNode }) => (
  <section className="sheet max-w-2xl p-6 sm:p-8">
    <h1>{title}</h1>
    {children}
  </section>
);
