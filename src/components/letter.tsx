// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "@/components/link";
import { useEffect, useState, type ReactNode } from "react";
import { acceptInvitation, openInvitation, type Opened } from "@/app/(apply)/actions";
import { withLetters } from "@/domain/invitation";
import { PLAN } from "@/domain/policy";
import { ActionForm } from "./action-form";
import { useCodeInLink } from "./code-in-link";

/**
 * The page for an invitation link. Only the browser can read the code after the # in the address, so it requests the
 * invitation.
 */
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

/** `opened` is null when the request failed. */
export function Letter({ code, opened }: { code: string; opened: Opened | null }) {
  if (!opened) {
    return (
      <Short title="Your invitation could not be opened">
        <p className="mt-3">There may be a connection problem. Reload this page in a minute.</p>
      </Short>
    );
  }
  if (opened.state === "gone") {
    return (
      <Short title="This link is no longer valid">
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
          Someone has started an application with it. If that was you, <Link href="/sign-in">sign in</Link> to continue. If not, ask {opened.from} for a new link.
        </p>
      </Short>
    );
  }
  if (opened.state === "yours") {
    return opened.sent ? (
      <Short title="You have sent your application">
        <p className="mt-6">
          <Link href="/apply" className="btn inline-block px-6 py-3 text-lg text-white no-underline">
            View its status
          </Link>
        </p>
      </Short>
    ) : (
      <Short title="You have already started">
        <div className="mt-6">
          <Start code={code} words="Continue" />
        </div>
      </Short>
    );
  }
  const { letter } = opened;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <article className="sheet p-6 sm:p-10">
        <p className="mb-6 rounded-lg bg-marker p-4">
          <strong>This is a prototype, not a real plan,</strong> so nothing you submit is used for credentialing. Please do not enter private information.
        </p>
        <h1 className="text-4xl">You are invited to join our network</h1>
        <p className="mt-5 max-w-[56ch] text-lg">
          {letter.name}, this is your invitation to apply. The application should take about ten minutes. Each answer is saved, so you can stop at any point and return later.
        </p>
        <h2 className="mt-8">Information we already have</h2>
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
        <p className="mt-2 text-soft">This comes from the public national registry. You can change it in the next step.</p>
        <p aria-hidden className="writes mt-8 overflow-hidden font-signature text-5xl leading-tight text-pen">
          {letter.from}
        </p>
        <p className="text-soft">{letter.from}, provider recruiting</p>
        <div className="mt-8">
          <Start code={code} words="Start my application" />
        </div>
      </article>
      <aside className="space-y-6 lg:pt-2">
        <div>
          <h2>What you will need</h2>
          <p className="mt-2">Your work history for the last {PLAN.workHistoryYears} years, with months. We will ask for your license and other documents later.</p>
        </div>
        <div>
          <h2>Privacy</h2>
          <p className="mt-2 text-soft">
            {letter.from} can see your progress but not your answers. The credentialing team receives your answers only after you sign.
          </p>
        </div>
        <div>
          <h2>Not you?</h2>
          <p className="mt-2 text-soft">Close this page. No application is started until you select the button.</p>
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
