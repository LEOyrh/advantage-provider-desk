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

-- Confirmed on the exclusion list on the file of a place where they work, and not over since. For a doctor or a nurse
-- practitioner it ends when they are approved on a file of their own. A nurse never has one. For them it ends when the
-- list was asked on a later day and the last thing it said is that it has nothing, under the name that was confirmed.
-- Another name on the roster proves nothing.
create function confirmed_at_work(ws uuid, number text) returns table (place text, confirmed_on date)
language sql stable set search_path = credentialing as $$
  select o.name, r.resolved_on from resolution r
    join credential_case c on c.workspace_id = r.workspace_id and c.id = r.case_id
    join provider o on o.workspace_id = c.workspace_id and o.id = c.provider_id
  where r.workspace_id = ws and r.outcome = 'same_person' and starts_with(r.finding_id, 'staff_exclusion:' || number || '/')
    and not exists (
      select 1 from credential_case later
        join provider p on p.workspace_id = later.workspace_id and p.id = later.provider_id
        join decision d on d.workspace_id = later.workspace_id and d.case_id = later.id
      where later.workspace_id = ws and p.npi = number and d.outcome = 'approved' and d.decided_on > r.resolved_on
    )
    and (
      exists (select 1 from provider p where p.workspace_id = ws and p.npi = number and p.kind = 'practitioner')
      or coalesce((
        select later.found from staff_answer later
        where later.workspace_id = ws and later.npi = number and later.found is not null and later.asked_on > r.resolved_on
          and lower(later.name) = (
            select lower(s.name) from staff_answer s where s.workspace_id = ws and s.npi = number and s.found and s.asked_on <= r.resolved_on order by s.seq desc limit 1
          )
        order by later.seq desc limit 1
      ), true)
    )
  order by r.resolved_on desc limit 1
$$;

-- As in 013, and now it does not matter on whose file somebody confirmed it.
create or replace function excluded_person(ws uuid, number text) returns boolean language sql stable set search_path = credentialing as $$
  select exists (select 1 from confirmed_at_work(ws, number)) or exists (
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

-- Only a look at the list from a later day lets them back in: it has nothing, or somebody compared the numbers again and it
-- has other people with that name.
create function guard_confirmed_at_work() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from credential_case c
      join provider p on p.workspace_id = c.workspace_id and p.id = c.provider_id
      cross join lateral confirmed_at_work(c.workspace_id, p.npi) w
    where c.workspace_id = new.workspace_id and c.id = new.case_id and p.kind = 'practitioner'
      and not exists (
        select 1 from source_check s
        where s.workspace_id = c.workspace_id and s.case_id = c.id and s.requirement_id = 'exclusion' and s.outcome = 'answered' and s.checked_on > w.confirmed_on
          and (s.answer -> 'found' = 'false' or exists (
            select 1 from resolution r
            where r.workspace_id = s.workspace_id and r.case_id = s.case_id and r.finding_id like 'exclusion/%' and r.outcome = 'not_the_same_person' and r.resolved_on >= s.checked_on
          ))
      )
  ) then
    raise exception 'somebody confirmed on the exclusion list at a place where they work cannot be approved' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_confirmed_at_work before insert on decision for each row when (new.outcome = 'approved') execute function guard_confirmed_at_work();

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
