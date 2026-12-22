// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { History } from "@/components/history";
import { loadAudit, loadFiles } from "@/db/load";
import { getStaffSession } from "@/server/session";

export const metadata: Metadata = { title: "Log" };

export default async function LogPage() {
  const { db, workspaceId, people } = await getStaffSession();
  const [events, files] = await Promise.all([loadAudit(db, workspaceId, null, 300), loadFiles(db, workspaceId)]);
  return (
    <>
      <h1>Log</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        Who did what, when and why, newest first. Each entry is saved together with the change it describes, and the database refuses to edit or delete one. Times
        are Central.
      </p>
      <div className="mt-6">
        <History events={events} people={people} files={new Map(files.map((f) => [f.record.id, f.record.subject.name]))} />
      </div>
    </>
  );
}
