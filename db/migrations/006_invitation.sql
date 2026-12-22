-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Staff who recruit look a provider up, invite them, and see how far they are. Never what they answered.

set local search_path to credentialing;

alter table person drop constraint person_role_check;
alter table person add constraint person_role_check check (role in ('coordinator', 'medical_director', 'committee_chair', 'compliance', 'recruiter', 'applicant'));
insert into person (workspace_id, id, name, role) select id, 'tessa', 'Tessa Boone', 'recruiter' from workspace;

-- How often this desk asked the registry, so that nobody can keep it busy through us.
alter table workspace add column lookups integer not null default 0;

create table invitation (
  workspace_id uuid not null references workspace on delete cascade,
  id           uuid not null,
  -- From the public registry, except for made-up doctors.
  npi          text not null check (npi ~ '^[0-9]{10}$'),
  name         text not null check (length(name) between 1 and 120),
  profession   text not null check (profession in ('', 'MD', 'DO', 'NP')),
  specialty    text not null check (length(specialty) <= 120),
  city         text not null check (length(city) <= 120),
  invited_by   text not null,
  invited_at   timestamptz not null default now(),
  -- The link holds a code. Only its hash is kept, so nobody can take a working link from this table.
  code_hash    text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  account_id   text references account on delete set null,
  started_at   timestamptz,
  -- Where they are. All the yes-or-no questions share one word: knowing which one someone stopped at would give the answer away.
  part         text check (part in ('npi', 'you', 'place', 'work', 'questions', 'sign')),
  moved_at     timestamptz,
  sent_at      timestamptz,
  -- Never "declined". Whoever recruited them is told to ask credentialing.
  outcome      text check (outcome in ('approved', 'decided')),
  primary key (workspace_id, id),
  unique (workspace_id, npi),
  foreign key (workspace_id, invited_by) references person,
  check ((started_at is null) = (part is null) and (started_at is null) = (moved_at is null)),
  check (sent_at is null or started_at is not null),
  check (outcome is null or sent_at is not null)
);
create index on invitation (account_id);
