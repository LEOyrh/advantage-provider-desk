// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { RosterForm } from "@/components/roster-form";
import { loadSubjects } from "@/db/load";
import { COTTONWOOD, SAMPLE_LIST } from "@/seed/world";
import { mayUpdateRoster } from "@/server/rosters";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Update a roster" };

export default async function RosterPage({ params }: PageProps<"/network/[id]/roster">) {
  const { id } = await params;
  const { db, workspaceId, person } = await getStaffSession("open a roster");
  const organization = (await loadSubjects(db, workspaceId)).get(id);
  if (organization?.kind !== "organization") notFound();
  if (!mayUpdateRoster(person.role)) redirect(`/network/${id}`);
  return (
    <>
      <p>
        <Link href={`/network/${id}`}>{organization.name}</Link>
      </p>
      <h1 className="mt-1">Update the roster</h1>
      <p className="mt-2 mb-6 max-w-[66ch] text-soft">
        When staff start, leave or move, the organization sends a new list. You can review the differences here before they are saved. Being on the list does not approve anyone to see members.
      </p>
      <RosterForm organizationId={id} name={organization.name} places={organization.locations.map(({ id, name }) => ({ id, name }))} sample={id === COTTONWOOD.id ? SAMPLE_LIST : null} />
    </>
  );
}
