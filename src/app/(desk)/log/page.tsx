// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { History } from "@/components/history";
import { loadFiles } from "@/db/load";
import { LOOKS, LOOKS_FULL, loadLog, looksAreFull, mayReadLooks } from "@/server/access";
import { getStaffSession } from "@/server/session";
import { wantedFrom } from "./wanted";

export const metadata: Metadata = { title: "Log" };

const SHOWN = 300;

export default async function LogPage({ searchParams }: PageProps<"/log">) {
  const [session, query] = await Promise.all([getStaffSession("open the log"), searchParams]);
  const { db, workspaceId, person, people } = session;
  const files = new Map((await loadFiles(db, workspaceId)).map((f) => [f.record.id, f.record.subject.name]));
  const wanted = wantedFrom(query, people, files);
  const lines = await loadLog(session, wanted, SHOWN);
  const all = mayReadLooks(person.role);
  const chosen = new URLSearchParams(Object.entries(wanted).filter((entry): entry is [string, string] => entry[1] !== null));

  return (
    <>
      <h1>Log</h1>
      <p className="mt-2 max-w-[66ch] text-soft">
        This page lists every change with the person, time and reason, newest first. The database does not allow log entries to be edited or deleted. Times are Central.
        {all ? " You can also see who opened a file or profile, who was refused access, who switched to another role and who downloaded the log." : " Compliance can also see who opened each file, who was refused access, who switched to another role and who downloaded the log."}
      </p>
      {all && (await looksAreFull(session)) && (
        <p className="mt-3 max-w-[66ch] border-l-4 border-flag pl-3">
          {LOOKS_FULL}
        </p>
      )}

      <form className="mt-6 flex flex-wrap items-end gap-4">
        <Choice name="who" label="Who" value={wanted.who} all="Everyone" options={[...people.map((p) => [p.id, p.name] as const), ["system", "The system"]]} />
        <Choice name="file" label="File" value={wanted.file} all="Every file" options={[...files]} />
        {all && <Choice name="kind" label="What" value={wanted.kind} all="Everything" options={[["changes", "Changes only"], ...Object.entries(LOOKS)]} />}
        <button className="btn btn-quiet">Show</button>
        {/* A plain link. Next.js would fetch one of its own ahead of time, and every download is a line in the log. */}
        {all && (
          <a href={`/log/download?${chosen}`} className="py-2">
            Download as a spreadsheet
          </a>
        )}
      </form>

      <div data-guide="log" className="mt-6">
        {lines.length > 0 ? <History events={lines.map((line) => ({ ...line, seq: line.key }))} people={people} files={files} /> : <p>No entries match these filters.</p>}
        {lines.length === SHOWN && <p className="mt-3 text-soft">These are the newest {SHOWN}. Choose a person or a file to see older entries.</p>}
      </div>
    </>
  );
}

function Choice({ name, label, value, all, options }: { name: string; label: string; value: string | null; all: string; options: (readonly [string, string])[] }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value ?? ""} className="field mt-1">
        <option value="">{all}</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
