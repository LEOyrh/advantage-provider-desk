// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { Tick } from "@/components/ticks";
import { plural } from "@/domain/labels";
import type { workLeft } from "@/domain/overview";
import type { Moment } from "@/domain/evaluate/line";
import { LINE_STATE_HELP } from "@/guide/texts";

/**
 * The remaining work in the open files, with one box for each item. `ready` lists the files that are waiting for a
 * decision.
 */
export function OpenWork({ work, ready }: { work: ReturnType<typeof workLeft>; ready: Moment[] }) {
  return (
    <section data-guide="work">
      <h2>Open work</h2>
      {work.length === 0 ? (
        <p className="mt-2 text-soft">There is no open work.{ready.length > 0 && " All open files are waiting for a decision."}</p>
      ) : (
        <dl className="mt-3 border-t border-line">
          {work.map(({ state, name, lines, files }) => (
            <div key={state} className="border-b border-line py-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt data-help={LINE_STATE_HELP[state]} className="font-semibold">
                  {name}
                </dt>
                <dd className="text-soft">
                  {plural(lines, "item")} in {plural(files, "file")}
                </dd>
              </div>
              <dd aria-hidden className="mt-1.5 flex flex-wrap gap-[3px]">
                {Array.from({ length: lines }, (_, i) => (
                  <Tick key={i} state={state} />
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3">
        <Link href="/problems">Go to issues</Link>
      </p>
    </section>
  );
}
