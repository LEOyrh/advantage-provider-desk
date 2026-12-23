// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { Scans, type Sample } from "@/components/scans";
import { loadFiles } from "@/db/load";
import { label } from "@/domain/fields";
import { loadLessons } from "@/server/lessons";
import { loadPages } from "@/server/scans";
import { getStaffSession } from "@/server/session";
import { SCANS } from "@/seed/scans";

export const metadata: Metadata = { title: "Read a scan" };

export default async function ScansPage() {
  const { db, workspaceId, person, people } = await getStaffSession();
  const [pages, lessons, files] = await Promise.all([loadPages(db, workspaceId), loadLessons(db, workspaceId), loadFiles(db, workspaceId)]);
  const coordinators = people.filter((p) => p.role === "coordinator");
  const mayRead = person.role === "coordinator";
  const samples = SCANS.map(({ id, title, hard, width, height, fields, source, truth, belongs }): Sample => {
    const file = belongs && files.find((f) => f.record.id === belongs.caseId);
    const line = belongs && encodeURIComponent(belongs.target ? `${belongs.requirementId}:${belongs.target}` : belongs.requirementId);
    return {
      id,
      title,
      hard,
      width,
      height,
      source,
      asked: Object.keys(fields).length,
      truth: Object.keys(fields).map((field) => ({ field, label: label(field), value: truth[field] ?? null })),
      file: file ? { name: file.record.subject.name, link: `/cases/${file.record.id}?line=${line}` } : null,
    };
  });
  return (
    <>
      <h1>Read a scan</h1>
      <p className="mt-2 max-w-[70ch] text-soft">
        Paperwork arrives crooked, faxed and filled in by hand. Here two AIs from two companies and a plain text reader go over a page, and a person decides what they cannot. You can only
        use the pages below. This site is open to everyone, and real papers have real people on them.
      </p>
      <Scans
        samples={samples}
        pages={pages}
        lessons={lessons}
        mayRead={mayRead}
        me={mayRead ? person.id : null}
        coordinator={coordinators[0]?.name ?? "a coordinator"}
        others={coordinators.filter((p) => p.id !== person.id).map((p) => p.name)}
      />
    </>
  );
}
