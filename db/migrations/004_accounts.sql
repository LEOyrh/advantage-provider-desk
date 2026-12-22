-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Accounts for real people. They are separate from the demo: a demo copy has made-up people and no passwords.

set local search_path to credentialing;

create table account (
  id              text primary key,
  name            text not null check (length(name) between 1 and 200),
  email           text not null unique check (email = lower(email) and length(email) <= 254),
  email_confirmed boolean not null default false,
  picture         text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- How someone proves the account is theirs. A password is stored only as a slow hash.
create table credential (
  id            text primary key,
  account_id    text not null references account on delete cascade,
  method        text not null,
  subject       text not null,
  password_hash text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- The library expects these for signing in through another company. Nobody can here, so they stay empty.
  access_token             text check (access_token is null),
  refresh_token            text check (refresh_token is null),
  id_token                 text check (id_token is null),
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  unique (method, subject),
  check (method = 'credential' and password_hash is not null)
);
create index on credential (account_id);

create table account_session (
  id           text primary key,
  account_id   text not null references account on delete cascade,
  token        text not null unique,
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  -- The library has a place for these. They stay empty.
  address      text check (address is null),
  browser      text check (browser is null),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on account_session (account_id);

create table one_time_code (
  id         text primary key,
  identifier text not null,
  value      text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on one_time_code (identifier);

-- Who tried to get in, and what happened. It outlives the account, so it has no foreign key to it.
-- The marks tell one address or one email from another without storing either.
create table account_event (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  account_id text,
  what       text not null check (what in (
    'sign_up_asked', 'link_asked', 'reset_asked', 'mail_sent', 'sign_in_tried', 'refused',
    'confirmed', 'signed_in', 'signed_out', 'timed_out', 'password_changed', 'deleted'
  )),
  email_mark   text,
  address_mark text,
  -- The try or the request this came of. A refusal always names the one it refused, so it stops counting.
  about        bigint references account_event,
  check (what <> 'refused' or about is not null)
);
create index on account_event (email_mark, at);
create index on account_event (address_mark, at);
create index on account_event (at);
create index on account_event (about) where about is not null;

create trigger keep_history before update or delete on account_event for each row execute function keep_history();
create trigger keep_all before truncate on account_event for each statement execute function keep_history();
