// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { loadChanges, loadLastChanges, loadListings, loadPlaces, loadSubjects } from "@/db/load";
import { dayIn } from "@/domain/dates";
import { correctionsNeeded } from "@/domain/feed-corrections";
import { doesAnswer } from "@/payer/claims";
import { directoryFrom, directoryId } from "@/server/directory";
import { compareClaims, mayMendFeed } from "@/server/feed-commands";
import { getStaffSession } from "@/server/session";
import { ClaimsCard } from "./claims-card";
import { CorrectionList } from "./correction-list";
import { DirectoryCard } from "./directory-card";
import { StatusTable } from "./status-table";
import { UpdatesSent } from "./updates-sent";

export const metadata: Metadata = { title: "Directory and claims" };

const SHOWN = 50;

export default async function FeedPage() {
  const { db, workspaceId, person, now, owned } = await getStaffSession("open the directory and claims");
  const [last, history, places, listings, subjects, wrong, answers, fileId] = await Promise.all([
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
  const directory = directoryFrom(last);
  const listedAt = new Set(last.filter(({ entry }) => entry.listed).map(({ entry }) => entry.place.id));
  const waiting = last.filter(({ claims }) => claims === "waiting");
  const refused = last.filter(({ claims }) => claims === "refused");
  const corrections = correctionsNeeded({ last, directory, places, wrong, today: dayIn(now) });
  const nothing = [waiting, refused, corrections.addresses, corrections.records, corrections.claims].every((list) => list.length === 0);
  const known = last
    .filter(({ entry }) => entry.providerId !== null)
    .sort((a, b) => a.entry.name.localeCompare(b.entry.name) || a.entry.place.name.localeCompare(b.entry.place.name));

  return (
    <>
      <h1>Directory and claims</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        Members use the directory to find a doctor, and the claims system pays the bills. Both are updated automatically when a decision, a
        roster change or a new finding is saved.
      </p>

      <div data-guide="systems" className="mt-6 grid max-w-5xl gap-6 md:grid-cols-2">
        <DirectoryCard providers={directory.length} locations={listedAt.size} fileId={owned ? null : fileId} />
        <ClaimsCard answers={answers} waiting={waiting} refused={refused} forAddress={corrections.forAddress} may={may} />
      </div>

      <section className="sheet mt-6 max-w-5xl p-5">
        <h2>PRC claims</h2>
        <p className="mt-2 max-w-[80ch]">
          Tribal health programs also pay outside providers, through Purchased/Referred Care (PRC). They can use the health plan&rsquo;s results to
          avoid paying someone on the exclusion list. <Link href="/feed/prc">Open PRC claims</Link>
        </p>
      </section>

      <section id="correct" className="mt-10 max-w-5xl scroll-mt-24">
        <h2>Needs correction</h2>
        {nothing && <p className="mt-2 text-soft">There is nothing to correct. The directory is complete and matches the claims system.</p>}
        <CorrectionList corrections={corrections} subjects={subjects} listings={listings} may={may} />
        {wrong === null && (
          <p className="mt-3 text-wait">The claims system is not responding, so the records cannot be compared right now.</p>
        )}
      </section>

      <section className="mt-12">
        <h2>Current network status</h2>
        <StatusTable changes={known} />
      </section>

      <section className="mt-12">
        <h2>Updates sent</h2>
        <p className="mt-1 max-w-[66ch] text-soft">
          The newest updates are first. Each one is kept as it was sent, together with its receipt.
        </p>
        <UpdatesSent changes={history} />
        {history.length === SHOWN && <p className="mt-3 text-soft">These are the newest {SHOWN}.</p>}
      </section>
    </>
  );
}
