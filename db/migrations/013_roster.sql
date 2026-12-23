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
  -- Every physician needs a review of their own, so nobody can list one as supervised to get around it.
  check (works_as <> 'supervised' or upper(profession) not in ('MD', 'DO'))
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
          )
        )
    ) then
      raise exception 'a provider confirmed on an exclusion list cannot be approved' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster'));
