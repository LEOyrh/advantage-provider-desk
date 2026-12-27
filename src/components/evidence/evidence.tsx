// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import type { AuditEvent } from "@/db/load";
import { longDate } from "@/domain/dates";
import { LINE_STATES, lineName } from "@/domain/describe";
import type { Line } from "@/domain/evaluate/line";
import type { CaseFile, Person } from "@/domain/types";
import { REVIEWERS, describeHowResolved, resolutionSteps } from "@/domain/remedy";
import { Paper } from "../paper";
import { nameIn } from "../people";
import { Questions, Remedy, Story } from "../remedy";
import { RuleText } from "../rule-text";
import { FromDocument } from "./from-document";
import { FromSource } from "./from-source";
import { Problem } from "./problem";
import { ReviewItem } from "./review-item";

interface Props {
  file: CaseFile;
  line: Line;
  people: Person[];
  person: Person;
  open: boolean;
  events: AuditEvent[];
  next: { id: string; name: string } | null;
}

/** Everything behind one line: the problem if there is one and the ways to fix it, the applicant's side, the source's side, and the signature. */
export function Evidence({ file, line, people, person, open, events, next }: Props) {
  const name = nameIn(people);
  const works = open && person.role === "coordinator";
  const caseId = file.record.id;
  const { requirement } = line;
  const failed = open && resolutionSteps(file, line, name).length > 0;
  return (
    <section aria-labelledby="line-title" data-guide="evidence" className="sheet">
      <header className="border-b border-line px-5 py-4">
        <h2 id="line-title">{lineName(line)}</h2>
        <p className="mt-1 max-w-[62ch] text-soft">{requirement.asks}</p>
        <details className="mt-2">
          <summary className="text-pen">Source of this rule</summary>
          <ul className="mt-2 space-y-2">
            {requirement.rules.map((rule) => (
              <li key={rule.text} className="max-w-[62ch]">
                <RuleText rule={rule} />
              </li>
            ))}
          </ul>
        </details>
      </header>

      <div className="divide-y divide-line [&>*]:px-5 [&>*]:py-4">
        {line.findings.map((finding) => (
          <Problem
            key={finding.fingerprint}
            finding={finding}
            name={name}
            reads={!requirement.restricted || REVIEWERS.includes(person.role)}
          />
        ))}
        {!line.needed && (
          <p className="max-w-[62ch] text-soft">
            The provider reported that they no longer need this. The item is still listed because of what the source showed.
          </p>
        )}
        <Questions file={file} line={line} person={person} open={open} name={name} />
        {failed && <Remedy file={file} line={line} people={people} person={person} works={works} name={name} />}
        {(failed || describeHowResolved(file, line, name).length > 0) && <Story line={line} events={events} name={name} />}

        {line.letters.map((letter) => (
          <div key={letter.id}>
            <h3>{letter.title}</h3>
            <p className="mb-2 text-soft">
              Received {longDate(letter.receivedOn)}. This is the applicant&rsquo;s statement and does not count as verification.
            </p>
            <Paper document={letter} readings={[]} typed={false} />
          </div>
        ))}

        {line.documents.map((document) => (
          <FromDocument key={document.id} file={file} line={line} document={document} works={works} name={name} />
        ))}

        {line.source && (
          <FromSource caseId={caseId} line={line} source={line.source} person={person} mayCheck={works && !failed} name={name} />
        )}

        {line.review && (
          <p>
            Reviewed by <strong className="text-pen">{name(line.review.reviewedBy)}</strong> on {longDate(line.review.reviewedOn)}.
          </p>
        )}
        {works && line.state === "review" && <ReviewItem file={file} line={line} people={people} person={person} />}
        {next && (
          <p>
            Next:{" "}
            <Link href={`/cases/${caseId}?line=${encodeURIComponent(next.id)}`} scroll={false} className="font-bold">
              {next.name}
            </Link>
          </p>
        )}
        {!works && open && line.state !== "done" && person.role !== "coordinator" && (
          <p className="text-soft">Current status: {LINE_STATES[line.state].toLowerCase()}.</p>
        )}
      </div>
    </section>
  );
}
