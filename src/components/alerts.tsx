// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState } from "react";
import type { SampleAlert } from "@/seed/alerts";
import { when } from "./history";

/** Part of the mock-up. What someone writes here stays in their browser and is gone when the page is. */
export function Alerts({ alerts, me, now }: { alerts: SampleAlert[]; me: string; now: string }) {
  const [done, setDone] = useState<Record<string, string>>({});
  const all = alerts.map((a) => (done[a.id] ? { ...a, handled: { by: me, at: now, did: done[a.id] } } : a));
  const [open, handled] = [all.filter((a) => !a.handled), all.filter((a) => a.handled)];

  return (
    <>
      <section className="mt-8">
        <h2>Waiting for someone</h2>
        {open.length === 0 && <p className="mt-2">Nothing is waiting.</p>}
        <ul className="mt-3 space-y-4">
          {open.map((alert) => (
            <li key={alert.id} className="sheet border-l-4 border-l-flag p-5">
              <What alert={alert} />
              <form
                className="mt-4 flex flex-wrap items-end gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const did = String(new FormData(event.currentTarget).get("did")).trim();
                  if (did) setDone((before) => ({ ...before, [alert.id]: did }));
                }}
              >
                <label className="min-w-60 flex-1">
                  What did you do about it?
                  <input name="did" className="field mt-1" required maxLength={300} />
                </label>
                <button className="btn">Mark as handled</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2>Handled</h2>
        <ul className="mt-3 border-t border-line">
          {handled.map((alert) => (
            <li key={alert.id} className="border-b border-line py-4">
              <What alert={alert} />
              <p className="mt-2 border-l-4 border-stamp pl-3">
                {alert.handled!.did}
                <span className="block text-sm text-soft">
                  {alert.handled!.by}, {when(alert.handled!.at)}
                </span>
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const What = ({ alert }: { alert: SampleAlert }) => (
  <>
    <p className="mb-1 w-fit bg-marker px-1.5 text-sm">Made up</p>
    <h3>{alert.what}</h3>
    <p className="mt-1">{alert.detail}</p>
    <p className="mt-1 text-sm text-soft">
      {when(alert.at)}. Goes to: {alert.to}.
    </p>
  </>
);
