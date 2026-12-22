-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- An account can fill in an application, sign it, and see it arrive on a desk of its own.

set local search_path to credentialing;

-- A desk that belongs to an account. It has no sample files, and only that account can open it.
alter table workspace add column account_id text unique references account on delete cascade;
-- How often this desk asked the NPI registry, so that nobody can keep it busy through us.
alter table workspace add column lookups integer not null default 0;

-- What someone has answered so far. One at a time, and gone once it is signed.
create table application_draft (
  account_id text primary key references account on delete cascade,
  answers    jsonb not null default '{}',
  -- What the NPI registry said about the number, asked by the server. The applicant cannot write here.
  registry   jsonb,
  -- How many different numbers the registry was asked about for this draft.
  lookups    integer not null default 0,
  saved_at   timestamptz not null default now()
);

-- What was signed, exactly as it was. The account has no foreign key: a plan has to keep a signed application
-- even when the account behind it is gone. Here the desk goes with the account, and this goes with the desk.
create table signed_application (
  workspace_id      uuid not null,
  case_id           text not null,
  account_id        text not null,
  typed_name        text not null,
  statement_version text not null,
  statement         text not null,
  answers           jsonb not null,
  document          text not null,
  signed_at         timestamptz not null,
  address_mark      text,
  hash              text not null check (hash ~ '^[0-9a-f]{64}$'),
  primary key (workspace_id, case_id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade
);
create index on signed_application (account_id);
create trigger add_only before update or delete on signed_application for each row execute function add_only();
create trigger keep_all before truncate on signed_application for each statement execute function keep_history();

-- Entering the password again, to sign, is a way in like any other.
alter table account_event drop constraint account_event_what_check;
alter table account_event add constraint account_event_what_check check (what in (
  'sign_up_asked', 'link_asked', 'reset_asked', 'mail_sent', 'sign_in_tried', 'refused',
  'confirmed', 'signed_in', 'signed_out', 'timed_out', 'password_changed', 'password_confirmed', 'deleted'
));
