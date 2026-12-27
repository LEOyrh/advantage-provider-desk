// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readPapers } from "@/app/actions";
import { longDate, monthName } from "@/domain/dates";
import { unread } from "@/domain/evaluate/readings";
import type { Line } from "@/domain/evaluate/line";
import { label, usable } from "@/domain/fields";
import type { CaseDocument, CaseFile } from "@/domain/types";
import { unreadPapers } from "@/server/papers";
import { ActionForm } from "../action-form";
import { Paper } from "../paper";

interface Props {
  file: CaseFile;
  line: Line;
  document: CaseDocument;
  /** This person is a coordinator, and the file is still open. */
  works: boolean;
  name: (id: string) => string;
}

/** What was read from one document, each value with the words it was taken from, and the document itself. */
export function FromDocument({ file, line, document, works, name }: Props) {
  const caseId = file.record.id;
  const readings = line.readings.filter((r) => r.documentId === document.id);
  const missing = unread(line, document);
  return (
    <div>
      <h3>From the document</h3>
      <p className="text-soft">
        {document.title}, received {longDate(document.receivedOn)}
      </p>
      {works && unreadPapers(file).includes(document) && (
        <div className="mt-3">
          <p className="mb-2 max-w-[62ch]">This document has not been read yet, because the AI did not respond when it was received.</p>
          <ActionForm action={readPapers} fields={{ caseId }} submit="Read with AI" busy="Reading" />
        </div>
      )}
      <table className="mt-3 w-full text-left">
        <thead className="sr-only">
          <tr>
            <th>Field</th>
            <th>Value</th>
            <th>Text in the document</th>
          </tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <tr key={r.id} className="align-baseline">
              <th scope="row" className="w-32 py-1 pr-3 font-normal text-soft first-letter:uppercase">
                {label(r.field)}
              </th>
              <td className={`py-1 pr-3 font-semibold ${usable(r) ? "" : "text-flag line-through"}`}>{pretty(r.value)}</td>
              <td className="py-1 text-sm">
                <q className={usable(r) ? "quoted" : ""}>{r.quote}</q>
                {r.readBy === "person" && (
                  <span className="ml-2 text-pen">{r.reader === caseId ? "Typed" : "Read"} by {name(r.reader)}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-3" open={missing.length > 0}>
        <summary className="text-pen">See the whole document</summary>
        <div className="mt-2">
          <Paper document={document} readings={readings.filter((r) => r.grounded)} typed={readings.some((r) => r.reader === caseId)} />
        </div>
      </details>
    </div>
  );
}

/** A date or a month in words, and "yes" with a capital letter. */
const pretty = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? longDate(value)
    : value.replace(/^(yes|no)$/, (word) => word[0].toUpperCase() + word.slice(1)).replace(/\b\d{4}-\d{2}\b/g, (month) => monthName(month));
