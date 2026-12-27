// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "@/domain/dates";
import type { Line } from "@/domain/evaluate/line";
import { initials } from "@/domain/labels";
import { SOURCE_NAMES } from "@/domain/policy";
import type { Person } from "@/domain/types";
import { Mark } from "./mark";

const shortDate = (date: string) => longDate(date).replace(/, \d{4}$/, "");

/** The Read, Checked and Reviewed marks for one line, as three table cells. */
export function MarkCells({ line, people }: { line: Line; people: Person[] }) {
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const cell = "px-2 py-2.5 text-center align-middle";
  return (
    <>
      <td className={cell}>{readMark(line, name)}</td>
      <td className={cell}>{checkedMark(line, name)}</td>
      <td className={cell}>{reviewedMark(line, name)}</td>
    </>
  );
}

function readMark(line: Line, name: (id: string) => string) {
  const missing = line.findings.some((f) => f.kind === "missing");
  if (line.requirement.documents.length === 0 || (line.documents.length === 0 && !missing)) return <Mark kind="none" says="No document needed" />;
  if (line.findings.some((f) => f.kind === "unreadable")) return <Mark kind="problem" text="?" says={line.readings.length > 0 ? "The AI reading could not be confirmed" : "Not read yet"} />;
  if (line.readings.length === 0) return <Mark kind="empty" says="Nothing to read yet" />;
  const byHand = line.readings.find((r) => r.readBy === "person");
  return byHand ? (
    <Mark kind="reviewed" text={initials(name(byHand.reader))} says={`Read or typed by ${name(byHand.reader)}`} />
  ) : (
    <Mark kind="read" text="AI" says="Read by AI, with quotes" />
  );
}

function checkedMark(line: Line, name: (id: string) => string) {
  if (!line.source) return <Mark kind="none" says="The document itself is accepted as proof" />;
  const { check } = line;
  if (!check) return <Mark kind="empty" says={`${SOURCE_NAMES[line.source]} not checked yet`} />;
  const source = SOURCE_NAMES[check.source];
  if (check.outcome === "down") return <Mark kind="problem" text="No reply" says={`${source} did not respond on ${longDate(check.checkedOn)}`} />;
  if (line.state === "confirm") return line.repeat ? <Mark kind="problem" text="Differ" says={`${source}: two manual checks have different results`} /> : <Mark kind="problem" text="1 of 2" says={`${source}: one manual check done, second check needed`} />;
  if (line.findings.some((f) => ["out_of_date", "not_found", "unclear", "expired"].includes(f.kind))) return <Mark kind="problem" text={shortDate(check.checkedOn)} says={`${source}: this result cannot be used`} />;
  return <Mark kind="checked" text={shortDate(check.checkedOn)} says={`Checked on ${longDate(check.checkedOn)}${check.method === "by_hand" ? ` by ${[line.repeat?.checkedBy, check.checkedBy].filter((who) => who != null).map(name).join(" and ")}` : ""}. Source: ${source}`} />;
}

function reviewedMark(line: Line, name: (id: string) => string) {
  const by = line.review?.reviewedBy ?? (line.state === "done" || line.state === "barred" ? line.findings.at(-1)?.resolution?.resolvedBy : undefined);
  return by ? <Mark kind="reviewed" text={initials(name(by))} says={`Reviewed by ${name(by)}`} /> : <Mark kind="empty" says="Not reviewed yet" />;
}
