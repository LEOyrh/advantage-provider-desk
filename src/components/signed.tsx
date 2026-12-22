import { addDays, longDate } from "@/domain/dates";
import { GROUNDS_NAMES } from "@/domain/describe";
import { CLOCK } from "@/domain/policy";
import type { CaseRecord, Decision, Person } from "@/domain/types";

/** A decision after it was signed, and the notice that follows. */
export function SignedDecision({ decision, people, record }: { decision: Decision; people: Person[]; record: CaseRecord }) {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const approved = decision.outcome === "approved";
  // Taking someone out of the network carries more rights than turning down an application (42 CFR 422.202).
  const removed = record.reason !== "initial";
  return (
    <section className="sheet mt-6 max-w-3xl p-6">
      <h2>{approved ? "Approved" : removed ? "Removed from the network" : "Declined"}</h2>
      <p className="mt-2 max-w-[66ch]">{decision.reason}</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {decision.route === "committee" && (
          <Fact term="Committee vote">
            {decision.votesFor} for, {decision.votesAgainst} against. No conflicts of interest.
          </Fact>
        )}
        {decision.grounds && <Fact term="Rests on">{GROUNDS_NAMES[decision.grounds]}</Fact>}
        {decision.fairnessReviewer && <Fact term="Checked for discrimination by">{name(decision.fairnessReviewer)}</Fact>}
        {approved ? (
          <Fact term="Next full review">In {decision.reviewInMonths} months. Lists and boards are checked every month until then.</Fact>
        ) : (
          <Fact term="Written notice">
            Due to {record.subject.name} by {longDate(addDays(decision.decidedOn, CLOCK.denialNotice))}. It gives the reason and{" "}
            {removed ? "the right to a hearing, where most of the panel are peers." : "how to appeal."}
          </Fact>
        )}
        <Fact term="Fingerprint of the evidence">{decision.evidenceHash}</Fact>
      </dl>
      <p className="mt-5 font-signature text-5xl leading-none text-pen" aria-hidden>
        {name(decision.decidedBy).replace(/^Dr\. /, "")}
      </p>
      <p className="mt-1 border-t border-ink pt-1">
        Signed by {name(decision.decidedBy)}, {longDate(decision.decidedOn)}
      </p>
    </section>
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
