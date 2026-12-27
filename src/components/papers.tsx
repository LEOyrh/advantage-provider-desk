// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { sendAllPapers, sendPaper } from "@/app/actions";
import { longDate } from "@/domain/dates";
import { lineName } from "@/domain/describe";
import { awaitedOn } from "@/domain/evaluate/requests";
import type { CaseFile } from "@/domain/types";
import type { Wanted } from "@/server/papers";
import { ActionForm } from "./action-form";

/**
 * The documents an applicant still has to send when the sample data has none prepared. The app creates each one, either
 * correct or with an error.
 */
export function PapersToSend({ file, wanted }: { file: CaseFile; wanted: Wanted[] }) {
  if (wanted.length === 0) return null;
  const caseId = file.record.id;
  return (
    <section aria-labelledby="papers" className="mt-8">
      <h2 id="papers">{wanted.length === 1 ? "One document to send" : `${wanted.length} documents to send`}</h2>
      <p className="mt-1 max-w-[62ch] text-soft">
        This prototype does not accept real documents. It creates a sample of each one with the name on your file, and AI reads it. You can also send one with an error to see how the app handles it.
      </p>
      {wanted.length > 1 && (
        <div className="mt-4">
          <ActionForm action={sendAllPapers} fields={{ caseId }} submit={`Send good copies of all ${wanted.length}`} busy="Sending and reading" />
        </div>
      )}
      <ul className="sheet mt-4 divide-y divide-line">
        {wanted.map(({ line, mistake, letter }) => {
          const { requirement, target } = line;
          const request = line.state === "ask_applicant" ? null : awaitedOn(file, line);
          const fields = { caseId, requirementId: requirement.id, target: target ?? "" };
          return (
            <li key={line.id} className="px-5 py-4 sm:px-6">
              <h3>{lineName(line)}</h3>
              <p className="mt-1 max-w-[62ch] text-soft">{request ? `${request.message} Please send it by ${longDate(request.dueOn)}.` : requirement.asks}</p>
              {letter && <p className="mt-1 max-w-[62ch] text-soft">{letter}</p>}
              <div className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-3">
                <ActionForm action={sendPaper} fields={{ ...fields, copy: "right" }} submit="Send a good copy" busy="Sending and reading" quiet={wanted.length > 1} />
                <ActionForm action={sendPaper} fields={{ ...fields, copy: "wrong" }} submit="Send one with an error" busy="Sending and reading" quiet />
              </div>
              <p className="mt-2 text-sm text-soft">The error: {mistake}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
