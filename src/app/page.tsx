// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";
import { Mark } from "@/components/mark";
import { Notice } from "@/components/notice";
import { REASON_NAMES, fullName, what } from "@/domain/describe";
import { CASES } from "@/seed/world";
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
        <div className="flex items-baseline justify-between text-lg">
          <p className="font-bold">Advantage Provider Desk</p>
          <nav aria-label="Site" className="flex gap-5">
            <Link href="/docs">Docs</Link>
            <Link href="/apply">Apply to join</Link>
            <Link href="/sign-in">Sign in</Link>
          </nav>
        </div>
        <h1 className="mt-6 text-4xl sm:text-5xl">
          <span className="block">AI reads it.</span> <span className="block">The source confirms it.</span> <span className="block">A person signs for it.</span>
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg text-soft">
          A prototype for credentialing at a small Medicare Advantage plan in Oklahoma. Every fact in a provider&rsquo;s file shows where it came from and who
          stands behind it.
        </p>

        <div className="sheet mt-10 p-6 sm:p-8">
          <p className="text-soft">One line from Alice Fenwick&rsquo;s file</p>
          <h2 className="mt-1">State license, Riverside Family Clinic</h2>
          <dl className="marks-large mt-7 grid gap-x-8 gap-y-7 md:grid-cols-3">
            {[
              { mark: <Mark kind="read" text="AI" says="Read by AI" />, name: "Read", says: "AI copied “Expires June 30, 2027” from the license, and kept the exact words it came from." },
              { mark: <Mark kind="checked" text="Dec 14" says="Checked on December 14" />, name: "Checked", says: "The Oklahoma Medical Board said the same thing on December 14." },
              { mark: <Mark kind="reviewed" text="NP" says="Reviewed by Nora Pell" />, name: "Reviewed", says: "Nora Pell put the two side by side the next day and signed for it." },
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
              A missing mark is work left to do. A file with one missing cannot be approved, and nobody who worked on a file can be the one who decides it.
            </p>
          </div>
        </div>

        <form action={openDemo} className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <button className="btn px-6 py-3 text-lg">{session && !session.owned ? "Go back to your files" : "Open the demo"}</button>
          <button name="as" value="recruiter" className="btn btn-quiet px-6 py-3 text-lg">
            Invite a provider
          </button>
          <Link href="/apply" className="btn btn-quiet px-6 py-3 text-lg text-ink no-underline">
            Apply to join
          </Link>
          <p className="max-w-[46ch] text-soft">{busy === "today"
              ? `${LIMITS.fromOneAddressADay} fresh copies were opened from here today, and that is the most. You still have the last one.`
              : busy
                ? "Too many people are opening it right now. Wait a minute and try again."
                : "You get your own copy, so change anything you like."}</p>
        </form>

        <h2 className="mt-16 text-2xl">Seven files to try</h2>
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

        <h2 className="mt-16 text-2xl">What is real here</h2>
        <div className="mt-4 grid max-w-4xl gap-x-10 gap-y-4 sm:grid-cols-2">
          <p>
            <strong>Real:</strong> the federal and Oklahoma rules, each with its citation. The AI&rsquo;s readings, recorded from {recorded.model} on these documents, with
            its mistakes left in. The national registry of providers, when you look someone up. The database guards on who may decide and what may change.
          </p>
          <p>
            <strong>Made up:</strong> every person, clinic and document in the demo. Their NPI numbers fail the official check digit, so they cannot belong to anyone. The
            answers from boards and federal lists are simulated.
          </p>
        </div>
        <p className="mt-6">
          <Link href="/docs">Read how it works and why it is built this way</Link>
        </p>
      </main>
      <Notice width="max-w-5xl" />
    </>
  );
}
