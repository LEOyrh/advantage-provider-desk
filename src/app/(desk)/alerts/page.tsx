// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { Alerts } from "@/components/alerts";
import { ALERTS, RULES } from "@/seed/alerts";
import { DEMO_DATE } from "@/seed/world";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Alerts (mock-up)" };

export default async function AlertsPage() {
  const { person } = await getStaffSession();
  return (
    <>
      <h1>Alerts</h1>
      <p className="mt-4 max-w-[66ch] rounded-lg bg-marker p-4">
        <strong>This page is a mock-up.</strong> The alerts below are examples, and automatic alerts are not built yet. Anything you enter here is not saved. The <Link href="/log">log</Link> works.{" "}
        <Link href="/docs/version-2/design#logging-and-alerts">The plan for alerts</Link>.
      </p>
      <div className="grid items-start gap-x-12 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div>
          <Alerts alerts={ALERTS} me={person.name} now={`${DEMO_DATE}T15:00:00Z`} />
        </div>
        <aside className="mt-8">
          <h2>What triggers an alert</h2>
          <dl className="mt-3 border-t border-line">
            {RULES.map((rule) => (
              <div key={rule.when} className="border-b border-line py-2">
                <dt>{rule.when}</dt>
                <dd className="text-sm text-soft">
                  {rule.limit}. {rule.to}
                </dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </>
  );
}
