-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Who looked. The log so far has every change. An auditor also asks who opened a file and who was turned away.

set local search_path to credentialing;

create table access_event (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  at           timestamptz not null, -- the desk's time
  recorded_at  timestamptz not null default now(),
  person_id    text not null,
  role         text not null, -- as it was then
  what         text not null check (what in ('opened', 'refused', 'acted_as', 'downloaded')),
  case_id      text,
  summary      text not null check (length(summary) > 0),
  primary key (workspace_id, seq),
  foreign key (workspace_id, person_id) references person,
  foreign key (workspace_id, case_id) references credential_case
);
create index on access_event (workspace_id, person_id, recorded_at);
create index on access_event (workspace_id, case_id, seq);

create trigger add_only before update or delete on access_event for each row execute function add_only();
create trigger keep_all before truncate on access_event for each statement execute function keep_history();
