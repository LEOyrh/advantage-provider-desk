// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type {
  ApplicantRequest,
  CaseDocument,
  CaseFile,
  CaseReason,
  Decision,
  Escalation,
  LineReview,
  Location,
  Owner,
  Person,
  ProposedDecline,
  Reading,
  Resolution,
  SourceCheck,
  Staff,
  Subject,
} from "@/domain/types";
import type { Entry, Listing, Place } from "@/domain/feed";
import type { RosterLine, StaffAnswer } from "@/domain/roster";
import type { Db } from "./client";

/** Reads whole files back out. Every query is limited to one workspace. */

const S = "credentialing";

const group = <T, K extends string>(rows: (T & Record<K, string>)[], key: K): Map<string, T[]> => {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const { [key]: owner, ...rest } = row;
    const theirs = map.get(owner);
    if (theirs) theirs.push(rest as T);
    else map.set(owner, [rest as T]);
  }
  return map;
};

export async function loadPeople(db: Db, ws: string): Promise<Person[]> {
  return db.query<Person>(`select id, name, role, case_id as "caseId" from ${S}.person where workspace_id = $1`, [ws]);
}

/**
 * Every provider with their places, owners and roster, or only the one that a single file is about. What other files say
 * about them is part of it either way, because each row looks for that in the whole workspace.
 */
export async function loadSubjects(db: Db, ws: string, caseId: string | null = null): Promise<Map<string, Subject>> {
  const only = [ws, caseId];
  const isWanted = (id: string) => `($2::text is null or ${id} = (select provider_id from ${S}.credential_case where workspace_id = $1 and id = $2::text))`;
  const [providers, locations, owners, staff] = await Promise.all([
    db.query<Record<string, never>>(
      `select id, kind, name, npi, former_names as "formerNames", birth_date::text as "birthDate", profession, specialty, facility_type as "facilityType", operated_by as "operatedBy",
              (select jsonb_agg(jsonb_build_object('line', w.line, 'place', w.place, 'on', w.confirmed_on, 'over', w.over_on) order by w.line) from ${S}.confirmed_about($1, npi) w) as confirmed,
              case when kind = 'practitioner' then (
                select jsonb_agg(jsonb_build_object('place', o.name, 'on', s.checked_on, 'answer', s.answer, 'ruledOut', (
                  select coalesce(jsonb_agg(jsonb_build_object('sameAs', r.same_as, 'on', r.resolved_on) order by r.seq), '[]') from ${S}.resolution r
                    join ${S}.credential_case f on f.workspace_id = $1 and f.id = r.case_id
                  where r.workspace_id = $1 and r.outcome = 'not_the_same_person' and r.same_as is not null
                    and (f.id = c.id and starts_with(r.finding_id, 'staff_exclusion:' || p.npi || '/') or f.provider_id = p.id and starts_with(r.finding_id, 'exclusion/'))
                )) order by s.seq)
                from ${S}.source_check s join ${S}.credential_case c on c.workspace_id = $1 and c.id = s.case_id join ${S}.provider o on o.workspace_id = $1 and o.id = c.provider_id
                where s.workspace_id = $1 and s.requirement_id = 'staff_exclusion' and s.copy_of is null and s.target = p.npi and s.answer -> 'found' = 'true'
              ) end as "namedAtWork"
       from ${S}.provider p where workspace_id = $1 and ${isWanted("p.id")}`,
      only,
    ),
    db.query<Location & { providerId: string }>(
      `select pl.provider_id as "providerId", l.id, l.name, l.city, l.state, l.tribal_program as "tribalProgram", pl.employed
       from ${S}.provider_location pl join ${S}.location l on l.workspace_id = pl.workspace_id and l.id = pl.location_id
       where pl.workspace_id = $1 and ${isWanted("pl.provider_id")} order by pl.position`,
      only,
    ),
    db.query<Owner & { providerId: string }>(
      // By id as well. Two owners with the same share have to come in the same order each time, because a signature is on a hash of all this.
      `select provider_id as "providerId", id, name, share::float8 as share from ${S}.owner where workspace_id = $1 and ${isWanted("provider_id")} order by share desc, id`,
      only,
    ),
    db.query<Staff & { providerId: string }>(
      `select r.organization_id as "providerId", r.npi as id, (array_agg(r.name order by r.seq desc))[1] as name,
              case when bool_or(r.ended_on is null) then null else (max(r.ended_on) filter (where r.ended_why = 'left'))::text end as "leftOn",
              ${S}.excluded_person($1, r.npi) as excluded,
              (select w.confirmed_on::text from ${S}.confirmed_about($1, r.npi) w where w.line = 'exclusion') as "confirmedOn",
              (select w.over_on::text from ${S}.confirmed_about($1, r.npi) w where w.line = 'exclusion') as "clearedOn",
              not ${S}.excluded_person($1, r.npi) and exists (
                select from ${S}.provider p join ${S}.membership m on m.workspace_id = p.workspace_id and m.provider_id = p.id
                where p.workspace_id = $1 and p.npi = r.npi and p.kind = 'practitioner' and m.status = 'active') as own
       from ${S}.roster_line r where r.workspace_id = $1 and ${isWanted("r.organization_id")} group by r.organization_id, r.npi order by 3, r.npi`,
      only,
    ),
  ]);
  const worksAt = group<Staff, "providerId">(staff, "providerId");
  const at = group<Location, "providerId">(locations, "providerId");
  const ownedBy = group<Owner, "providerId">(owners, "providerId");
  return new Map(
    providers.map((p) => {
      const { id, kind, name, npi, operatedBy } = p as Record<string, string>;
      const places = at.get(id) ?? [];
      const { confirmed, namedAtWork } = p as Record<string, object | null>;
      const subject =
        kind === "practitioner"
          ? {
              kind,
              id,
              name,
              npi,
              formerNames: p.formerNames,
              birthDate: p.birthDate,
              profession: p.profession,
              specialty: p.specialty,
              locations: places,
              ...(confirmed && { confirmed }),
              ...(namedAtWork && { namedAtWork }),
            }
          : {
              kind,
              id,
              name,
              npi,
              facilityType: p.facilityType,
              ...(operatedBy ? { operatedBy } : {}),
              locations: places,
              owners: ownedBy.get(id) ?? [],
              staff: worksAt.get(id) ?? [],
              ...(confirmed && { confirmed }),
            };
      return [id, subject as Subject];
    }),
  );
}

/** Every line there ever was, for one organization or for all of them. */
export const loadRoster = (db: Db, ws: string, organizationId: string | null = null): Promise<RosterLine[]> =>
  db.query<RosterLine>(
    `select id, organization_id as "organizationId", npi, name, profession, location_id as "locationId", works_as as "worksAs", listed,
            started_on::text as "startedOn", added_on::text as "addedOn", ended_on::text as "endedOn", ended_why as "endedWhy"
     from ${S}.roster_line where workspace_id = $1 and ($2::text is null or organization_id = $2::text) order by seq`,
    [ws, organizationId],
  );

/** What the exclusion list said last about people on a roster, by their number. If it did not answer, there is nothing here. */
export async function loadStaffAnswers(db: Db, ws: string): Promise<Map<string, StaffAnswer>> {
  const last = await db.query<Omit<StaffAnswer, "found"> & { npi: string; found: boolean | null }>(
    `select distinct on (npi) npi, name, asked_on::text as "on", found from ${S}.staff_answer where workspace_id = $1 order by npi, seq desc`,
    [ws],
  );
  return new Map(last.flatMap(({ npi, found, ...rest }) => (found === null ? [] : [[npi, { ...rest, found }]])));
}

export async function loadFiles(db: Db, ws: string, caseId: string | null = null): Promise<CaseFile[]> {
  const only = [ws, caseId];
  const where = "where workspace_id = $1 and ($2::text is null or case_id = $2::text)";
  const [subjects, cases, documents, readings, checks, reviews, resolutions, requests, escalations, proposed, decisions] = await Promise.all([
    loadSubjects(db, ws, caseId),
    db.query<{ id: string; providerId: string; reason: CaseReason; receivedOn: string; assignedTo: string; follows: string | null; dueOn: string | null }>(
      `select id, provider_id as "providerId", reason, received_on::text as "receivedOn", assigned_to as "assignedTo", follows, due_on::text as "dueOn"
       from ${S}.credential_case where workspace_id = $1 and ($2::text is null or id = $2::text) order by received_on, id`,
      only,
    ),
    db.query<CaseDocument & { caseId: string }>(
      `select case_id as "caseId", id, kind, title, target, body, received_on::text as "receivedOn", request_id as "requestId" from ${S}.document ${where} order by seq`,
      only,
    ),
    db.query<Reading & { caseId: string }>(
      `select case_id as "caseId", id, document_id as "documentId", field, value, quote, read_by as "readBy", reader, grounded from ${S}.reading ${where} order by seq`,
      only,
    ),
    db.query<Omit<SourceCheck, "copyOf"> & { caseId: string; copyOf: string | null }>(
      `select case_id as "caseId", id, requirement_id as "requirementId", target, source, outcome, answer, checked_on::text as "checkedOn", method, reference, checked_by as "checkedBy", copy_of as "copyOf"
       from ${S}.source_check ${where} order by seq`,
      only,
    ),
    db.query<LineReview & { caseId: string }>(
      `select case_id as "caseId", id, line_id as "lineId", fingerprint, reviewed_by as "reviewedBy", reviewed_on::text as "reviewedOn" from ${S}.line_review ${where} order by seq`,
      only,
    ),
    db.query<Resolution & { caseId: string }>(
      `select case_id as "caseId", id, finding_id as "findingId", fingerprint, same_as as "sameAs", outcome, reason, identity_check as "identityCheck", resolved_by as "resolvedBy", resolved_on::text as "resolvedOn"
       from ${S}.resolution ${where} order by seq`,
      only,
    ),
    db.query<ApplicantRequest & { caseId: string }>(
      `select case_id as "caseId", id, requirement_id as "requirementId", target, message, sent_by as "sentBy", sent_on::text as "sentOn", due_on::text as "dueOn", about,
              (select e.ended_on::text from ${S}.request_end e where e.workspace_id = r.workspace_id and e.request_id = r.id) as "endedOn"
       from ${S}.applicant_request r ${where} order by seq`,
      only,
    ),
    db.query<Escalation & { caseId: string }>(
      `select e.case_id as "caseId", e.id::text as id, e.line_id as "lineId", e.to_person as "to", e.question, e.asked_by as "askedBy", e.asked_on::text as "askedOn", e.due_on::text as "dueOn",
              case when r.kind is not null then jsonb_build_object('kind', r.kind, 'says', r.says, 'by', r.replied_by, 'on', r.replied_on::text) end as reply
       from ${S}.escalation e left join ${S}.escalation_reply r on r.workspace_id = e.workspace_id and r.escalation_id = e.id
       where e.workspace_id = $1 and ($2::text is null or e.case_id = $2::text) order by e.seq`,
      only,
    ),
    db.query<ProposedDecline & { caseId: string }>(
      `select p.case_id as "caseId", p.id::text as id, p.proposed_by as "by", p.proposed_on::text as "on", p.reason, p.grounds, p.votes_for as "votesFor", p.votes_against as "votesAgainst", p.reviewer, p.evidence_hash as "evidenceHash",
              case when e.kind is not null then jsonb_build_object('kind', e.kind, 'reason', e.reason, 'by', e.ended_by, 'on', e.ended_on::text) end as "end"
       from ${S}.proposed_decline p left join ${S}.proposed_decline_end e on e.workspace_id = p.workspace_id and e.proposal_id = p.id
       where p.workspace_id = $1 and ($2::text is null or p.case_id = $2::text) order by p.seq`,
      only,
    ),
    db.query<Decision & { caseId: string }>(
      `select case_id as "caseId", seq::int as seq, outcome, route, decided_by as "decidedBy", decided_on::text as "decidedOn", reason, grounds, review_in_months as "reviewInMonths",
              votes_for as "votesFor", votes_against as "votesAgainst", fairness_reviewer as "fairnessReviewer", evidence, evidence_hash as "evidenceHash"
       from ${S}.decision ${where}`,
      only,
    ),
  ]);

  const by = {
    documents: group<CaseDocument, "caseId">(documents, "caseId"),
    readings: group<Reading, "caseId">(readings, "caseId"),
    // Only on a copy. What was signed before there were any has no such word in it.
    checks: group<SourceCheck, "caseId">(checks.map(({ copyOf, ...check }) => ({ ...check, ...(copyOf && { copyOf }) })), "caseId"),
    reviews: group<LineReview, "caseId">(reviews, "caseId"),
    resolutions: group<Resolution, "caseId">(resolutions, "caseId"),
    requests: group<ApplicantRequest, "caseId">(requests, "caseId"),
    escalations: group<Escalation, "caseId">(escalations, "caseId"),
    proposed: group<ProposedDecline, "caseId">(proposed, "caseId"),
    decisions: group<Decision, "caseId">(decisions, "caseId"),
  };
  return cases.map((c) => {
    const decision = by.decisions.get(c.id)?.[0] ?? null;
    // A decided file keeps the profile it was decided on. The provider's own profile can change after that.
    const subject = decision?.evidence.record?.subject ?? subjects.get(c.providerId)!;
    return {
      record: { id: c.id, reason: c.reason, receivedOn: c.receivedOn, assignedTo: c.assignedTo, subject, ...(c.follows && { follows: c.follows }), ...(c.dueOn && { dueOn: c.dueOn }) },
      documents: by.documents.get(c.id) ?? [],
      readings: by.readings.get(c.id) ?? [],
      checks: by.checks.get(c.id) ?? [],
      reviews: by.reviews.get(c.id) ?? [],
      resolutions: by.resolutions.get(c.id) ?? [],
      requests: by.requests.get(c.id) ?? [],
      escalations: by.escalations.get(c.id) ?? [],
      proposedDeclines: by.proposed.get(c.id) ?? [],
      decision,
    };
  });
}

export interface Membership {
  providerId: string;
  status: "active" | "ended";
  since: string;
  nextReviewOn: string | null;
  endedOn: string | null;
}

export async function loadMemberships(db: Db, ws: string): Promise<Membership[]> {
  return db.query<Membership>(
    `select provider_id as "providerId", status, since::text as since, next_review_on::text as "nextReviewOn", ended_on::text as "endedOn"
     from ${S}.membership where workspace_id = $1 order by next_review_on nulls last`,
    [ws],
  );
}

/** Whom each file is about, by the id of the file and in the order of `loadFiles`. A decided file keeps the name it was decided under. */
export async function loadFileNames(db: Db, ws: string): Promise<Map<string, string>> {
  const files = await db.query<{ id: string; name: string }>(
    `select c.id, coalesce(d.evidence -> 'record' -> 'subject' ->> 'name', p.name) as name
     from ${S}.credential_case c join ${S}.provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id
       left join ${S}.decision d on d.workspace_id = c.workspace_id and d.case_id = c.id
     where c.workspace_id = $1 order by c.received_on, c.id`,
    [ws],
  );
  return new Map(files.map(({ id, name }) => [id, name]));
}

/** Every place on this desk, with an empty street, ZIP code and phone number where nobody has written them down. */
export async function loadPlaces(db: Db, ws: string): Promise<Map<string, Place>> {
  const places = await db.query<Place>(
    `select l.id, l.name, l.city, l.state, coalesce(c.street, '') as street, coalesce(c.zip, '') as zip, coalesce(c.phone, '') as phone
     from ${S}.location l left join ${S}.place_contact c on c.workspace_id = l.workspace_id and c.location_id = l.id where l.workspace_id = $1 order by l.name`,
    [ws],
  );
  return new Map(places.map((place) => [place.id, place]));
}

export async function loadListings(db: Db, ws: string): Promise<Map<string, Listing>> {
  const listings = await db.query<Listing & { id: string; last_name: string | null }>(`select provider_id as id, accepting, languages, sex, last_name from ${S}.listing where workspace_id = $1`, [ws]);
  // What was published before the last name was asked about does not have it either. With a null, every provider would look changed.
  return new Map(listings.map(({ id, last_name, ...listing }) => [id, { ...listing, ...(last_name !== null && { lastName: last_name }) }]));
}

/** One thing that the directory and claims were told. */
export interface Change {
  id: string;
  /** Later changes have higher numbers. */
  seq: number;
  entry: Entry;
  caseId: string | null;
  madeOn: string;
  claims: "not_needed" | "waiting" | "taken" | "refused" | "replaced";
  tries: number;
  /** What claims said when it did not take it. */
  answer: string | null;
  receipt: string | null;
}
const CHANGE = `id, seq::int as seq, entry, case_id as "caseId", made_on::text as "madeOn", claims, tries, answer, receipt`;

export interface LastChange extends Change {
  /** The last day on which members could see a difference in this provider, at any place. Null if they never saw them. */
  shownOn: string | null;
}

/** The last one for each provider at each place. That is what both systems go by. */
export const loadLastChanges = (db: Db, ws: string): Promise<LastChange[]> =>
  db.query<LastChange>(
    `select distinct on (npi, location_id) ${CHANGE}, (max(made_on) filter (where for_members) over (partition by npi))::text as "shownOn"
     from ${S}.network_change where workspace_id = $1 order by npi, location_id, seq desc`,
    [ws],
  );

/** Newest first, of the whole desk or because of one file. */
export const loadChanges = (db: Db, ws: string, limit: number, caseId: string | null = null): Promise<Change[]> =>
  db.query<Change>(`select ${CHANGE} from ${S}.network_change where workspace_id = $1 and ($3::text is null or case_id = $3::text) order by seq desc limit $2`, [ws, limit, caseId]);

export interface MonitoringResult {
  providerId: string;
  asked: number;
  /** What came back that was not clear. Empty is good news. */
  hits: string[];
  /** Hits a person already cleared, so nobody has to clear them again each month. */
  knownHits: string[];
  caseId: string | null;
  /** The full review that was opened with this run. */
  reviewId?: string;
}

export interface MonitoringRun {
  id: string;
  ranOn: string;
  ranBy: string;
  providers: number;
  questions: number;
  results: MonitoringResult[];
}

export async function loadRuns(db: Db, ws: string): Promise<MonitoringRun[]> {
  return db.query<MonitoringRun>(
    `select id, ran_on::text as "ranOn", ran_by as "ranBy", providers, questions, results from ${S}.monitoring_run where workspace_id = $1 order by seq desc`,
    [ws],
  );
}

export interface AuditEvent {
  seq: number;
  at: string;
  actor: string;
  action: string;
  caseId: string | null;
  summary: string;
  detail: Record<string, unknown>;
}

export async function loadAudit(db: Db, ws: string, caseId: string | null = null, limit = 200): Promise<AuditEvent[]> {
  return db.query<AuditEvent>(
    `select seq::int as seq, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at, actor, action, case_id as "caseId", summary, detail
     from ${S}.audit_event where workspace_id = $1 and ($2::text is null or case_id = $2::text) order by at desc, seq desc limit $3::int`,
    [ws, caseId, limit],
  );
}
