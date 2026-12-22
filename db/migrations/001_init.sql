-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Countersign. Everything lives in a private schema that no public API exposes.
-- Every visitor to the demo gets a workspace of their own, and every key starts with it, so a row in one
-- workspace cannot point at a row in another.

create schema if not exists credentialing;
set local search_path to credentialing;

create table workspace (
  id         uuid primary key,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  opened_from text -- a hash that tells one address from another for a day, never the address
);
create index on workspace (last_used_at);

create table person (
  workspace_id uuid not null references workspace on delete cascade,
  id           text not null,
  name         text not null,
  role         text not null check (role in ('coordinator', 'medical_director', 'committee_chair', 'compliance', 'applicant')),
  case_id      text,
  primary key (workspace_id, id),
  -- An applicant belongs to exactly one file. Staff belong to none.
  check ((role = 'applicant') = (case_id is not null))
);

-- Profiles -------------------------------------------------------------------

create table provider (
  workspace_id  uuid not null references workspace on delete cascade,
  id            text not null,
  kind          text not null check (kind in ('practitioner', 'organization')),
  name          text not null,
  npi           text not null check (npi ~ '^[0-9]{10}$'),
  former_names  text[] not null default '{}',
  birth_date    date,
  profession    text check (profession in ('MD', 'DO', 'NP')),
  specialty     text,
  facility_type text,
  primary key (workspace_id, id),
  unique (workspace_id, npi),
  check (case kind
    when 'practitioner' then birth_date is not null and profession is not null and specialty is not null and facility_type is null
    else facility_type is not null and birth_date is null and profession is null
  end)
);

create table location (
  workspace_id   uuid not null references workspace on delete cascade,
  id             text not null,
  name           text not null,
  city           text not null,
  state          text not null check (state ~ '^[A-Z]{2}$'),
  tribal_program boolean not null default false,
  primary key (workspace_id, id)
);

create table provider_location (
  workspace_id uuid not null,
  provider_id  text not null,
  location_id  text not null,
  position     int not null,
  employed     boolean not null,
  primary key (workspace_id, provider_id, location_id),
  foreign key (workspace_id, provider_id) references provider on delete cascade,
  foreign key (workspace_id, location_id) references location on delete cascade
);

create table owner (
  workspace_id uuid not null,
  provider_id  text not null,
  id           text not null,
  name         text not null,
  share        numeric not null check (share > 0 and share <= 100),
  primary key (workspace_id, provider_id, id),
  foreign key (workspace_id, provider_id) references provider on delete cascade
);

-- The file and its evidence ----------------------------------------------------

create table credential_case (
  workspace_id uuid not null,
  id           text not null,
  provider_id  text not null,
  reason       text not null check (reason in ('initial', 'recredentialing', 'monitoring')),
  received_on  date not null,
  assigned_to  text not null,
  primary key (workspace_id, id),
  foreign key (workspace_id, provider_id) references provider on delete cascade,
  foreign key (workspace_id, assigned_to) references person deferrable initially deferred
);

create table document (
  workspace_id uuid not null,
  seq          bigint generated always as identity,
  id           text not null,
  case_id      text not null,
  kind         text not null,
  title        text not null,
  target       text,
  body         text not null,
  received_on  date not null,
  request_id   text, -- the request it answers
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade
);

create table reading (
  workspace_id uuid not null,
  seq          bigint generated always as identity,
  id           text not null,
  case_id      text not null,
  document_id  text not null,
  field        text not null,
  value        text not null,
  quote        text not null,
  read_by      text not null check (read_by in ('ai', 'person')),
  reader       text not null,
  grounded     boolean not null,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, document_id) references document on delete cascade
);

create table source_check (
  workspace_id   uuid not null,
  seq            bigint generated always as identity,
  id             text not null,
  case_id        text not null,
  requirement_id text not null,
  target         text,
  source         text not null,
  outcome        text not null check (outcome in ('answered', 'down')),
  answer         jsonb,
  checked_on     date not null,
  method         text not null check (method in ('automatic', 'by_hand')),
  reference      text,
  checked_by     text,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, checked_by) references person deferrable initially deferred,
  -- A source that is down has no answer, and an answer cannot be blank.
  check ((outcome = 'answered') = (answer is not null)),
  -- A check by hand names who did it and how.
  check (method = 'automatic' or (checked_by is not null and coalesce(length(trim(reference)), 0) >= 10))
);

create table line_review (
  workspace_id uuid not null,
  seq          bigint generated always as identity,
  id           text not null,
  case_id      text not null,
  line_id      text not null,
  fingerprint  text not null,
  reviewed_by  text not null,
  reviewed_on  date not null,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, reviewed_by) references person deferrable initially deferred
);

create table resolution (
  workspace_id   uuid not null,
  seq            bigint generated always as identity,
  id             text not null,
  case_id        text not null,
  finding_id     text not null,
  fingerprint    text not null,
  outcome        text not null check (outcome in ('explained', 'not_the_same_person', 'same_person', 'accepted_alternative', 'for_committee')),
  reason         text not null check (length(trim(reason)) >= 15),
  identity_check text,
  resolved_by    text not null,
  resolved_on    date not null,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, resolved_by) references person deferrable initially deferred,
  -- A name match is settled by checking the Social Security number, and by nothing else.
  check ((outcome in ('not_the_same_person', 'same_person')) = (identity_check is not null)),
  check (finding_id not like '%/possible_match' or outcome in ('not_the_same_person', 'same_person'))
);

create table applicant_request (
  workspace_id   uuid not null,
  seq            bigint generated always as identity,
  id             text not null,
  case_id        text not null,
  requirement_id text not null,
  target         text,
  message        text not null,
  sent_by        text not null,
  sent_on        date not null,
  due_on         date not null,
  primary key (workspace_id, id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, sent_by) references person deferrable initially deferred
);
alter table document add foreign key (workspace_id, request_id) references applicant_request deferrable initially deferred;

create table decision (
  workspace_id      uuid not null,
  case_id           text not null,
  outcome           text not null check (outcome in ('approved', 'declined')),
  route             text not null check (route in ('medical_director', 'committee')),
  decided_by        text not null,
  decided_on        date not null,
  reason            text not null check (length(trim(reason)) >= 15),
  grounds           text check (grounds in ('excluded', 'license', 'conduct', 'standards')),
  review_in_months  int check (review_in_months between 1 and 36),
  votes_for         int check (votes_for >= 0),
  votes_against     int check (votes_against >= 0),
  no_conflicts      boolean not null default false,
  fairness_reviewer text,
  evidence_hash     text not null,
  -- The whole file as it stood when it was signed.
  evidence          jsonb not null,
  primary key (workspace_id, case_id), -- one decision for each file
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, decided_by) references person deferrable initially deferred,
  foreign key (workspace_id, fairness_reviewer) references person deferrable initially deferred,
  check ((outcome = 'approved') = (review_in_months is not null)),
  check (outcome = 'approved' or (route = 'committee' and grounds is not null and fairness_reviewer is not null)),
  check (route = 'medical_director' or (no_conflicts and coalesce(votes_for + votes_against, 0) >= 3
         and case outcome when 'approved' then votes_for > votes_against else votes_against > votes_for end)),
  check (fairness_reviewer is distinct from decided_by)
);

-- After the decision -------------------------------------------------------------

create table membership (
  workspace_id   uuid not null,
  provider_id    text not null,
  status         text not null check (status in ('active', 'ended')),
  since          date not null,
  next_review_on date,
  ended_on       date,
  primary key (workspace_id, provider_id),
  foreign key (workspace_id, provider_id) references provider on delete cascade,
  check ((status = 'ended') = (ended_on is not null)),
  check (status = 'ended' or next_review_on is not null)
);

create table monitoring_run (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  id           text not null,
  ran_on       date not null,
  ran_by       text not null,
  providers    int not null,
  questions    int not null,
  -- One entry for each provider: what was asked and what came back.
  results      jsonb not null,
  primary key (workspace_id, id)
);

-- Who did what, when and why. Written in the same transaction as the change itself.
create table audit_event (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  at           timestamptz not null, -- demo time
  recorded_at  timestamptz not null default now(),
  actor        text not null, -- a person's id, or 'system'
  action       text not null,
  case_id      text,
  summary      text not null check (length(summary) > 0),
  detail       jsonb not null default '{}',
  primary key (workspace_id, seq)
);
create index on audit_event (workspace_id, case_id, seq);
create index on document (workspace_id, case_id, seq);
create index on reading (workspace_id, case_id, seq);
create index on source_check (workspace_id, case_id, seq);

-- Guards ---------------------------------------------------------------------------

-- Evidence is added to, never edited. A correction is a new row. Rows go away only when a whole demo
-- workspace is thrown away.
create function add_only() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from workspace where id = old.workspace_id) then
    return old;
  end if;
  raise exception '% rows cannot be changed or removed', tg_table_name using errcode = 'restrict_violation';
end $$;

do $$
declare t text;
begin
  foreach t in array array['document', 'reading', 'source_check', 'line_review', 'resolution', 'applicant_request', 'decision', 'monitoring_run', 'audit_event'] loop
    execute format('create trigger add_only before update or delete on credentialing.%I for each row execute function credentialing.add_only()', t);
  end loop;
end $$;

-- A decision is signed by the right person, and never by someone who worked on the file.
create function guard_decision() returns trigger language plpgsql set search_path = credentialing as $$
declare
  signer text;
  second text;
begin
  select role into signer from person where workspace_id = new.workspace_id and id = new.decided_by;
  if signer is distinct from 'committee_chair' and not (signer = 'medical_director' and new.route = 'medical_director') then
    raise exception 'a % cannot sign this decision', coalesce(signer, 'stranger') using errcode = 'insufficient_privilege';
  end if;
  select role into second from person where workspace_id = new.workspace_id and id = new.fairness_reviewer;
  if new.fairness_reviewer is not null and coalesce(second, '') not in ('medical_director', 'committee_chair') then
    raise exception 'a % cannot check a decision for discrimination', coalesce(second, 'stranger') using errcode = 'insufficient_privilege';
  end if;
  if exists (
    select 1 from (
      select reviewed_by as who from line_review where workspace_id = new.workspace_id and case_id = new.case_id
      union select resolved_by from resolution where workspace_id = new.workspace_id and case_id = new.case_id
      union select checked_by from source_check where workspace_id = new.workspace_id and case_id = new.case_id
      union select sent_by from applicant_request where workspace_id = new.workspace_id and case_id = new.case_id
      union select reader from reading where workspace_id = new.workspace_id and case_id = new.case_id and read_by = 'person'
    ) worked where who in (new.decided_by, new.fairness_reviewer)
  ) then
    raise exception 'someone who worked on a file cannot decide it' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard_decision before insert on decision for each row execute function guard_decision();

-- Once a file is decided, its evidence is closed.
create function guard_closed() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (select 1 from decision where workspace_id = new.workspace_id and case_id = new.case_id) then
    raise exception 'this file is decided and closed' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['document', 'reading', 'source_check', 'line_review', 'resolution', 'applicant_request'] loop
    execute format('create trigger guard_closed before insert on credentialing.%I for each row execute function credentialing.guard_closed()', t);
  end loop;
end $$;
