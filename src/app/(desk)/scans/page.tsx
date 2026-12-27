// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import type { Sample } from "@/components/scans/sample";
import { Scans } from "@/components/scans/scans";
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
        Many documents are faxed, scanned at an angle or filled in by hand. This page shows how two AI models and a text recognition tool read them. If they cannot confirm a value, a person reviews it. You can only use the sample pages below, because this site is public and real documents contain personal information.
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
