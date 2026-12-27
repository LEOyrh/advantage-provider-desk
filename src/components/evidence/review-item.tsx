// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { review } from "@/app/actions";
import type { Line } from "@/domain/evaluate/line";
import type { CaseFile, Person } from "@/domain/types";
import { ActionForm } from "../action-form";
import { AskColleague } from "../remedy";

/** The last step for an item. A coordinator compares the document with the source and signs, or asks a colleague. */
export function ReviewItem({ file, line, people, person }: { file: CaseFile; line: Line; people: Person[]; person: Person }) {
  return (
    <div>
      <h3>Do these match?</h3>
      <p className="mt-1 mb-3 max-w-[62ch]">{question(line)}</p>
      <ActionForm
        action={review}
        fields={{ caseId: file.record.id, lineId: line.id, fingerprint: line.fingerprint }}
        submit="Mark as reviewed"
        busy="Signing"
      />
      <details className="mt-4">
        <summary className="text-pen">Not sure? Ask a colleague</summary>
        <div className="mt-3">
          <AskColleague file={file} line={line} people={people} person={person} />
        </div>
      </details>
    </div>
  );
}

function question(line: Line): string {
  if (line.documents.length > 0 && line.source) return "Compare the document with the source. Your name is recorded as the reviewer of this item.";
  if (line.documents.length > 0) return "This item has no outside source. Compare the values above with the document.";
  return "Review the source result and confirm that it is about this provider.";
}
