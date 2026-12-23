-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- What the member directory and the claims system have to know, and what became of telling them.

set local search_path = credentialing;

-- What members need to know about a place, on top of its name. One place can belong to several providers.
create table place_contact (
  workspace_id uuid not null,
  location_id  text not null,
  street       text not null check (length(street) between 3 and 120),
  zip          text not null check (zip ~ '^[0-9]{5}$'),
  phone        text not null check (phone ~ '^[0-9]{10}$'),
  primary key (workspace_id, location_id),
  foreign key (workspace_id, location_id) references location on delete cascade
);

-- What members ask about a provider.
create table listing (
  workspace_id uuid not null,
  provider_id  text not null,
  accepting    boolean,
  languages    text[] not null default '{}' check (cardinality(languages) <= 8),
  sex          text check (sex in ('Female', 'Male')),
  primary key (workspace_id, provider_id),
  foreign key (workspace_id, provider_id) references provider on delete cascade
);

-- One row for each desk. Whoever works out what is new holds it, always after everything else.
create table feed (
  workspace_id uuid primary key references workspace on delete cascade,
  -- The address of the public directory. Nobody can guess it, and nothing on it is secret.
  directory_id uuid not null unique default gen_random_uuid()
);

-- One thing that both systems were told about one provider at one place. The last one is what counts.
create table network_change (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  id           uuid not null,
  npi          text not null check (npi ~ '^[0-9]{10}$'),
  location_id  text not null,
  -- All of it, so that it can be read years later whatever has changed since.
  entry        jsonb not null,
  -- The file it came from, if it came from one.
  case_id      text,
  made_on      date not null,
  -- Could members see a difference? The directory dates its records by this.
  for_members  boolean not null,
  -- The real clock, for programs that ask whether the directory has changed. made_on is the day on the desk.
  told_at      timestamptz not null default now(),
  -- How far claims is with it. The directory has it at once, because it is read here.
  claims       text not null check (claims in ('not_needed', 'waiting', 'taken', 'refused', 'replaced')),
  tries        int not null default 0,
  try_after    timestamptz not null default now(),
  answer       text,
  receipt      text,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  check (coalesce(entry ->> 'npi' = npi and entry -> 'place' ->> 'id' = location_id, false)),
  check (coalesce(entry ->> 'status' in ('in_network', 'on_hold', 'do_not_pay', 'out'), false)),
  check (coalesce(entry ->> 'since' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and jsonb_typeof(entry -> 'listed') = 'boolean', false)),
  -- Members cannot find someone who is out of the network, or whom nobody may pay.
  check (coalesce(entry ->> 'status' in ('in_network', 'on_hold') or entry -> 'listed' = 'false', false)),
  check ((claims = 'taken') = (receipt is not null)),
  check (claims <> 'refused' or answer is not null)
);
create index on network_change (workspace_id, npi, location_id, seq desc);
create index on network_change (try_after) where claims = 'waiting';

create function guard_network_change() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from workspace where id = old.workspace_id) then
      raise exception 'what another system was told is never removed' using errcode = 'restrict_violation';
    end if;
    return old;
  end if;
  if (new.workspace_id, new.seq, new.id, new.npi, new.location_id, new.entry, new.case_id, new.made_on, new.for_members, new.told_at)
     is distinct from (old.workspace_id, old.seq, old.id, old.npi, old.location_id, old.entry, old.case_id, old.made_on, old.for_members, old.told_at)
     or not (new.claims = old.claims
       or (old.claims = 'waiting' and new.claims in ('taken', 'refused', 'replaced'))
       or (old.claims = 'refused' and new.claims in ('waiting', 'replaced')))
     or (old.receipt is not null and new.receipt is distinct from old.receipt) then
    raise exception 'what another system was told, and its receipt, stay as they are' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_network_change before update or delete on network_change for each row execute function guard_network_change();
create trigger keep_all before truncate on network_change for each statement execute function keep_history();

-- The last change is the one with the highest number, so nobody may choose a number.
create function guard_order() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if new.seq is distinct from currval(pg_get_serial_sequence('credentialing.network_change', 'seq')) then
    raise exception 'the database gives out the number of a change' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_order before insert on network_change for each row execute function guard_order();

-- Nobody gets into the network by a message alone. There has to be a place in the network that came from a decision.
create function guard_in_network() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (
    select 1 from membership m join provider p on p.workspace_id = m.workspace_id and p.id = m.provider_id
    where m.workspace_id = new.workspace_id and p.npi = new.npi and m.status = 'active'
  ) then
    raise exception 'this provider has no place in the network' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger guard_in_network after insert on network_change deferrable initially deferred
  for each row when (new.entry ->> 'status' in ('in_network', 'on_hold')) execute function guard_in_network();

-- Nobody loses their place in the network while claims and the directory are left in the dark. Checked when everything
-- of one change is in.
create function guard_told() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from (
      select distinct on (c.location_id) c.entry ->> 'status' as status
      from network_change c join provider p on p.workspace_id = c.workspace_id and p.npi = c.npi
      where p.workspace_id = new.workspace_id and p.id = new.provider_id
      order by c.location_id, c.seq desc
    ) last where last.status in ('in_network', 'on_hold')
  ) then
    raise exception 'the directory and claims still have this provider in the network' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger guard_told after insert or update on membership deferrable initially deferred
  for each row when (new.status = 'ended') execute function guard_told();

-- Which name or action a person settled. The same one on a later answer does not have to be settled again, and one that a
-- later answer leaves out is not gone. Rows from before this do not have it.
alter table resolution add column same_as text;
-- The day the plan heard of a line. A list can say that somebody who had left was there all along.
alter table roster_line add column added_on date;

-- What somebody confirmed on a list about a provider or an owner, on a file of their own or on the file of a place where
-- they work. It is over on the day they are approved on a file of their own, if that is a later day. A nurse never has one.
-- For them it is over on the first later day on which the list has nothing under the name that was confirmed. Another name on
-- the roster proves nothing, and neither does a list that did not answer. Once it is over it stays over: if the list has the
-- name again, somebody has to compare it again.
create function confirmed_about(ws uuid, number text) returns table (line text, place text, confirmed_on date, on_file text, over_on date)
language sql stable set search_path = credentialing as $$
  select distinct on (found.line) found.line, found.place, found.confirmed_on, found.on_file, found.over_on from (
    select one.*, case
      when one.place is null or exists (select 1 from provider p where p.workspace_id = ws and p.npi = number and p.kind = 'practitioner') then (
        select min(d.decided_on) from credential_case later
          join provider p on p.workspace_id = later.workspace_id and p.id = later.provider_id
          join decision d on d.workspace_id = later.workspace_id and d.case_id = later.id
        where later.workspace_id = ws and p.npi = number and d.outcome = 'approved' and d.decided_on > one.confirmed_on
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

-- As in 013, and now it does not matter on whose file somebody confirmed it.
create or replace function excluded_person(ws uuid, number text) returns boolean language sql stable set search_path = credentialing as $$
  select exists (select 1 from confirmed_about(ws, number) where line = 'exclusion' and over_on is null)
$$;

-- Only what was said and compared after that day lets them back in: the list has nothing, or somebody compared the numbers
-- again and it has other people with that name. The file that confirmed it is never approved, see guard_evidence.
create function guard_confirmed_before() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from credential_case c
      join provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id
      cross join lateral confirmed_about(c.workspace_id, p.npi) w
      -- An owner who is gone has no line on the file.
      cross join lateral (
        select coalesce(bool_or(s.outcome = 'answered' and s.checked_on > w.confirmed_on
          and (s.answer -> 'found' = 'false' or exists (
            select 1 from resolution r
            where r.workspace_id = c.workspace_id and r.case_id = c.id and starts_with(r.finding_id, w.line || '/') and r.outcome = 'not_the_same_person' and r.resolved_on > w.confirmed_on
          ))), w.line like '%:%') as over
        from source_check s where s.workspace_id = c.workspace_id and s.case_id = c.id and s.requirement_id || coalesce(':' || s.target, '') = w.line
      ) since
    where c.workspace_id = new.workspace_id and c.id = new.case_id and w.on_file <> c.id and w.over_on is null and not since.over
  ) then
    raise exception 'somebody confirmed on an exclusion list on another file cannot be approved' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_confirmed_before before insert on decision for each row when (new.outcome = 'approved') execute function guard_confirmed_before();

-- As in 013, and a place is not held to someone on its roster any longer than it takes. Whoever still works there and is
-- on the list keeps it from being approved, whatever file says so. Once that is over, or they have left, nothing does.
-- Everybody else who was confirmed on this file still rules it out for good: the provider, and an owner.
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

-- The claims system of the demo. It belongs to someone else: this app talks to it through src/payer/claims.ts, and
-- reads nothing in here for itself.
create table claims_system (
  workspace_id uuid primary key references workspace on delete cascade,
  answers      boolean not null default true,
  receipts     int not null default 0
);
create table claims_record (
  workspace_id uuid not null references workspace on delete cascade,
  npi          text not null,
  place_id     text not null,
  name         text not null,
  place_name   text not null,
  status       text not null check (status in ('in_network', 'on_hold', 'do_not_pay', 'out')),
  since        date not null,
  version      bigint not null,
  primary key (workspace_id, npi, place_id)
);
create table claims_message (
  workspace_id uuid not null references workspace on delete cascade,
  id           uuid not null,
  receipt      text not null,
  primary key (workspace_id, id)
);

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster', 'feed'));

-- Desks from before this version get their row the first time it is needed.
insert into feed (workspace_id) select id from workspace;
insert into claims_system (workspace_id) select id from workspace;
