-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Who works at an organization. A hospital or a medical group sends its list, and the plan keeps every version of it.

set local search_path = credentialing;

-- One person at one place. A change ends the line and starts a new one.
create table roster_line (
  workspace_id    uuid not null,
  seq             bigint generated always as identity,
  id              uuid not null,
  organization_id text not null,
  npi             text not null check (npi ~ '^[0-9]{10}$'),
  name            text not null check (length(trim(name)) between 2 and 120),
  profession      text not null check (length(profession) <= 40),
  location_id     text not null,
  works_as        text not null check (works_as in ('independent', 'supervised', 'hospital', 'trainee')),
  -- In the directory that members see.
  listed          boolean not null,
  started_on      date not null,
  added_by        text not null,
  ended_on        date,
  ended_why       text check (ended_why in ('left', 'changed')),
  primary key (workspace_id, id),
  foreign key (workspace_id, organization_id) references provider on delete cascade,
  foreign key (workspace_id, organization_id, location_id) references provider_location (workspace_id, provider_id, location_id) on delete cascade,
  foreign key (workspace_id, added_by) references person deferrable initially deferred,
  check ((ended_on is null) = (ended_why is null)),
  -- Every physician needs a review of their own. There are too many ways to write one, so this is who can be supervised.
  check (works_as <> 'supervised' or profession ~ '^(RN|LPN|LVN|CNA|MA|CMA|RMA|PA|PA-C|NP|APRN|CNP|FNP|CNS|BSN|MSN|DNP|PT|PTA|OT|OTA|COTA|SLP|RT|RRT|RD|RDN|RPH|PHARMD|LCSW|LMSW|LPC|LMFT)(, (RN|LPN|LVN|CNA|MA|CMA|RMA|PA|PA-C|NP|APRN|CNP|FNP|CNS|BSN|MSN|DNP|PT|PTA|OT|OTA|COTA|SLP|RT|RRT|RD|RDN|RPH|PHARMD|LCSW|LMSW|LPC|LMFT))*$'),
  -- Whoever members can find in the directory needs a review.
  check (not listed or works_as in ('independent', 'hospital'))
);
create unique index one_line_at_a_time on roster_line (workspace_id, organization_id, npi, location_id) where ended_on is null;

create function guard_roster() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from provider where workspace_id = new.workspace_id and id = new.organization_id and kind = 'organization'
        and (new.works_as <> 'hospital' or facility_type = 'Hospital')
    ) then
      raise exception 'only an organization has a roster, and only a hospital has hospital staff' using errcode = 'check_violation';
    end if;
    if exists (select 1 from provider where workspace_id = new.workspace_id and npi = new.npi and kind = 'organization') then
      raise exception 'this number belongs to an organization, not to a person' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from workspace where id = old.workspace_id) then
      raise exception 'a line of a roster is ended, never removed' using errcode = 'restrict_violation';
    end if;
    return old;
  end if;
  -- Ending it is the one thing that can happen to a line, and only once.
  if old.ended_on is not null or new.ended_on is null
    or to_jsonb(new) - 'ended_on' - 'ended_why' is distinct from to_jsonb(old) - 'ended_on' - 'ended_why' then
    raise exception 'a line of a roster can only be ended' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_roster before insert or update or delete on roster_line for each row execute function guard_roster();
create trigger keep_all before truncate on roster_line for each statement execute function keep_history();

-- What the exclusion list said about people who are not in the network themselves. A clean answer opens no file, and it
-- still has to be on record: until there is one, nobody may see members.
create table staff_answer (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  id           uuid not null,
  npi          text not null check (npi ~ '^[0-9]{10}$'),
  -- The name that was looked up.
  name         text not null,
  asked_on     date not null,
  -- Null when the list did not answer.
  found        boolean,
  primary key (workspace_id, id)
);
create index on staff_answer (workspace_id, npi, seq);
create trigger add_only before update or delete on staff_answer for each row execute function add_only();
create trigger keep_all before truncate on staff_answer for each statement execute function keep_history();

-- An answer on the file of an organization is one of these as well, whichever command wrote it there.
create function note_staff_answer() returns trigger language plpgsql set search_path = credentialing as $$
begin
  insert into staff_answer (workspace_id, id, npi, name, asked_on, found)
  select new.workspace_id, gen_random_uuid(), l.npi, l.name, new.checked_on,
         case when new.outcome = 'answered' and jsonb_typeof(new.answer -> 'found') = 'boolean' then (new.answer ->> 'found')::boolean end
  from credential_case c join roster_line l on l.workspace_id = c.workspace_id and l.organization_id = c.provider_id
  where c.workspace_id = new.workspace_id and c.id = new.case_id and l.npi = new.target
  order by l.seq desc limit 1;
  return new;
end $$;
create trigger note_staff_answer after insert on source_check for each row when (new.requirement_id = 'staff_exclusion') execute function note_staff_answer();

-- Confirmed on the exclusion list on a file of their own, and not approved since.
create function excluded_person(ws uuid, number text) returns boolean language sql stable set search_path = credentialing as $$
  select exists (
    select 1 from provider p
      join credential_case c on c.workspace_id = p.workspace_id and c.provider_id = p.id
      join resolution r on r.workspace_id = c.workspace_id and r.case_id = c.id
    where p.workspace_id = ws and p.npi = number and p.kind = 'practitioner'
      and r.outcome = 'same_person' and r.finding_id like 'exclusion/%'
      and not exists (
        select 1 from credential_case later join decision d on d.workspace_id = later.workspace_id and d.case_id = later.id
        where later.workspace_id = ws and later.provider_id = p.id and d.outcome = 'approved' and d.decided_on > r.resolved_on
      )
  )
$$;

-- As in 003, with one exception. An excluded person rules out the place they work at for as long as they work there, and
-- the roster has to show that they left. An excluded provider or owner is never let through.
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
        and not (
          r.finding_id like 'staff_exclusion:%'
          and (
            select coalesce(bool_and(l.ended_on is not null and l.ended_on <= new.decided_on), false) from roster_line l
            where l.workspace_id = r.workspace_id and l.organization_id = c.provider_id and l.npi = substring(r.finding_id from '^staff_exclusion:([0-9]{10})/')
              and l.ended_why is distinct from 'changed'
          )
        )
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

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster'));
