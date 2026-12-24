// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { NEEDS_COMMITTEE, PLAN, REQUIREMENTS, SOURCE_NAMES, type Requirement } from "@/domain/policy";
import type { Practitioner } from "@/domain/types";
import { COLUMN_HELP, STRENGTH_HELP } from "@/guide/texts";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Rules" };

const DOCTOR = { kind: "practitioner", profession: "MD" } as Practitioner;

export default async function RulesPage() {
  await getStaffSession();
  return (
    <>
      <h1>Rules</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        These tables are created from the list of rules that the app applies, so a change to a rule also appears here. &ldquo;Plan choice&rdquo; marks a rule that the plan set for itself.
      </p>

      <h2 className="mt-10">Roles of AI, sources and staff</h2>
      <div className="mt-3 grid max-w-5xl gap-x-10 gap-y-6 md:grid-cols-3">
        <Column title="AI reads">
          AI copies specific values from documents together with the exact text. It has no access to source results or Data Bank reports, and it cannot resolve an issue or recommend a decision.
        </Column>
        <Column title="Sources verify">
          Boards, registries and federal lists confirm most items, and a person confirms the others from the document. In this demo, the results from boards, registries and lists are simulated, apart from registry results for real NPI numbers. If a source does not respond, the item stays open. A name on a list is a possible match until a person compares the Social Security number.
        </Column>
        <Column title="People decide">
          Coordinators review each item and resolve issues. The medical director approves files that do not need the committee, and the committee decides on all the others. Only the committee can decline a provider.
        </Column>
      </div>

      <RuleTable title="For each practitioner" track="practitioner" />
      <RuleTable title="For each organization" track="organization" />

      <h2 className="mt-12">When a file goes to the committee</h2>
      <ul className="mt-3 max-w-[66ch] list-disc space-y-1 pl-5">
        {Object.values(NEEDS_COMMITTEE).map((why) => (
          <li key={why}>{why}</li>
        ))}
        <li>Every facility.</li>
        <li>Any new finding from monthly monitoring.</li>
        <li>Any issue a coordinator refers to the committee.</li>
      </ul>
      <p className="mt-3 max-w-[66ch]">
        These do not send a file to the committee: a missing document that was later received, a source that responded on a second try, or a name match with a different person. No one can approve a provider who is excluded or whose license is not in effect.
      </p>
      <p className="mt-3 max-w-[66ch]">
        Recredentialing is due every {PLAN.reviewMonths} months, or every {PLAN.closerReviewMonths} months if the medical director or the committee chooses the shorter period.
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

const age = (r: Requirement) => (r.maxAgeDays !== null ? `${r.maxAgeDays} days` : r.shape === "cover" ? "Active on the decision date" : "No time limit");

function RuleTable({ title, track }: { title: string; track: Requirement["track"] }) {
  return (
    <section className="mt-12">
      <h2>{title}</h2>
      <div className="sheet mt-3 overflow-x-auto">
        <table className="w-full min-w-[56rem] text-left">
          <thead className="border-b border-line text-soft">
            <tr>
              <th className="px-4 py-2 font-normal">Requirement</th>
              <th data-help={COLUMN_HELP.source} className="px-4 py-2 font-normal">
                Source
              </th>
              <th data-help={COLUMN_HELP.validFor} className="px-4 py-2 font-normal">
                Valid for
              </th>
              <th className="px-4 py-2 font-normal">Rule</th>
            </tr>
          </thead>
          <tbody>
            {REQUIREMENTS.filter((r) => r.track === track).map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0">
                <th scope="row" className="w-72 px-4 py-3 font-normal">
                  <strong>{r.title}</strong>
                  {r.per === "location" && <span className="text-soft"> for each location</span>}
                  <span className="block text-soft">{r.asks}</span>
                  {r.facilitiesOnly && <span className="block">Not for a medical group.</span>}
                  {r.only === "initial" && <span className="block">First application only.</span>}
                  {r.only === "recredentialing" && <span className="block">Recredentialing only.</span>}
                </th>
                <td className="w-52 px-4 py-3">{r.source ? (r.id === "license" ? "The state's licensing board" : r.id === "discipline" ? "Federation of State Medical Boards, or Nursys for nurses" : SOURCE_NAMES[r.source(DOCTOR, "OK")]) : "A person, from the document"}</td>
                <td className="w-40 px-4 py-3">
                  {age(r)}
                  {r.monthly && <span className="block text-soft">Checked every month after approval</span>}
                </td>
                <td className="px-4 py-3">
                  {r.rules.map((rule) => (
                    <p key={rule.text} className="mb-1 last:mb-0">
                      {rule.text}{" "}
                      <span className="text-soft">
                        {rule.cite} (<span data-help={STRENGTH_HELP[rule.strength]}>{rule.strength}</span>)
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
