-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- The full review that opens by itself, and the end of one that nobody finishes.

set local search_path = credentialing;

-- The day the last full review runs out. It is written down once, when the file opens.
alter table credential_case
  add column due_on date,
  add check (due_on is null or reason = 'recredentialing');

-- Two decisions about somebody can be on one day, and it matters which one came last. The day still goes first: the ones
-- that are here already get their numbers in the order the table has them, and that is not always the order they came in.
alter table decision add column seq bigint generated always as identity;

alter table decision drop constraint decision_grounds_check;
alter table decision add constraint decision_grounds_check
  check (grounds in ('excluded', 'license', 'conduct', 'standards', 'unfinished'));

-- Somebody can lose their place for not finishing, and only when it is true: it was a full review, its day has come, and
-- something they had been asked for by a day that has passed never came. The evidence says which line still waits for
-- them, and the papers say whether they answered. A request that was over already does not count, and neither does one
-- about something else on the same line.
-- The problems that were open on the line when the request was sent. It counts for those and for nothing that came later.
-- The ones that are here already do not have it. They are all on first applications, where nobody can lose anything by it.
alter table applicant_request add column about text[];

-- A request is over for good once everything it was about is settled, or the paper is no longer needed, or there is a
-- newer one. If something goes wrong on the line later, that takes a request of its own, with time to answer it.
create table request_end (
  workspace_id uuid not null,
  request_id   text not null,
  case_id      text not null,
  ended_on     date not null,
  primary key (workspace_id, request_id),
  foreign key (workspace_id, request_id) references applicant_request on delete cascade,
  foreign key (workspace_id, case_id) references credential_case on delete cascade
);
create trigger add_only before update or delete on request_end for each row execute function add_only();
create trigger keep_all before truncate on request_end for each statement execute function keep_history();
create trigger guard_closed before insert on request_end for each row execute function guard_closed();

create function guard_unfinished() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (
    select from credential_case c join applicant_request r on r.workspace_id = c.workspace_id and r.case_id = c.id
    join jsonb_array_elements(new.evidence -> 'lines') line on line ->> 'id' = r.requirement_id || coalesce(':' || r.target, '')
    where c.workspace_id = new.workspace_id and c.id = new.case_id and c.due_on <= new.decided_on and r.due_on < new.decided_on
      and line ->> 'state' = 'with_applicant'
      and not exists (select from document d where d.workspace_id = r.workspace_id and d.request_id = r.id)
      and not exists (select from request_end e where e.workspace_id = r.workspace_id and e.request_id = r.id)
      and (r.about is null or not exists (
        select from jsonb_array_elements(line -> 'findings') f
        where f -> 'resolution' = 'null' and f ->> 'id' <> all (r.about)
          and (f ->> 'kind' in ('missing', 'unreadable') or (f ->> 'kind' in ('expired', 'out_of_date') and line -> 'check' = 'null'))
      ))
  ) then
    raise exception 'only a full review can be ended for not being finished, after its day and with a request that nobody answered in time' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_unfinished before insert on decision for each row when (new.grounds = 'unfinished') execute function guard_unfinished();

-- Whoever applies again after a no brings along what was wrong on the file before: the answers of the sources that somebody
-- has to weigh. Such a copy says what it said there, word for word, and it is never an answer for today.
alter table source_check
  add column copy_of text,
  add foreign key (workspace_id, copy_of) references source_check;
create function guard_copy() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (
    select from source_check o
      join credential_case a on a.workspace_id = o.workspace_id and a.id = o.case_id
      join credential_case b on b.workspace_id = o.workspace_id and b.id = new.case_id
      join decision d on d.workspace_id = a.workspace_id and d.case_id = a.id
    where o.workspace_id = new.workspace_id and o.id = new.copy_of and o.copy_of is null and a.id <> b.id and a.provider_id = b.provider_id and d.outcome = 'declined'
      -- Nobody may use a report of the Data Bank for another review. It keeps its reports, so it is asked again.
      and o.source <> 'npdb'
      and (o.requirement_id, o.target, o.source, o.outcome, o.answer, o.checked_on, o.method, o.reference, o.checked_by)
        is not distinct from (new.requirement_id, new.target, new.source, new.outcome, new.answer, new.checked_on, new.method, new.reference, new.checked_by)
  ) then
    raise exception 'a copy has to say what was said on a file about the same provider that ended with a no' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_copy before insert on source_check for each row when (new.copy_of is not null) execute function guard_copy();

-- The answer was kept when it was given. A copy is no new one.
drop trigger note_staff_answer on source_check;
create trigger note_staff_answer after insert on source_check for each row when (new.requirement_id = 'staff_exclusion' and new.copy_of is null) execute function note_staff_answer();

-- Whoever says that they have sold their part stays in the profile with nothing, until a person has seen proof.
alter table owner drop constraint owner_share_check;
alter table owner add constraint owner_share_check check (share >= 0 and share <= 100);

-- A person has seen proof on this file that the owner on this line has sold their part. Each sale is a problem of its own,
-- with the owner and the form in its id. Only the newest form counts: whoever sold, bought back and sold again needs new proof.
create function saw_sale(ws uuid, on_case text, line text) returns boolean language sql stable set search_path = credentialing as $$
  select exists (
    select from resolution r where r.workspace_id = ws and r.case_id = on_case and r.outcome = 'explained'
      and r.finding_id = replace(line, 'owner_exclusion:', 'facility_application/') || '/owner_gone/' || (
        select d.id from document d where d.workspace_id = ws and d.case_id = on_case and d.kind = 'ownership' order by d.received_on desc, d.seq desc limit 1
      )
  )
$$;

-- An owner who was confirmed on the list and has sold their part. A person has seen proof of it, they are not in the
-- profile, and the decision does not rest on a line about them.
create function has_sold(ws uuid, provider text, on_case text, line text, evidence jsonb) returns boolean language sql stable set search_path = credentialing as $$
  select saw_sale(ws, on_case, line)
    and not exists (select from owner o where o.workspace_id = ws and o.provider_id = provider and 'owner_exclusion:' || o.id = line)
    and not exists (select from jsonb_array_elements(evidence -> 'lines') l where l ->> 'id' = line)
$$;

-- As in 014. An approval from a later day ends what was confirmed. For an owner who has sold, so does one from the same
-- day: whoever signed it knew who they are, and that they own nothing any more.
create or replace function confirmed_about(ws uuid, number text) returns table (line text, place text, confirmed_on date, on_file text, over_on date)
language sql stable set search_path = credentialing as $$
  select distinct on (found.line) found.line, found.place, found.confirmed_on, found.on_file, found.over_on from (
    select one.*, case
      when one.place is null or exists (select 1 from provider p where p.workspace_id = ws and p.npi = number and p.kind = 'practitioner') then (
        select min(d.decided_on) from credential_case later
          join provider p on p.workspace_id = later.workspace_id and p.id = later.provider_id
          join decision d on d.workspace_id = later.workspace_id and d.case_id = later.id
        where later.workspace_id = ws and p.npi = number and d.outcome = 'approved'
          and (d.decided_on > one.confirmed_on or (d.decided_on = one.confirmed_on and saw_sale(ws, later.id, one.line)))
      )
      else (
        select min(later.asked_on) from staff_answer later
        where later.workspace_id = ws and later.npi = number and later.found = false and later.asked_on > one.confirmed_on
          and lower(later.name) = (
            select lower(s.name) from staff_answer s where s.workspace_id = ws and s.npi = number and s.found and s.asked_on <= one.confirmed_on
            -- Two places can have her under two names. It is about the one where somebody confirmed it.
            order by exists (select 1 from roster_line l where l.workspace_id = ws and l.npi = number and l.organization_id = one.at and lower(l.name) = lower(s.name)) desc, s.seq desc limit 1
          )
      ) end as over_on
    from (
      select split_part(r.finding_id, '/', 1) as line, null::text as place, null::text as at, r.resolved_on as confirmed_on, r.case_id as on_file from resolution r
        join credential_case c on c.workspace_id = r.workspace_id and c.id = r.case_id
        join provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id
      where r.workspace_id = ws and p.npi = number and r.outcome = 'same_person' and r.finding_id not like 'staff_exclusion:%'
      union all
      select 'exclusion', o.name, o.id, r.resolved_on, r.case_id from resolution r
        join credential_case c on c.workspace_id = r.workspace_id and c.id = r.case_id
        join provider o on o.workspace_id = c.workspace_id and o.id = c.provider_id
      where r.workspace_id = ws and r.outcome = 'same_person' and starts_with(r.finding_id, 'staff_exclusion:' || number || '/')
    ) one
  ) found
  order by found.line, (found.over_on is null) desc, found.confirmed_on desc
$$;

-- What a file is about, why it was opened and when it is due are true from the start. Only the coordinator can change.
create function guard_case() returns trigger language plpgsql as $$
begin
  if to_jsonb(new) - 'assigned_to' is distinct from to_jsonb(old) - 'assigned_to' then
    raise exception 'what a file is about cannot be changed' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_case before update on credential_case for each row execute function guard_case();

-- Somebody who starts over gets a new copy of the sample files. When this one was opened, and the ones it replaces.
alter table workspace add column opened_at timestamptz[] not null default array[now()];
update workspace set opened_at = array[created_at];

-- A plan that takes too long needs a second signature on the same review.
alter table signed_application drop constraint signed_application_pkey;
alter table signed_application add primary key (workspace_id, case_id, signed_at);

-- As in 014. An owner who was confirmed is not let off any more because the file says nothing about them. They have sold,
-- or the list has let them go.
create or replace function guard_confirmed_before() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from credential_case c
      join provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id
      cross join lateral confirmed_about(c.workspace_id, p.npi) w
      cross join lateral (
        select coalesce(bool_or(s.outcome = 'answered' and s.checked_on > w.confirmed_on
          and (s.answer -> 'found' = 'false' or exists (
            select 1 from resolution r
            where r.workspace_id = c.workspace_id and r.case_id = c.id and starts_with(r.finding_id, w.line || '/') and r.outcome = 'not_the_same_person' and r.resolved_on > w.confirmed_on
          ))), false) as over
        from source_check s where s.workspace_id = c.workspace_id and s.case_id = c.id and s.copy_of is null and s.requirement_id || coalesce(':' || s.target, '') = w.line
      ) since
    where c.workspace_id = new.workspace_id and c.id = new.case_id and w.on_file <> c.id and w.over_on is null and not since.over
      and not has_sold(c.workspace_id, c.provider_id, c.id, w.line, new.evidence)
  ) then
    raise exception 'somebody confirmed on an exclusion list on another file cannot be approved' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- As in 014. Everybody who was confirmed on this file still rules it out for good, except people on a roster, and an
-- owner who has sold.
create or replace function guard_evidence() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if jsonb_typeof(new.evidence -> 'lines') is distinct from 'array' or new.evidence -> 'lines' = '[]' then
    raise exception 'a decision has to carry the evidence it rests on' using errcode = 'check_violation';
  end if;
  if new.route = 'medical_director' and new.evidence ->> 'route' is distinct from 'medical_director' then
    raise exception 'a file that is not clean goes to the committee' using errcode = 'insufficient_privilege';
  end if;
  if new.outcome = 'approved' then
    if exists (select 1 from jsonb_array_elements(new.evidence -> 'lines') line where line ->> 'state' is distinct from 'done') then
      raise exception 'a file with anything open cannot be approved' using errcode = 'check_violation';
    end if;
    if exists (
      select 1 from resolution r join credential_case c on c.workspace_id = r.workspace_id and c.id = r.case_id
      where r.workspace_id = new.workspace_id and r.case_id = new.case_id and r.outcome = 'same_person'
        and not exists (
          select 1 from roster_line l
          where l.workspace_id = r.workspace_id and l.organization_id = c.provider_id and starts_with(r.finding_id, 'staff_exclusion:' || l.npi || '/')
        )
        and not has_sold(c.workspace_id, c.provider_id, c.id, split_part(r.finding_id, '/', 1), new.evidence)
    ) then
      raise exception 'a provider confirmed on an exclusion list cannot be approved' using errcode = 'check_violation';
    end if;
    if exists (
      select 1 from credential_case c join roster_line l on l.workspace_id = c.workspace_id and l.organization_id = c.provider_id
      where c.workspace_id = new.workspace_id and c.id = new.case_id
        and l.ended_why is distinct from 'changed' and (l.ended_on is null or l.ended_on > new.decided_on)
        and excluded_person(c.workspace_id, l.npi)
    ) then
      raise exception 'a place where a person from an exclusion list works cannot be approved' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

-- As in 012. A copy from an earlier file is not somebody who has looked again.
create or replace function guard_doubts() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.evidence -> 'lines') line
    join source_check c on c.workspace_id = new.workspace_id and c.case_id = new.case_id and c.id = line -> 'check' ->> 'id'
    where line ->> 'state' in ('done', 'barred') and c.method = 'by_hand' and not exists (
      select 1 from source_check other
      where other.workspace_id = c.workspace_id and other.case_id = c.case_id and other.requirement_id = c.requirement_id and other.copy_of is null
        and other.target is not distinct from c.target and other.method = 'by_hand' and other.checked_by <> c.checked_by)
  ) then
    raise exception 'a check by hand has to be repeated by a second person' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from escalation e where e.workspace_id = new.workspace_id and e.case_id = new.case_id
      and not exists (select 1 from escalation_reply r where r.workspace_id = e.workspace_id and r.escalation_id = e.id)
  ) then
    raise exception 'a colleague was asked about this file and has not answered' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from escalation_reply where workspace_id = new.workspace_id and case_id = new.case_id and kind = 'answered'
      and replied_by in (new.decided_by, new.fairness_reviewer)
  ) then
    raise exception 'someone who worked on a file cannot decide it' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster', 'feed', 'review'));
