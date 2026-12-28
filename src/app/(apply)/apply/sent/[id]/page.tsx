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

/** The next steps. Organizations are always decided by the committee. */
const next = (organization: boolean, real: boolean) =>
  [
    ...(real ? [] : [[`${organization ? "Its" : "Your"} documents are the next step`, `${organization ? "Start with the license of each location, the accreditation and the" : "Start with your license, the letter about your training and your"} insurance. Your file lists every document we need, and you can send them right away. This demo uses sample documents.`] as const]),
    ["The plan verifies your information", `${organization ? "The state, Medicare" : "Licensing boards"} and federal lists are checked. In this prototype their results are simulated, so no real ${organization ? "one" : "person"} is looked up.`],
    ["The plan contacts you if anything is missing", "You will see what is needed and the due date."],
    ["People make the decision", `${organization ? "A" : "A medical director or a"} committee of clinicians makes the decision, and AI does not take part in it. The plan aims to decide within ${CLOCK.decideClean} days after the file is complete.`],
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
        <h1>Your application was submitted</h1>
        <p className="mt-3 text-lg">These are the next steps.</p>
        <ol className="mt-6 space-y-5">
          {next(signed.organization, signed.real).map(([what, how], i) => (
            <li key={what} className="flex gap-4">
              <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-teal font-head font-bold">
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
            {signed.real ? "See" : "Send"} {signed.organization ? "its" : "your"} {signed.real ? "file" : "documents"}
          </button>
          <button name="as" value="plan" className="btn btn-quiet px-6 py-2.5 text-lg">
            View it as plan staff
          </button>
        </form>
        <p className="mt-3 text-soft">In this prototype, you can use both the applicant view and the staff view.</p>
      </section>
      <aside aria-label="Your receipt" className="sheet p-6">
        <h2>Your receipt</h2>
        <p aria-hidden className="writes mt-6 overflow-hidden font-signature text-5xl leading-tight text-pen">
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
          <summary className={signed.intact ? "text-link" : "font-semibold text-flag"}>{signed.intact ? "It has not changed since you signed" : "It has changed since you signed"}</summary>
          <p className="mt-2 text-soft">
            When you signed, the app calculated a fingerprint from the form, the statement, your name and the time. When you opened this page, it was calculated again and compared with the original.
          </p>
          <p className="mt-1 font-mono text-sm break-all text-soft">{signed.hash}</p>
        </details>
      </aside>
    </div>
  );
}
