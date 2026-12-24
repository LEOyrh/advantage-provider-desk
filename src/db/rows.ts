// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { randomUUID } from "node:crypto";
import type {
  ApplicantRequest,
  CaseDocument,
  CaseRecord,
  Escalation,
  LineReview,
  Person,
  ProposedDecline,
  Reading,
  Resolution,
  SourceCheck,
  Subject,
} from "@/domain/types";
import { addDays, dayIn } from "@/domain/dates";
import { sha256 } from "@/domain/hash";
import type { Entry } from "@/domain/feed";
import type { Notice } from "@/domain/notices";
import type { WorksAs } from "@/domain/roster";
import type { Invited } from "@/seed/world";
import type { Db, Row } from "./client";

/** How each piece of the domain is laid out in its table. Column names appear here and in `load.ts` only. */

export type Table =
  | "person" | "provider" | "location" | "provider_location" | "owner" | "credential_case" | "document" | "reading" | "source_check"
  | "line_review" | "resolution" | "applicant_request" | "decision" | "membership" | "monitoring_run" | "audit_event" | "signed_application" | "invitation" | "invitation_progress" | "notice" | "page_answer" | "lesson" | "lesson_step" | "escalation" | "escalation_reply" | "proposed_decline" | "proposed_decline_end" | "roster_line" | "staff_answer"
  | "place_contact" | "listing" | "feed" | "network_change" | "claims_system" | "claims_record" | "claims_message";

/** Inserts any number of rows with one statement. Every row has to have the same columns. */
export async function insert(db: Db, table: Table, rows: Row[]): Promise<void> {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]).join(", ");
  await db.query(
    `insert into credentialing.${table} (${columns})
     select ${columns} from jsonb_populate_recordset(null::credentialing.${table}, $1::text::jsonb)`,
    [JSON.stringify(rows)],
  );
}

export const personRow = (ws: string, p: Person): Row => ({ workspace_id: ws, id: p.id, name: p.name, role: p.role, case_id: p.caseId });

export const providerRow = (ws: string, s: Subject): Row => ({
  workspace_id: ws,
  id: s.id,
  kind: s.kind,
  name: s.name,
  npi: s.npi,
  former_names: s.kind === "practitioner" ? s.formerNames : [],
  birth_date: s.kind === "practitioner" ? s.birthDate : null,
  profession: s.kind === "practitioner" ? s.profession : null,
  specialty: s.kind === "practitioner" ? s.specialty : null,
  facility_type: s.kind === "organization" ? s.facilityType : null,
  operated_by: (s.kind === "organization" && s.operatedBy) || null,
});

export const locationRows = (ws: string, s: Subject): Row[] =>
  s.locations.map((l) => ({ workspace_id: ws, id: l.id, name: l.name, city: l.city, state: l.state, tribal_program: l.tribalProgram }));

export const providerLocationRows = (ws: string, s: Subject): Row[] =>
  s.locations.map((l, position) => ({ workspace_id: ws, provider_id: s.id, location_id: l.id, position, employed: l.employed }));

export const ownerRows = (ws: string, s: Subject): Row[] =>
  s.kind === "organization" ? s.owners.map((o) => ({ workspace_id: ws, provider_id: s.id, id: o.id, name: o.name, share: o.share })) : [];

/** `found` is null when the list did not answer. */
export const staffAnswerRow = (ws: string, a: { npi: string; name: string; on: string; found: boolean | null }): Row => ({ workspace_id: ws, id: randomUUID(), npi: a.npi, name: a.name, asked_on: a.on, found: a.found });

export const rosterRow = (ws: string, organizationId: string, addedBy: string, l: { npi: string; name: string; profession: string; locationId: string; worksAs: WorksAs; listed: boolean; startedOn: string; addedOn: string | null }): Row => ({
  workspace_id: ws,
  id: randomUUID(),
  organization_id: organizationId,
  npi: l.npi,
  name: l.name,
  profession: l.profession,
  location_id: l.locationId,
  works_as: l.worksAs,
  listed: l.listed,
  started_on: l.startedOn,
  added_on: l.addedOn,
  added_by: addedBy,
});

export const caseRow = (ws: string, r: CaseRecord): Row => ({
  workspace_id: ws,
  id: r.id,
  provider_id: r.subject.id,
  reason: r.reason,
  received_on: r.receivedOn,
  assigned_to: r.assignedTo,
  follows: r.follows ?? null,
  due_on: r.dueOn ?? null,
});

export const documentRow = (ws: string, caseId: string, d: CaseDocument): Row => ({
  workspace_id: ws,
  id: d.id,
  case_id: caseId,
  kind: d.kind,
  title: d.title,
  target: d.target,
  body: d.body,
  received_on: d.receivedOn,
  request_id: d.requestId,
});

export const readingRow = (ws: string, caseId: string, r: Reading): Row => ({
  workspace_id: ws,
  id: r.id,
  case_id: caseId,
  document_id: r.documentId,
  field: r.field,
  value: r.value,
  quote: r.quote,
  read_by: r.readBy,
  reader: r.reader,
  grounded: r.grounded,
});

export const checkRow = (ws: string, caseId: string, c: SourceCheck): Row => ({
  workspace_id: ws,
  id: c.id,
  case_id: caseId,
  requirement_id: c.requirementId,
  target: c.target,
  source: c.source,
  outcome: c.outcome,
  answer: c.answer,
  checked_on: c.checkedOn,
  method: c.method,
  reference: c.reference,
  checked_by: c.checkedBy,
  copy_of: c.copyOf ?? null,
});

export const escalationRow = (ws: string, caseId: string, e: Escalation): Row => ({
  workspace_id: ws,
  id: e.id,
  case_id: caseId,
  line_id: e.lineId,
  to_person: e.to,
  question: e.question,
  asked_by: e.askedBy,
  asked_on: e.askedOn,
  due_on: e.dueOn,
});

export const proposedRow = (ws: string, caseId: string, p: ProposedDecline): Row => ({
  workspace_id: ws,
  id: p.id,
  case_id: caseId,
  proposed_by: p.by,
  proposed_on: p.on,
  reason: p.reason,
  grounds: p.grounds,
  votes_for: p.votesFor,
  votes_against: p.votesAgainst,
  no_conflicts: true, // nobody can sign one without this statement
  reviewer: p.reviewer,
  evidence_hash: p.evidenceHash,
});

export const proposedEndRow = (ws: string, caseId: string, proposalId: string, end: NonNullable<ProposedDecline["end"]>): Row => ({
  workspace_id: ws,
  proposal_id: proposalId,
  case_id: caseId,
  kind: end.kind,
  reason: end.reason,
  ended_by: end.by,
  ended_on: end.on,
});

export const replyRow = (ws: string, caseId: string, escalationId: string, r: NonNullable<Escalation["reply"]>): Row => ({
  workspace_id: ws,
  escalation_id: escalationId,
  case_id: caseId,
  kind: r.kind,
  says: r.says,
  replied_by: r.by,
  replied_on: r.on,
});

export const reviewRow = (ws: string, caseId: string, r: LineReview): Row => ({
  workspace_id: ws,
  id: r.id,
  case_id: caseId,
  line_id: r.lineId,
  fingerprint: r.fingerprint,
  reviewed_by: r.reviewedBy,
  reviewed_on: r.reviewedOn,
});

export const resolutionRow = (ws: string, caseId: string, r: Resolution): Row => ({
  workspace_id: ws,
  id: r.id,
  case_id: caseId,
  finding_id: r.findingId,
  fingerprint: r.fingerprint,
  same_as: r.sameAs ?? null,
  outcome: r.outcome,
  reason: r.reason,
  identity_check: r.identityCheck,
  resolved_by: r.resolvedBy,
  resolved_on: r.resolvedOn,
});

export const requestRow = (ws: string, caseId: string, r: ApplicantRequest): Row => ({
  workspace_id: ws,
  id: r.id,
  case_id: caseId,
  requirement_id: r.requirementId,
  target: r.target,
  message: r.message,
  sent_by: r.sentBy,
  sent_on: r.sentOn,
  due_on: r.dueOn,
  about: r.about ?? null,
});

export interface AuditEntry {
  at: string;
  actor: string;
  action: string;
  caseId: string | null;
  summary: string;
  detail?: Row;
}

/** A sample invitation, counted back from now. Nobody has its link, so its code is a hash of nothing. */
const nobodysLink = (id: string) => sha256(["nobody has this link", id]);

export const invitedRow = (ws: string, id: string, i: Invited, today = dayIn(new Date())): Row => ({
  workspace_id: ws,
  id,
  npi: i.npi,
  name: i.name,
  profession: i.profession,
  specialty: i.specialty,
  city: i.city,
  invited_by: "tessa",
  invited_on: addDays(today, -i.invited),
  code_hash: nobodysLink(id),
});

/** None for someone who has not started. */
export function progressRows(ws: string, id: string, i: Invited, today = dayIn(new Date())): Row[] {
  if (i.moved === null) return [];
  const moved = addDays(today, -i.moved);
  return [{ workspace_id: ws, invitation_id: id, npi: i.npi, code_hash: nobodysLink(id), part: i.part, moved_on: moved, sent_on: i.sent ? moved : null }];
}

export const changeRow = (ws: string, c: { entry: Entry; claims: string; forMembers: boolean; caseId: string | null; madeOn: string }): Row => ({
  workspace_id: ws,
  id: randomUUID(),
  npi: c.entry.npi,
  location_id: c.entry.place.id,
  entry: c.entry,
  case_id: c.caseId,
  made_on: c.madeOn,
  for_members: c.forMembers,
  claims: c.claims,
});

/** For sample files, where people were told before the desk was opened. Everyone else is told through server/notices.ts. */
export type NoticeEntry = Notice & { at: string; read: boolean };
export const noticeRow = (ws: string, n: NoticeEntry): Row => ({
  workspace_id: ws,
  id: randomUUID(),
  person_id: n.to,
  kind: n.kind,
  case_id: n.caseId,
  about: n.about,
  says: n.says,
  at: n.at,
  read_at: n.read ? n.at : null,
});

export const auditRow = (ws: string, e: AuditEntry): Row => ({
  workspace_id: ws,
  at: e.at,
  actor: e.actor,
  action: e.action,
  case_id: e.caseId,
  summary: e.summary,
  detail: e.detail ?? {},
});
