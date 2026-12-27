// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { Fragment } from "react";
import Link from "@/components/link";
import { longDate } from "@/domain/dates";
import { reasonOf } from "@/domain/describe";
import type { otherFiles } from "@/server/again";

/** Links to the other files about the same provider, with how each of them ended. */
export function OtherFiles({ others }: { others: Awaited<ReturnType<typeof otherFiles>> }) {
  return (
    <p className="mt-2">
      Other files for this provider:{" "}
      {others.map((one, i) => (
        <Fragment key={one.id}>
          {i > 0 && ", "}
          <Link href={`/cases/${one.id}`}>
            {reasonOf(one).toLowerCase()} of {longDate(one.receivedOn)}
          </Link>{" "}
          ({one.outcome ? `${one.outcome} ${longDate(one.decidedOn!)}` : "open"})
        </Fragment>
      ))}
      .
    </p>
  );
}
