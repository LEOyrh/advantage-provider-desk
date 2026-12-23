// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { CLOCK } from "@/domain/policy";
import { loadSigned } from "@/server/applications";
import { currentAccount } from "@/server/desk";
import { openFile } from "../../../actions";

export const metadata: Metadata = { title: "Sent" };

const time = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/Chicago" });

/** Every organization goes to the committee. */
const next = (organization: boolean, real: boolean) =>
  [
    ...(real ? [] : [[`${organization ? "Its" : "Your"} papers come next`, `${organization ? "The license of each place, the accreditation and the" : "Your license, the letter about your training and your"} insurance, for a start. The file shows all of them, and you can send them right away. Here they are made up.`] as const]),
    ["The plan checks what you wrote", `${organization ? "The state, Medicare" : "Licensing boards"} and federal lists have the last word. In this prototype their answers are made up, so nobody is asked about a real ${organization ? "one" : "person"}.`],
    ["It writes when something is missing", "You see what it needs, and by when."],
    ["People decide", `${organization ? "A" : "A medical director or a"} committee of clinicians, never software. The plan aims for ${CLOCK.decideClean} days once the file is complete.`],
  ] as const;

export default async function Sent({ params }: PageProps<"/apply/sent/[id]">) {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?note=ended");
  const { id } = await params;
  const signed = (await loadSigned(await getDb(), account.id)).find((s) => s.caseId === id);
  if (!signed) notFound();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
      <section className="sheet p-6 sm:p-8">
        <h1>Your application is in</h1>
        <p className="mt-3 text-lg">This is what happens next.</p>
        <ol className="mt-6 space-y-5">
          {next(signed.organization, signed.real).map(([what, how], i) => (
            <li key={what} className="flex gap-4">
              <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-bold">
                {i + 1}
              </span>
              <span>
                <strong className="block">{what}</strong>
                {how}
              </span>
            </li>
          ))}
        </ol>
        <form action={openFile} className="mt-8 flex flex-wrap gap-3 border-t border-line pt-6">
          <input type="hidden" name="application" value={signed.caseId} />
          <button name="as" value="applicant" className="btn px-6 py-2.5 text-lg">
            {signed.real ? "See" : "Send"} {signed.organization ? "its" : "your"} {signed.real ? "file" : "papers"}
          </button>
          <button name="as" value="plan" className="btn btn-quiet px-6 py-2.5 text-lg">
            See it from the plan&rsquo;s side
          </button>
        </form>
        <p className="mt-3 text-soft">Because this is a prototype, you can play both parts.</p>
      </section>
      <aside aria-label="Your receipt" className="sheet p-6">
        <h2>Your receipt</h2>
        <p aria-hidden className="mt-6 overflow-hidden font-signature text-5xl leading-tight text-pen">
          {signed.typedName}
        </p>
        <p className="border-t border-ink pt-2">
          Signed by {signed.typedName}
          {signed.organization && ` for ${signed.about}`}
          <span className="block text-soft">{time.format(new Date(signed.signedAt))}, US Central</span>
        </p>
        <p className="mt-5">
          <a href={`/apply/sent/${signed.caseId}/copy`} download className="btn btn-quiet inline-block text-ink no-underline">
            Download your copy
          </a>
        </p>
        <details className="mt-5">
          <summary className={signed.intact ? "text-pen" : "font-semibold text-flag"}>{signed.intact ? "It is still exactly what you signed" : "This is no longer what you signed"}</summary>
          <p className="mt-2 text-soft">
            When you signed, we made a fingerprint of the form, the statement, your name and the time. Opening this page made it again and compared the two.
          </p>
          <p className="mt-1 font-mono text-sm break-all text-soft">{signed.hash}</p>
        </details>
      </aside>
    </div>
  );
}
