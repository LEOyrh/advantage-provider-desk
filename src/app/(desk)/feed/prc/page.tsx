// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { StatusName } from "@/components/feed";
import Link from "@/components/link";
import { Table } from "@/components/table";
import { longDate } from "@/domain/dates";
import { STEP_NAMES, adviseOn, type ListResult, type PrcRecord, type Step } from "@/domain/prc";
import { PRC_CLAIMS } from "@/seed/prc-claims";
import { loadPrcRecords, maySendToPrc } from "@/server/prc";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "PRC claims" };

const TONE: Record<Step, string> = { do_not_pay: "text-flag", wait: "text-wait", check_first: "text-wait", go_on: "text-stamp" };
const LIST_NAMES: Record<ListResult, string> = { excluded: "On the list", unfinished: "Check not finished", not_listed: "Not on the list", too_old: "No recent result" };

/** A provider about whom the PRC program needs to do something. */
const needsCare = ({ list, plan }: PrcRecord) => list !== "not_listed" || plan !== "in_network";

export default async function PrcPage() {
  const session = await getStaffSession("open the PRC claims");
  const records = await loadPrcRecords(session);
  const special = records.filter(needsCare);
  const clear = new Set(records.map(({ npi }) => npi)).difference(new Set(special.map(({ npi }) => npi))).size;

  return (
    <>
      <p>
        <Link href="/feed">Directory and claims</Link>
      </p>
      <h1 className="mt-1">PRC claims</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        The Indian Health Service and tribal health programs use Purchased/Referred Care (PRC) to pay for care at outside clinics and hospitals.
        PRC pays what is left after the health plan has paid, and it has its own claims system. The health plan can tell that system which
        providers are on the federal exclusion list and whose bills are on hold.
      </p>
      <p className="mt-2 max-w-[66ch] text-soft">This is a simulation. The claims are fictional, and nothing is sent to a real PRC program.</p>

      {!session.owned && (
        <section className="mt-8 max-w-5xl">
          <h2>Sample claims</h2>
          <p className="mt-1 max-w-[66ch] text-soft">
            The last column shows what the PRC program would see for each claim. The answer changes when a provider&rsquo;s status changes in this app.
          </p>
          <Table className="min-w-[48rem] table-fixed" heads={[{ name: "Claim", width: "w-32" }, { name: "Provider", width: "w-48" }, { name: "Day of the care", width: "w-44" }, { name: "Next step for the PRC program" }]}>
            {PRC_CLAIMS.map(({ id, npi, provider, placeId, careOn }) => {
              const { step, says } = adviseOn(records.find((one) => one.npi === npi && one.place.id === placeId) ?? null, careOn);
              return (
                <tr key={id} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3">{id}</td>
                  <th scope="row" className="px-4 py-3 font-bold">
                    {provider}
                  </th>
                  <td className="px-4 py-3">{longDate(careOn)}</td>
                  <td className="px-4 py-3">
                    <strong className={TONE[step]}>{STEP_NAMES[step]}.</strong> {says}
                  </td>
                </tr>
              );
            })}
          </Table>
        </section>
      )}

      <section className="mt-10 max-w-5xl">
        <h2>Provider file</h2>
        <p className="mt-1 max-w-[66ch] text-soft">
          The file has one row for each provider and location, with the health plan&rsquo;s status, the result from the exclusion list and the day of
          the last check. It does not give the reason for a hold.
        </p>
        <p className="mt-3">
          {/* A plain link, because Next.js would prefetch its own link and every request is logged as a download. */}
          {maySendToPrc(session.person.role) ? <a href="/feed/prc/providers.csv">Download the provider file</a> : <span className="text-soft">A coordinator can download the file.</span>}
        </p>
        {special.length > 0 && (
          <Table className="min-w-[48rem] table-fixed" heads={[{ name: "Provider" }, { name: "Location" }, { name: "Health plan" }, { name: "Exclusion list" }]}>
            {special.map(({ npi, name, place, plan, planSince, list, checkedOn }) => (
              <tr key={`${npi} ${place.id}`} className="border-b border-line align-top last:border-0">
                <th scope="row" className="px-4 py-3 font-bold">
                  {name}
                </th>
                <td className="px-4 py-3">
                  {place.name}
                  <span className="block text-soft">
                    {place.city}, {place.state}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <StatusName status={plan} /> since {longDate(planSince)}
                </td>
                <td className="px-4 py-3">
                  <span className={`font-semibold ${list === "excluded" ? "text-flag" : list === "not_listed" ? "" : "text-wait"}`}>{LIST_NAMES[list]}</span>
                  {checkedOn && <span className="block text-soft">Last checked {longDate(checkedOn)}</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-3 text-soft">
          {records.length === 0 ? "There are no providers in the network yet." : `${clear} ${special.length > 0 ? "other " : ""}${clear === 1 ? "provider is" : "providers are"} in the network and not on the exclusion list.`}
        </p>
      </section>
    </>
  );
}
