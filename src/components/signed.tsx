// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import type { Change } from "@/db/load";
import { addDays, longDate } from "@/domain/dates";
import { GROUNDS_NAMES } from "@/domain/describe";
import { keyOf } from "@/domain/feed";
import { CLOCK } from "@/domain/policy";
import type { CaseRecord, Decision, Person, ProposedDecline } from "@/domain/types";
import { ClaimsState, inDirectory } from "./feed";

interface Props {
  decision: Decision;
  /** What the committee chair signed and the second reviewer confirmed. Null on an approval, and on declines from before the second reviewer had to sign. */
  confirmed: ProposedDecline | null;
  people: Person[];
  record: CaseRecord;
  intact: boolean;
  /** What the directory and claims were told because of it, newest first. */
  told: Change[];
}

/** A decision after it was signed, the notice that follows, and who else knows of it by now. */
export function SignedDecision({ decision, confirmed, people, record, intact, told }: Props) {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const approved = decision.outcome === "approved";
  // Taking someone out of the network carries more rights than turning down an application (42 CFR 422.202).
  const removed = record.reason !== "initial";
  return (
    <section data-guide="decision" className="sheet mt-6 max-w-3xl p-6">
      <h2>{approved ? "Approved" : removed ? "Removed from the network" : "Declined"}</h2>
      <p className="mt-2 max-w-[66ch]">{decision.reason}</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {decision.route === "committee" && (
          <Fact term="Committee vote">
            {decision.votesFor} for, {decision.votesAgainst} against. No conflicts of interest.
          </Fact>
        )}
        {decision.grounds && <Fact term="Reason category">{GROUNDS_NAMES[decision.grounds]}</Fact>}
        {decision.fairnessReviewer && !confirmed && (
          <Fact term="Second reviewer named by the chair">{name(decision.fairnessReviewer)}. Their own signature was not required when this decision was made.</Fact>
        )}
        {approved ? (
          <Fact term="Next recredentialing">
            {record.reason === "monitoring" ? `On the date it was already due, or in ${decision.reviewInMonths} months if that is sooner.` : `In ${decision.reviewInMonths} months.`} Lists and
            boards are checked every month until then.
          </Fact>
        ) : (
          <Fact term="Written notice">
            Due to {record.subject.name} by {longDate(addDays(decision.decidedOn, CLOCK.denialNotice))}. It gives the reason and{" "}
            {removed ? "the right to a hearing, where most of the panel are peers." : "how to appeal."}
          </Fact>
        )}
      </dl>
      {told.length > 0 && <Heard told={told} />}
      <details className="mt-4">
        <summary className={intact ? "text-pen" : "font-semibold text-flag"}>
          {intact ? "The evidence has not changed since it was signed" : "The evidence has changed since it was signed"}
        </summary>
        <p className="mt-2 max-w-[66ch]">
          The app saved a copy of all the evidence when this decision was signed and calculated this fingerprint from it. When you opened this page, the app calculated the fingerprint again and compared every document, value, result and review with the saved copy. The rules were the version of {longDate(decision.evidence.rules)}.
        </p>
        <p className="mt-1 break-all font-mono text-sm text-soft">{decision.evidenceHash}</p>
      </details>
      <Signature name={name(decision.decidedBy)}>
        Signed by {name(decision.decidedBy)}, {longDate(confirmed?.on ?? decision.decidedOn)}
      </Signature>
      {confirmed && (
        <Signature name={name(confirmed.reviewer)}>
          Reviewed for discrimination and confirmed by {name(confirmed.reviewer)}, {longDate(decision.decidedOn)}
        </Signature>
      )}
    </section>
  );
}

function Signature({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <p className="mt-5 font-signature text-5xl leading-none text-pen" aria-hidden>
        {name.replace(/^Dr\. /, "")}
      </p>
      <p className="mt-1 border-t border-ink pt-1">{children}</p>
    </>
  );
}

/** The last word on each provider and place. A file that waited for weeks can have told both systems more than once. */
function Heard({ told }: { told: Change[] }) {
  const last = [...new Map(told.toReversed().map((change) => [keyOf(change.entry), change])).values()];
  return (
    <div className="mt-4 border-t border-line pt-4">
      <h3>Updates after this decision</h3>
      <ul className="mt-2 space-y-2">
        {last.map((change) => (
          <li key={change.id}>
            <span className="font-semibold">
              {change.entry.name}, {change.entry.place.name}.
            </span>{" "}
            {inDirectory(change.entry)}. <ClaimsState change={change} />
          </li>
        ))}
      </ul>
      <p className="mt-2">
        <Link href="/feed">Directory and claims</Link>
      </p>
    </div>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-soft">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
