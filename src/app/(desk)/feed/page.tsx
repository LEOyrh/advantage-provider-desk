// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { correctClaims, sendAgain, switchClaims } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { ClaimsState, ListingForm, PlaceForm, StatusName, inDirectory } from "@/components/feed";
import { loadChanges, loadLastChanges, loadListings, loadPlaces, loadSubjects, type Change } from "@/db/load";
import { sayDifference } from "@/domain/claims-comparison";
import { addDays, dayIn, longDate } from "@/domain/dates";
import { DAYS_TO_PUBLISH, asksLastName, problemsIn } from "@/domain/directory";
import { inWords, keyOf } from "@/domain/feed";
import { doesAnswer } from "@/payer/claims";
import { directoryFrom, directoryId } from "@/server/directory";
import { compareClaims, mayMendFeed } from "@/server/feed-commands";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Directory and claims" };

const SHOWN = 50;

/** What members can find and what claims pays by, with everything that does not fit yet on top. */
export default async function FeedPage() {
  const { db, workspaceId, person, now, owned } = await getStaffSession("open the directory and claims");
  const [last, history, places, listings, subjects, wrong, answers, directory] = await Promise.all([
    loadLastChanges(db, workspaceId),
    loadChanges(db, workspaceId, SHOWN),
    loadPlaces(db, workspaceId),
    loadListings(db, workspaceId),
    loadSubjects(db, workspaceId),
    compareClaims({ db, workspaceId }),
    doesAnswer(db, workspaceId),
    directoryId(db, workspaceId),
  ]);
  const may = mayMendFeed(person.role);
  const records = directoryFrom(last);
  const problems = Map.groupBy(problemsIn(records, dayIn(now)), (p) => p.npi);
  const waiting = last.filter(({ claims }) => claims === "waiting");
  const refused = last.filter(({ claims }) => claims === "refused");
  const known = last.filter(({ entry }) => entry.providerId !== null).sort((a, b) => a.entry.name.localeCompare(b.entry.name) || a.entry.place.name.localeCompare(b.entry.place.name));
  // One address that is missing can hold up several providers. It is asked for once.
  const bare = [...places.values()].filter((place) => place.street === "" && last.some(({ entry }) => entry.place.id === place.id && entry.status !== "out"));
  const unnamed = new Set(last.filter(({ entry }) => entry.listed && asksLastName(entry)).map(({ entry }) => entry.npi));
  const unsaid = records
    .map((record) => ({ ...record, found: (problems.get(record.npi) ?? []).filter(({ code }) => code.startsWith("P")) }))
    .filter(({ npi, found }) => found.length > 0 || unnamed.has(npi));
  const toCorrect = wrong?.filter((one) => !one.onItsWay) ?? [];
  // Claims refuses these again until somebody adds the address. That sends the change as well.
  const forAddress = refused.filter(({ entry }) => bare.some((place) => place.id === entry.place.id));
  const nothing = waiting.length + refused.length + bare.length + unsaid.length + toCorrect.length === 0;

  return (
    <>
      <h1>Directory and claims</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        Members use the directory to find a doctor, and the claims system pays the bills. Both are updated automatically when a decision, a roster change or a new finding is saved.
      </p>

      <div data-guide="systems" className="mt-6 grid max-w-5xl gap-6 md:grid-cols-2">
        <section className="sheet p-5">
          <h2>Member directory</h2>
          <p className="mt-2">
            {records.length} providers at {new Set(last.filter(({ entry }) => entry.listed).map(({ entry }) => entry.place.id)).size} locations. A medical group
            is not counted separately, because its doctors are counted. Medicare allows {DAYS_TO_PUBLISH} days to update the directory after a change, and this app updates it immediately.
          </p>
          {owned ? (
            <p className="mt-2 text-soft">Your own workspace does not have a public file.</p>
          ) : (
            <p className="mt-2">
              <a href={`/directory/${directory}/index.json`} target="_blank" rel="noreferrer">
                Index file for Medicare
              </a>
              <br />
              <a href={`/directory/${directory}/providers.json`} target="_blank" rel="noreferrer">
                Provider directory file
              </a>
            </p>
          )}
        </section>
        <section className="sheet p-5">
          <h2>Claims system</h2>
          <p className="mt-2">
            {!answers ? <strong className="text-flag">The claims system is not responding.</strong> : waiting.length + refused.length === 0 ? "All changes have been received." : "The claims system is online."}
            {waiting.length > 0 && ` ${waiting.length === 1 ? "One change has" : `${waiting.length} changes have`} not been received yet.`}
          </p>
          {refused.map((change) => (
            <p key={change.id} className="mt-2">
              The claims system rejected the change for {change.entry.name} at {change.entry.place.name}. {change.answer}
              {may && forAddress.includes(change) && (
                <>
                  {" "}
                  Add the street under <a href="#correct">Needs correction</a>, and the app sends the change again.
                </>
              )}
            </p>
          ))}
          <div className="mt-3 space-y-4">
            {may && waiting.length + refused.length > forAddress.length && <ActionForm action={sendAgain} fields={{}} submit="Send again" busy="Sending" />}
            {may && (
              <details>
                <summary>This is a simulated claims system. You can turn it off to see how the app handles an outage.</summary>
                <div className="mt-3">
                  <ActionForm action={switchClaims} fields={{ on: answers ? "no" : "yes" }} submit={answers ? "Turn it off" : "Turn it on again"} quiet />
                </div>
              </details>
            )}
          </div>
        </section>
      </div>

      <section id="correct" className="mt-10 max-w-5xl scroll-mt-24">
        <h2>Needs correction</h2>
        {nothing && <p className="mt-2 text-soft">There is nothing to correct. The directory is complete and matches the claims system.</p>}
        <ul className="mt-3 space-y-5">
          {bare.map((place) => {
            const held = last.filter(({ entry }) => entry.place.id === place.id && entry.status !== "out");
            return (
              <Task key={place.id} title={`${place.name} in ${place.city} has no street address`} due={held.map((one) => one.madeOn).sort()[0]}>
                <p>
                  The claims system cannot pay for care at this location, and members cannot find it in the directory. This affects {held.map(({ entry }) => entry.name).join(", ")}.
                </p>
                {may && <PlaceForm place={place} />}
              </Task>
            );
          })}
          {unsaid.map(({ npi, name, found }) => {
            const change = last.find(({ entry }) => entry.npi === npi)!;
            const subject = subjects.get(change.entry.providerId!)!;
            return (
              <Task key={npi} title={subject.name} href={`/network/${subject.id}`} due={change.madeOn}>
                {found.length > 0 && (
                  <p>{found.map(({ says, code, weight }) => `${says.replace(/\.$/, "")} (Medicare code ${code}${weight === "hidden" ? ", which rejects the provider" : ""}).`).join(" ")}</p>
                )}
                {unnamed.has(npi) && <p>Medicare requires the last name in its own field, and it has not been confirmed for this provider. The file currently has &ldquo;{name!.last}&rdquo;.</p>}
                {may && <ListingForm subject={subject} listing={listings.get(subject.id)} />}
              </Task>
            );
          })}
          {toCorrect.map((one) => (
            <Task key={one.key} title={`${one.name} at ${one.placeName}`}>
              <p>{sayDifference(one)}</p>
              {may && <ActionForm action={correctClaims} fields={{ key: one.key }} submit="Correct the claims system" busy="Sending" quiet />}
            </Task>
          ))}
        </ul>
        {wrong === null && <p className="mt-3 text-wait">The claims system is not responding, so the records cannot be compared right now.</p>}
      </section>

      <section className="mt-12">
        <h2>Current network status</h2>
        <Table heads={["Provider", "Location", "Claims", "Directory"]}>
          {known.map((change) => {
            const { entry } = change;
            return (
              <tr key={keyOf(entry)} className="border-b border-line align-top last:border-0">
                <th scope="row" className="px-4 py-3 font-normal">
                  <Link href={`/network/${entry.providerId}`} className="font-bold">
                    {entry.name}
                  </Link>
                </th>
                <td className="px-4 py-3">
                  {entry.place.name}
                  <span className="block text-soft">
                    {entry.place.city}, {entry.place.state}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <StatusName status={entry.status} /> since {longDate(entry.since)}
                  {entry.status !== "in_network" && <span className="block text-soft">{entry.why}</span>}
                  {change.claims === "waiting" && <span className="block font-semibold text-wait">Not received by the claims system yet.</span>}
                  {change.claims === "refused" && <span className="block font-semibold text-flag">Rejected by the claims system. {change.answer}</span>}
                </td>
                <td className="px-4 py-3">{inDirectory(entry)}</td>
              </tr>
            );
          })}
        </Table>
      </section>

      <section className="mt-12">
        <h2>Updates sent</h2>
        <p className="mt-1 max-w-[66ch] text-soft">The newest updates are first. Each one is kept as it was sent, together with its receipt.</p>
        <Table heads={["Day", "About", "Update", "Claims"]}>
          {history.map((change) => (
            <Told key={change.id} change={change} />
          ))}
        </Table>
        {history.length === SHOWN && <p className="mt-3 text-soft">These are the newest {SHOWN}.</p>}
      </section>
    </>
  );
}

function Task({ title, href, due, children }: { title: string; href?: string; due?: string; children: ReactNode }) {
  return (
    <li className="sheet space-y-3 border-l-4 border-l-wait p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3>{href ? <Link href={href}>{title}</Link> : title}</h3>
        {due && <p className="text-soft">Due by {longDate(addDays(due, DAYS_TO_PUBLISH))}</p>}
      </div>
      {children}
    </li>
  );
}

function Told({ change }: { change: Change }) {
  const { entry, madeOn, caseId } = change;
  return (
    <tr className="border-b border-line align-top last:border-0">
      <td className="px-4 py-3">{longDate(madeOn)}</td>
      <td className="px-4 py-3">
        <span className="font-semibold">{entry.name}</span>
        <span className="block text-soft">{entry.place.name}</span>
      </td>
      <td className="px-4 py-3">
        {inWords(entry)}. {inDirectory(entry)}.{caseId && <Link href={`/cases/${caseId}`} className="block">Open the file</Link>}
      </td>
      <td className="px-4 py-3">
        <ClaimsState change={change} />
      </td>
    </tr>
  );
}

function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div className="sheet mt-3 overflow-x-auto">
      <table className="w-full min-w-[52rem] table-fixed text-left">
        <thead className="border-b border-line text-soft">
          <tr>
            {heads.map((head) => (
              <th key={head} className="px-4 py-2 font-normal">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
