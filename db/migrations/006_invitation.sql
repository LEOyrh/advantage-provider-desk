-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Staff who recruit look a provider up, invite them, and see how far they are. Never what they answered.

set local search_path to credentialing;

alter table person drop constraint person_role_check;
alter table person add constraint person_role_check check (role in ('coordinator', 'medical_director', 'committee_chair', 'compliance', 'recruiter', 'applicant'));
insert into person (workspace_id, id, name, role) select id, 'tessa', 'Tessa Boone', 'recruiter' from workspace;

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
  invited_on   date not null,
  -- The link holds a code. Only its hash is kept, so nobody can take a working link from this table.
  code_hash    text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  primary key (workspace_id, id),
  unique (workspace_id, npi),
  foreign key (workspace_id, invited_by) references person
);

-- What came of an invitation. It belongs to the account that started, and goes when the account goes.
create table invitation_progress (
  workspace_id  uuid not null,
  invitation_id uuid not null,
  -- Only the sample invitations have none.
  account_id    text references account on delete cascade,
  npi           text not null,
  -- The link they came with. A newer link can be used by someone else, so whoever got hold of a lost one does not keep the invitation.
  code_hash     text not null,
  -- Where they are. All the yes-or-no questions share one word: knowing which one someone stopped at would give the answer away.
  part          text not null check (part in ('npi', 'you', 'place', 'work', 'questions', 'sign')),
  -- Days. With the time of day, someone could count the answers as they come in.
  moved_on      date not null,
  sent_on       date,
  -- And not how. Whoever recruited them would know a "no" by the missing "yes".
  decided       boolean not null default false,
  primary key (workspace_id, invitation_id),
  foreign key (workspace_id, invitation_id) references invitation on delete cascade,
  -- One application is followed from one desk.
  unique (account_id, npi),
  check (not decided or sent_on is not null)
);
