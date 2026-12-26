// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { Mark } from "@/components/mark";
import { Notice } from "@/components/notice";
import { REASON_NAMES, fullName, what } from "@/domain/describe";
import { CASES } from "@/seed/world";
import { readerOf } from "@/extraction/readers";
import recorded from "@/extraction/recorded.json";
import { findSession } from "@/server/session";
import { LIMITS } from "@/server/workspace";
import { openDemo } from "./actions";

export default async function Home({ searchParams }: PageProps<"/">) {
  const session = await findSession();
  const { busy } = await searchParams;
  return (
    <>
      <main className="mx-auto max-w-5xl px-5 pt-14 sm:pt-20">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-lg">
          <p className="font-bold">Advantage Provider Desk</p>
          <nav aria-label="Site" className="flex gap-5">
            <Link href="/docs">Docs</Link>
            <Link href="/apply">Apply to join</Link>
            <Link href="/sign-in">Sign in</Link>
          </nav>
        </div>
        <h1 className="mt-6 text-4xl sm:text-5xl">
          <span className="block">AI reads the documents,</span> <span className="block">official sources verify the data,</span> <span className="block">and people make the decisions.</span>
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg text-soft">
          Credentialing is how a health plan checks that a doctor or facility is qualified before its members get care there. This prototype shows how a small Medicare Advantage plan in Oklahoma could do that. Each provider has one file, where you can see what the documents say, what sources such as the state medical board say, and who reviewed each item. If an auditor asks later why a doctor was approved, the answer is in that file.
        </p>

        <div className="sheet mt-10 p-6 sm:p-8">
          <p className="text-soft">One item from the file of Alice Fenwick, a fictional family doctor</p>
          <h2 className="mt-1">State medical license</h2>
          <dl className="marks-large mt-7 grid gap-x-8 gap-y-7 md:grid-cols-3">
            {[
              { mark: <Mark kind="read" text="AI" says="Read by AI" />, name: "Read", says: "AI copied the expiry date, June 30, 2027, and saved the line of the license that shows it." },
              { mark: <Mark kind="checked" text="Dec 14" says="Verified on December 14" />, name: "Verified", says: "On December 14, the app checked the license with the Oklahoma medical board. The board’s record has the same expiry date." },
              { mark: <Mark kind="reviewed" text="NP" says="Reviewed by Nora Pell" />, name: "Reviewed", says: "Nora Pell, a coordinator at the plan, compared the license with the board’s record the next day and signed the review." },
            ].map((step) => (
              <div key={step.name}>
                <dt className="flex h-12 items-center gap-4 text-lg font-bold">
                  {step.mark} {step.name}
                </dt>
                <dd className="mt-2 max-w-[34ch]">{step.says}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 border-t border-line pt-5">
            <p className="max-w-[66ch]">
              When every item is complete, the medical director can approve the doctor for the plan&rsquo;s network. If there is a problem such as a reprimand, the plan&rsquo;s committee decides instead. Nora cannot approve or decline this file, because she worked on it and nobody should approve their own work.
            </p>
          </div>
        </div>

        <form action={openDemo} className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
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

        <h2 className="mt-16 text-2xl">Sample files</h2>
        <p className="mt-2 max-w-[66ch] text-soft">You can open all of these files in the demo.</p>
        <ul className="mt-4 border-t border-line">
          {CASES.map((c) => (
            <li key={c.id} className="grid gap-x-6 border-b border-line py-3 sm:grid-cols-[17rem_1fr]">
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

        <h2 className="mt-16 text-2xl">What is real and what is simulated</h2>
        <div className="mt-4 grid max-w-4xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <p>
            <strong>Real:</strong> The app applies the actual federal and Oklahoma rules and cites each one. The AI readings in the sample files are real too. An AI model, {readerOf(recorded.model).name}, read those documents, and the app shows what it copied from them. If you want to watch AI read a document live, open “Read a scan” in the demo. When you look up a provider yourself, the app searches the real national provider registry.
          </p>
          <p>
            <strong>Simulated:</strong> The plan is fictional, and so is every person, clinic and document in the sample files. The sample providers have invalid provider numbers (NPI), so the numbers cannot belong to anyone real. In these files, the results from every source are simulated, including the state boards, the federal lists and the registry.
          </p>
        </div>
        <p className="mt-6">
          <Link href="/docs">Read how it works and why it is built this way</Link>
        </p>
      </main>
      <Notice width="max-w-5xl" real />
    </>
  );
}
