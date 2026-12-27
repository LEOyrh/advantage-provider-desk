// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RosterTable } from "@/components/roster";
import { loadFiles, loadLastChanges, loadListings, loadMemberships, loadPlaces, loadRoster, loadRuns, loadSubjects } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { fullName, what } from "@/domain/describe";
import { isGroup } from "@/domain/policy";
import { logAccess } from "@/server/access";
import { loadColleagues } from "@/server/colleagues";
import { mayMendFeed } from "@/server/feed-commands";
import { mayUpdateRoster } from "@/server/rosters";
import { getSession, getStaffSession } from "@/server/session";
import { DirectoryStatus } from "./directory-status";
import { Files, MonthlyResults } from "./files-and-monitoring";
import { Locations, OnRosters, Owners } from "./places-and-owners";
import { ProfileFacts } from "./profile-facts";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ params }: PageProps<"/network/[id]">) {
  const { id } = await params;
  const { db, workspaceId, now } = await getSession();
  const subjects = await loadSubjects(db, workspaceId);
  const subject = subjects.get(id);
  // The name is part of the line in the log. The same line is not written twice within ten minutes, so without the name,
  // someone who tries one profile after the other would leave only one.
  const session = await getStaffSession(subject ? `open the profile of ${subject.name}, NPI ${subject.npi}` : "open a profile that was not found", id);
  if (!subject) notFound();
  const [memberships, allFiles, runs, lines, last, places, listings] = await Promise.all([
    loadMemberships(db, workspaceId),
    loadFiles(db, workspaceId),
    loadRuns(db, workspaceId),
    loadRoster(db, workspaceId),
    loadLastChanges(db, workspaceId),
    loadPlaces(db, workspaceId),
    loadListings(db, workspaceId),
  ]);
  const today = dayIn(now);
  const told = last.filter(({ entry }) => entry.npi === subject.npi);
  const people =
    subject.kind === "organization"
      ? ((await loadColleagues(db, workspaceId, today, { subjects, memberships, files: allFiles })).get(id) ?? [])
      : [];
  const listedBy = subject.kind === "practitioner" ? lines.filter((l) => l.npi === subject.npi && l.endedWhy !== "changed") : [];
  const membership = memberships.find((m) => m.providerId === id);
  const files = allFiles.filter((f) => f.record.subject.id === id);
  await logAccess(session, "opened", files.at(-1)?.record.id ?? null, `Opened the profile of ${subject.name}, NPI ${subject.npi}.`);
  const watched = runs.flatMap((run) => run.results.filter((r) => r.providerId === id).map((r) => ({ ...r, ranOn: run.ranOn })));

  return (
    <>
      <p className="text-soft">{subject.kind === "practitioner" ? "Practitioner" : "Organization"}</p>
      <h1 className="mt-1">{fullName(subject)}</h1>
      <p className="mt-1 text-lg text-soft">{what(subject)}</p>

      <ProfileFacts subject={subject} membership={membership} />

      {subject.kind === "organization" && (
        <RosterTable
          organization={subject}
          open={membership?.status === "active"}
          people={people}
          ended={lines.filter((l) => l.organizationId === id && l.endedOn !== null)}
          mayUpdate={mayUpdateRoster(session.person.role)}
          today={today}
        />
      )}

      {told.length > 0 && (
        <DirectoryStatus
          subject={subject}
          told={told}
          listing={listings.get(id)}
          places={places}
          mayEdit={mayMendFeed(session.person.role)}
        />
      )}

      <div className="mt-10 grid max-w-5xl gap-10 md:grid-cols-2">
        <Locations subject={subject} />
        {listedBy.length > 0 && <OnRosters listedBy={listedBy} subjects={subjects} />}
        {subject.kind === "organization" && <Owners owners={subject.owners} />}
        <Files files={files} group={isGroup(subject)} today={today} />
        {watched.length > 0 && <MonthlyResults results={watched} />}
      </div>
    </>
  );
}
