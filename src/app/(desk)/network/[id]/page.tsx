// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { RosterTable } from "@/components/roster";
import { ClaimsState, ListingForm, PlaceForm, StatusName, inDirectory } from "@/components/feed";
import { loadFiles, loadLastChanges, loadListings, loadMemberships, loadPlaces, loadRoster, loadRuns, loadSubjects } from "@/db/load";
import { dayIn, longDate } from "@/domain/dates";
import { fullName, nextSteps, reasonOf, what } from "@/domain/describe";
import { evaluate } from "@/domain/evaluate";
import { OPERATED } from "@/domain/form";
import { OPERATORS, isGroup } from "@/domain/policy";
import { waitingDecline } from "@/domain/second-review";
import { noteLook } from "@/server/access";
import { loadColleagues } from "@/server/colleagues";
import { mayMendFeed } from "@/server/feed-commands";
import { mayUpdateRoster } from "@/server/rosters";
import { getSession, getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ params }: PageProps<"/network/[id]">) {
  const { id } = await params;
  const { db, workspaceId, now } = await getSession();
  const subject = (await loadSubjects(db, workspaceId)).get(id);
  // With the name, or somebody who tries one after the other leaves one line that does not say so.
  const session = await getStaffSession(subject ? `open the profile of ${subject.name}, NPI ${subject.npi}` : "open a profile that was not found", id);
  if (!subject) notFound();
  const [subjects, memberships, allFiles, runs, lines, last, places, listings] = await Promise.all([
    loadSubjects(db, workspaceId),
    loadMemberships(db, workspaceId),
    loadFiles(db, workspaceId),
    loadRuns(db, workspaceId),
    loadRoster(db, workspaceId),
    loadLastChanges(db, workspaceId),
    loadPlaces(db, workspaceId),
    loadListings(db, workspaceId),
  ]);
  const told = last.filter(({ entry }) => entry.npi === subject.npi);
  const people = subject.kind === "organization" ? ((await loadColleagues(db, workspaceId, dayIn(session.now), { subjects, memberships, files: allFiles })).get(id) ?? []) : [];
  const listedBy = subject.kind === "practitioner" ? lines.filter((l) => l.npi === subject.npi && l.endedWhy !== "changed") : [];
  const membership = memberships.find((m) => m.providerId === id);
  const files = allFiles.filter((f) => f.record.subject.id === id);
  await noteLook(session, "opened", files.at(-1)?.record.id ?? null, `Opened the profile of ${subject.name}, NPI ${subject.npi}.`);
  const watched = runs.flatMap((run) => run.results.filter((r) => r.providerId === id).map((r) => ({ ...r, ranOn: run.ranOn })));

  const group = isGroup(subject);
  const facts: [string, string][] = [
    ["NPI", subject.npi],
    ...(subject.kind === "practitioner"
      ? ([
          ["Specialty", subject.specialty],
          ["Date of birth", longDate(subject.birthDate)],
          ["Former names", subject.formerNames.join(", ") || "None recorded"],
        ] as [string, string][])
      : ([["Type", subject.facilityType], ...(subject.operatedBy ? [[OPERATED, OPERATORS[subject.operatedBy]]] : [])] as [string, string][])),
    ["Status", membership?.status === "active" ? `In network since ${longDate(membership.since)}` : membership ? `Left on ${longDate(membership.endedOn!)}` : "Not in the network"],
    ...(membership?.status === "active" && membership.nextReviewOn ? ([[group ? "Next contract review" : "Next recredentialing", longDate(membership.nextReviewOn)]] as [string, string][]) : []),
  ];

  return (
    <>
      <p className="text-soft">{subject.kind === "practitioner" ? "Practitioner" : "Organization"}</p>
      <h1 className="mt-1">{fullName(subject)}</h1>
      <p className="mt-1 text-lg text-soft">{what(subject)}</p>

      <dl className="mt-6 grid max-w-4xl gap-x-10 gap-y-4 border-y border-line py-5 sm:grid-cols-3">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-soft">{term}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {subject.kind === "organization" && (
        <RosterTable organization={subject} open={membership?.status === "active"} people={people} ended={lines.filter((l) => l.organizationId === id && l.endedOn !== null)} mayUpdate={mayUpdateRoster(session.person.role)} today={dayIn(session.now)} />
      )}

      {told.length > 0 && (
        <section className="mt-10 max-w-5xl">
          <h2>Directory and claims status</h2>
          <ul className="sheet mt-3 divide-y divide-line">
            {told.map((change) => (
              <li key={change.id} className="grid gap-x-6 gap-y-1 px-4 py-3 md:grid-cols-3">
                <p>
                  <span className="font-semibold">{change.entry.place.name}</span>
                  <span className="block text-soft">{change.entry.place.street || "No street address yet"}</span>
                </p>
                <p>
                  <StatusName status={change.entry.status} /> since {longDate(change.entry.since)}
                  {change.entry.status !== "in_network" && <span className="block text-soft">{change.entry.why}</span>}
                </p>
                <p>
                  {inDirectory(change.entry)}.<span className="block"><ClaimsState change={change} /></span>
                </p>
              </li>
            ))}
          </ul>
          {mayMendFeed(session.person.role) && (
            <details className="mt-3">
              <summary>Edit directory details</summary>
              <div className="mt-4 space-y-6">
                {!group && <ListingForm subject={subject} listing={listings.get(id)} />}
                {told.map(({ entry }) => (
                  <div key={entry.place.id}>
                    <h3>{entry.place.name}</h3>
                    <p className="mb-2 text-soft">This address is used for everyone who works here.</p>
                    <PlaceForm place={places.get(entry.place.id)!} />
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      <div className="mt-10 grid max-w-5xl gap-10 md:grid-cols-2">
        <section>
          <h2>{subject.locations.length === 1 ? "Location" : "Locations"}</h2>
          <ul className="mt-3 space-y-4">
            {subject.locations.map((l) => (
              <li key={l.id} className="border-t-2 border-ink pt-2">
                <h3>{l.name}</h3>
                <p className="text-soft">
                  {l.city}, {l.state}
                </p>
                {l.tribalProgram && <p>Run by a tribal health program.</p>}
                {subject.kind === "practitioner" && <p>{l.employed ? "Employed here." : "Contractor."}</p>}
              </li>
            ))}
          </ul>
        </section>
        {listedBy.length > 0 && (
          <section>
            <h2>On the roster of</h2>
            <ul className="mt-3 space-y-3">
              {listedBy.map((l) => {
                const organization = subjects.get(l.organizationId)!;
                return (
                  <li key={l.id}>
                    <Link href={`/network/${l.organizationId}`} className="font-bold">
                      {organization.name}
                    </Link>
                    <span className="block text-soft">
                      {organization.locations.find((place) => place.id === l.locationId)?.name}, {l.endedOn ? `until ${longDate(l.endedOn)}` : `since ${longDate(l.startedOn)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {subject.kind === "organization" && (
          <section>
            <h2>Owners</h2>
            <ul className="mt-3 space-y-4">
              {subject.owners.map((o) => (
                <li key={o.id} className="border-t-2 border-ink pt-2">
                  <h3>{o.name}</h3>
                  <p className="text-soft">{o.share > 0 ? `Owns ${o.share}%` : "Reported that they sold their share. Checked every month until the sale is confirmed."}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>Files</h2>
          {files.length === 0 && (
            <p className="mt-2 text-soft">
              {group ? "None. A medical group has a contract, and each of its providers has a file." : "Approved before this system was in use. The earlier file is on paper."}
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {files.map((file) => ({ file, state: evaluate(file, dayIn(now)) })).map(({ file, state }) => (
              <li key={file.record.id}>
                <Link href={`/cases/${file.record.id}`} className="font-bold">
                  {reasonOf(file.record)}, {longDate(file.record.receivedOn)}
                </Link>
                <span className="block text-soft">{nextSteps(state, waitingDecline(file, state)).join(". ")}</span>
              </li>
            ))}
          </ul>
        </section>
        {watched.length > 0 && (
          <section>
            <h2>Monthly monitoring</h2>
            <ul className="mt-3 space-y-3">
              {watched.map((w) => (
                <li key={w.ranOn}>
                  <strong>{longDate(w.ranOn)}</strong>
                  <span className={`block ${w.hits.length ? "text-flag" : "text-soft"}`}>{w.hits.length ? w.hits.join(" ") : `${w.asked} checks, no new findings.`}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
