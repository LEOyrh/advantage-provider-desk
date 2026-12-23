-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Pages the AI reads while you watch.

set local search_path to credentialing;

-- What each reader said about a page, word for word. A second reader and a person add their own row next to the first.
create table page_answer (
  workspace_id uuid not null references workspace on delete cascade,
  seq          bigint generated always as identity,
  read_id      uuid not null, -- one page, read once
  scan         text not null,
  step         text not null check (step in ('first', 'second', 'person')),
  reader       text not null, -- a model, or a person
  how          text not null check (how in ('live', 'recorded', 'person')),
  said         jsonb not null,
  ms           integer,
  tokens_in    integer,
  tokens_out   integer,
  at           timestamptz not null, -- the desk's time
  recorded_at  timestamptz not null default now(),
  primary key (workspace_id, seq)
);
create index on page_answer (workspace_id, scan, seq);
-- Each reader answers once.
create unique index on page_answer (workspace_id, read_id, step) where step <> 'person';

create trigger add_only before update or delete on page_answer for each row execute function add_only();
create trigger keep_all before truncate on page_answer for each statement execute function keep_history();

-- Every call that costs money, counted before it is made. It outlives the desk, so starting over does not reset it.
create table model_call (
  id           bigint generated always as identity primary key,
  workspace_id uuid references workspace on delete set null,
  opened_from  text, -- a mark for the address, never the address
  model        text not null,
  called_at    timestamptz not null default now()
);
create index on model_call (called_at);
create index on model_call (workspace_id);
