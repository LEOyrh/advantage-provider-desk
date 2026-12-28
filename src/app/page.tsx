// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { BrandMark } from "@/components/brand";
import { Mark } from "@/components/mark";
import { Notice } from "@/components/notice";
import { highlight } from "@/components/paper";
import { REASON_NAMES, fullName, what } from "@/domain/describe";
import { Thread } from "@/motion/thread";
import { CASES } from "@/seed/world";
import { readerOf } from "@/extraction/readers";
import recorded from "@/extraction/recorded.json";
import { findSession } from "@/server/session";
import { LIMITS } from "@/server/workspace";
import { openDemo } from "./actions";

/** The sample license on the first card, and the line that AI copied the expiry date from. */
const LICENSE = CASES.find(({ id }) => id === "fenwick")!.papers.find(({ kind }) => kind === "license")!;
const EXPIRES = /^Expires.+$/m.exec(LICENSE.body)![0];

export default async function Home({ searchParams }: PageProps<"/">) {
  const session = await findSession();
  const { busy } = await searchParams;
  return (
    <>
      <main>
        <div className="hero night pt-5 pb-16 sm:pb-20">
          <div className="mx-auto max-w-6xl px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
              <p className="flex items-center gap-2.5 font-head text-lg font-bold tracking-tight">
                <BrandMark /> Advantage Provider Desk
              </p>
              <nav aria-label="Site" className="flex gap-5 font-head text-[0.9375rem] [&>a]:text-ink [&>a]:no-underline [&>a:hover]:underline">
                <Link href="/docs">Docs</Link>
                <Link href="/apply">Apply to join</Link>
                <Link href="/sign-in">Sign in</Link>
              </nav>
            </div>
            <h1 className="mt-14 text-4xl sm:mt-20 sm:text-[3.5rem] sm:leading-[1.05]">
              <span className="block">AI reads the documents,</span> <span className="block">official sources verify the data,</span> <span className="block">and people make the decisions.</span>
            </h1>
            <p className="mt-6 max-w-[62ch] text-lg text-soft">
              Credentialing is how a health plan checks that a doctor or facility is qualified before its members get care there. This prototype shows how a small Medicare Advantage plan in Oklahoma could do that. Each provider has one file, where you can see what the documents say, what sources such as the state medical board say, and who reviewed each item. If an auditor asks later why a doctor was approved, the answer is in that file.
            </p>
            <form action={openDemo} className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
              <button className="btn px-6 py-3 text-lg">{session && !session.owned ? "Return to your workspace" : "Open the demo"}</button>
              <button name="as" value="recruiter" className="btn btn-quiet px-6 py-3 text-lg">
                Invite a provider
              </button>
              <Link href="/apply" className="btn btn-quiet px-6 py-3 text-lg text-ink no-underline">
                Apply to join
              </Link>
              <p className="max-w-[46ch] text-soft">{busy === "today"
                  ? `${LIMITS.fromOneAddressADay} demo copies were opened from your location today, which is the daily limit. You can still use your last one.`
                  : busy
                    ? "The demo is busy right now. Please try again in a minute."
                    : "You get your own copy of the demo, so your changes do not affect anyone else. “Invite a provider” shows how the plan invites a doctor or facility, and “Apply to join” opens the application that they fill in."}</p>
            </form>

            <Thread className="glass mt-14 grid gap-x-12 gap-y-8 p-6 sm:p-9 lg:grid-cols-[19rem_minmax(0,1fr)]">
              <div aria-hidden className="leaf self-center">
                {highlight(LICENSE.body, [EXPIRES]).map((part, i) =>
                  part.quoted ? (
                    <mark key={i} data-knot className="quoted inline-block">
                      {part.text}
                    </mark>
                  ) : (
                    part.text
                  ),
                )}
              </div>
              <div>
                <p className="text-soft">One item from the file of Alice Fenwick, a fictional family doctor</p>
                <h2 className="mt-1 text-2xl">State medical license</h2>
                <dl className="marks-large mt-7 grid gap-x-8 gap-y-7 md:grid-cols-3">
                  {[
                    { mark: <Mark kind="read" text="AI" says="Read by AI" />, name: "Read", says: "AI copied the expiry date, June 30, 2027, and saved the line of the license that shows it." },
                    { mark: <Mark kind="checked" text="Dec 14" says="Verified on December 14" />, name: "Verified", says: "On December 14, the app checked the license with the Oklahoma medical board. The board’s record has the same expiry date." },
                    { mark: <Mark kind="reviewed" text="NP" says="Reviewed by Nora Pell" />, name: "Reviewed", says: "Nora Pell, a coordinator at the plan, compared the license with the board’s record the next day and signed the review." },
                  ].map((step) => (
                    <div key={step.name}>
                      <dt className="font-head text-lg font-semibold">
                        <span className="flex h-12 items-center">
                          <span data-knot className="inline-flex">
                            {step.mark}
                          </span>
                        </span>
                        <span className="mt-2 block">{step.name}</span>
                      </dt>
                      <dd className="mt-1 max-w-[34ch] text-soft">{step.says}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-8 max-w-[70ch] border-t border-line pt-5">
                  When every item is complete, the medical director can approve the doctor for the plan&rsquo;s network. If there is a problem such as a reprimand, the plan&rsquo;s committee decides instead. Nora cannot approve or decline this file, because she worked on it and nobody should approve their own work.
                </p>
              </div>
            </Thread>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-5">
          <h2 className="mt-16 text-3xl">Sample files</h2>
          <p className="mt-2 max-w-[66ch] text-soft">You can open all of these files in the demo.</p>
          <ul className="sheet mt-5 overflow-hidden">
            {CASES.map((c) => (
              <li key={c.id} className="grid gap-x-6 border-b border-line px-5 py-3.5 transition-colors last:border-0 hover:bg-ground/70 sm:grid-cols-[17rem_1fr]">
                <span>
                  <strong>{fullName(c.subject)}</strong>
                  <span className="block text-soft">
                    {what(c.subject)}
                    {c.reason !== "initial" && `, ${REASON_NAMES[c.reason].toLowerCase()}`}
                  </span>
                </span>
                <span className="self-center">{c.shows}</span>
              </li>
            ))}
          </ul>

          <h2 className="mt-16 text-3xl">What is real and what is simulated</h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-2 [&>p]:p-6">
            <p className="sheet">
              <strong>Real:</strong> The app applies the actual federal and Oklahoma rules and cites each one. The AI readings in the sample files are real too. An AI model, {readerOf(recorded.model).name}, read those documents, and the app shows what it copied from them. If you want to watch AI read a document live, open “Read a scan” in the demo. When you look up a provider yourself, the app searches the real national provider registry.
            </p>
            <p className="sheet">
              <strong>Simulated:</strong> The plan is fictional, and so is every person, clinic and document in the sample files. The sample providers have invalid provider numbers (NPI), so the numbers cannot belong to anyone real. In these files, the results from every source are simulated, including the state boards, the federal lists and the registry.
            </p>
          </div>
          <p className="mt-6">
            <Link href="/docs">Read how it works and why it is built this way</Link>
          </p>
        </div>
      </main>
      <Notice width="max-w-6xl" real />
    </>
  );
}
