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
  check (entry ->> 'npi' = npi and entry -> 'place' ->> 'id' = location_id),
  check (coalesce(entry ->> 'status' in ('in_network', 'on_hold', 'do_not_pay', 'out'), false)),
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
  if (new.workspace_id, new.seq, new.id, new.npi, new.location_id, new.entry, new.case_id, new.made_on, new.told_at)
     is distinct from (old.workspace_id, old.seq, old.id, old.npi, old.location_id, old.entry, old.case_id, old.made_on, old.told_at)
     or (old.claims in ('not_needed', 'taken', 'replaced') and new.claims <> old.claims)
     or (old.receipt is not null and new.receipt is distinct from old.receipt) then
    raise exception 'what another system was told, and its receipt, stay as they are' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_network_change before update or delete on network_change for each row execute function guard_network_change();
create trigger keep_all before truncate on network_change for each statement execute function keep_history();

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
