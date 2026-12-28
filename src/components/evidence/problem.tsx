// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "@/domain/dates";
import { OUTCOME_NAMES } from "@/domain/describe";
import type { Finding } from "@/domain/evaluate/line";

/** One issue on an item. Only people who may open a Data Bank result can read why its issue was resolved. */
export function Problem({ finding, name, reads }: { finding: Finding; name: (id: string) => string; reads: boolean }) {
  const { resolution } = finding;
  return (
    <div className={resolution ? "" : "border-l-4 border-l-flag"}>
      <h3 className={resolution ? "" : "text-flag"}>{finding.title}</h3>
      <p className="mt-1 max-w-[66ch]">{finding.detail}</p>
      {resolution && (
        <p className="mt-2 max-w-[66ch] border-l-4 border-pen pl-3">
          <strong>{OUTCOME_NAMES[resolution.outcome]}.</strong> {reads ? resolution.reason : "The reason is visible only to people who can open this result."}
          {resolution.identityCheck && ` ${resolution.identityCheck}`}
          <span className="block text-pen">
            {name(resolution.resolvedBy)}, {longDate(resolution.resolvedOn)}
          </span>
        </p>
      )}
    </div>
  );
}
