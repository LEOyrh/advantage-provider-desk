// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { OWNER_FROM } from "@/domain/application";
import { PLAN } from "@/domain/policy";

/** Shown beside the form: what to have ready, what every applicant is asked, and who doesn't need to apply. */
export function BeforeYouApply() {
  return (
    <aside className="space-y-6 lg:pt-2">
      <div>
        <h2>What you will need</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Your NPI number or the organization’s NPI number</li>
          <li>If you apply for yourself, your work history for the last {PLAN.workHistoryYears} years, including the months</li>
          <li>If you apply for an organization, its locations and everyone who owns {OWNER_FROM} percent or more</li>
        </ul>
        <p className="mt-2 text-soft">
          Later we will tell you which documents we need, such as the license. This prototype does not accept real documents, so you will
          use samples.
        </p>
      </div>
      <div>
        <h2>What we ask everyone</h2>
        <p className="mt-2 text-soft">
          Medicare rules require every plan to ask practitioners about discipline, lost privileges, felonies and limits on their work.
          Organizations answer the same questions that Medicare asks when they enroll. Answering yes does not automatically lead to a
          decline, because a committee of clinicians reviews your explanation.
        </p>
      </div>
      <div>
        <h2>Does your hospital apply for you?</h2>
        <p className="mt-2 text-soft">
          If you only see patients in the hospital, the hospital can list you on its roster and you do not need your own
          application. <Link href="/docs/product/organizations">Who needs their own application</Link>
        </p>
      </div>
    </aside>
  );
}
