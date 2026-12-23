// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { NEEDS_COMMITTEE, PLAN, REQUIREMENTS, SOURCE_NAMES, type Requirement } from "@/domain/policy";
import type { Practitioner } from "@/domain/types";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Rules" };

const DOCTOR = { kind: "practitioner", profession: "MD" } as Practitioner;

export default async function RulesPage() {
  await getStaffSession();
  return (
    <>
      <h1>Rules</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        The two tables are printed from the same list the system applies, so they cannot drift from what it does. &ldquo;Plan choice&rdquo; marks a rule the plan set
        for itself.
      </p>

      <h2 className="mt-10">Who does what</h2>
      <div className="mt-3 grid max-w-5xl gap-x-10 gap-y-6 md:grid-cols-3">
        <Column title="AI reads">
          It copies named values out of documents, with the exact words. It never sees a source&rsquo;s answer or a Data Bank result, it never settles a problem, and
          it never recommends a decision.
        </Column>
        <Column title="Sources confirm">
          Boards, registries and federal lists answer for themselves. No answer is not a pass. A name on a list is only a possible match until a person compares the
          Social Security number.
        </Column>
        <Column title="People decide">
          Coordinators review each line and settle problems. The medical director signs clean files. The committee decides everything else, and is the only one that
          can decline.
        </Column>
      </div>

      <RuleTable title="For each practitioner" track="practitioner" />
      <RuleTable title="For each organization" track="organization" />

      <h2 className="mt-12">What sends a file to the committee</h2>
      <ul className="mt-3 max-w-[66ch] list-disc space-y-1 pl-5">
        {Object.values(NEEDS_COMMITTEE).map((why) => (
          <li key={why}>{why}</li>
        ))}
        <li>Every facility.</li>
        <li>Anything the monthly check finds.</li>
        <li>Anything a coordinator would rather not settle alone.</li>
      </ul>
      <p className="mt-3 max-w-[66ch]">
        A missing paper that arrives, a source that answers on the second try, or a name match that turns out to be someone else keeps a file clean. A person who is
        excluded, or whose license is not in effect, cannot be approved by anyone. Full reviews happen every {PLAN.reviewMonths} months, or every {PLAN.closerReviewMonths} when
        the committee wants a closer look.
      </p>
    </>
  );
}

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t-2 border-ink pt-2">
      <h3>{title}</h3>
      <p className="mt-1">{children}</p>
    </div>
  );
}

const age = (r: Requirement) => (r.maxAgeDays !== null ? `${r.maxAgeDays} days` : r.shape === "cover" ? "In force on the day" : "Any age, it does not change");

function RuleTable({ title, track }: { title: string; track: Requirement["track"] }) {
  return (
    <section className="mt-12">
      <h2>{title}</h2>
      <div className="sheet mt-3 overflow-x-auto">
        <table className="w-full min-w-[56rem] text-left">
          <thead className="border-b border-line text-soft">
            <tr>
              <th className="px-4 py-2 font-normal">What we need</th>
              <th className="px-4 py-2 font-normal">Who confirms it</th>
              <th className="px-4 py-2 font-normal">Proof can be this old</th>
              <th className="px-4 py-2 font-normal">Why</th>
            </tr>
          </thead>
          <tbody>
            {REQUIREMENTS.filter((r) => r.track === track).map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0">
                <th scope="row" className="w-72 px-4 py-3 font-normal">
                  <strong>{r.title}</strong>
                  {(r.per === "location" || r.per === "owner") && <span className="text-soft"> for each {r.per}</span>}
                  <span className="block text-soft">{r.asks}</span>
                  {r.facilitiesOnly && <span className="block">Not for a medical group.</span>}
                  {r.only === "initial" && <span className="block">First application only.</span>}
                  {r.only === "recredentialing" && <span className="block">Three-year review only.</span>}
                </th>
                <td className="w-52 px-4 py-3">{r.source ? (r.id === "license" ? "The state's licensing board" : r.id === "discipline" ? "Federation of State Medical Boards, or Nursys for nurses" : SOURCE_NAMES[r.source(DOCTOR, "OK")]) : "A person, from the document"}</td>
                <td className="w-40 px-4 py-3">
                  {age(r)}
                  {r.monthly && <span className="block text-soft">Asked again every month after approval</span>}
                </td>
                <td className="px-4 py-3">
                  {r.rules.map((rule) => (
                    <p key={rule.text} className="mb-1 last:mb-0">
                      {rule.text}{" "}
                      <span className="text-soft">
                        {rule.cite} ({rule.strength})
                      </span>
                    </p>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
