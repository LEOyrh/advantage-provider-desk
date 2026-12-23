-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Everyone involved hears about a change. The notice is saved together with the change, and so is the email it needs.
-- Sending comes later, so an email service that is down never holds up a decision or loses an email.

set local search_path to credentialing;

-- An email that has to go out. What it says is worked out when it is sent. No address and no words are kept here.
create table outbox (
  id             uuid primary key, -- also sent along, so the email service drops a second copy
  account_id     text not null references account on delete cascade,
  says           text not null check (says in ('news', 'asks', 'password')),
  written_at     timestamptz not null default now(),
  tries          int not null default 0,
  first_tried_at timestamptz,
  try_after      timestamptz not null default now(),
  sent_at        timestamptz,
  gave_up_at     timestamptz,
  failed_because text,
  check (sent_at is null or gave_up_at is null),
  check ((tries = 0) = (first_tried_at is null))
);
create index on outbox (try_after) where sent_at is null and gave_up_at is null;
create index on outbox (account_id);

-- What one person was told, and when they opened it.
create table notice (
  workspace_id uuid not null references workspace on delete cascade,
  id           uuid not null,
  seq          bigint generated always as identity,
  person_id    text not null,
  kind         text not null check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed')),
  case_id      text,
  about        text not null,
  says         text not null check (length(says) > 0),
  at           timestamptz not null, -- the desk's time
  read_at      timestamptz, -- the desk's time
  outbox_id    uuid references outbox on delete set null, -- several can share one email
  primary key (workspace_id, id),
  unique (workspace_id, person_id, kind, about),
  foreign key (workspace_id, person_id) references person,
  foreign key (workspace_id, case_id) references credential_case
);
create index on notice (workspace_id, person_id, seq);
create index on notice (workspace_id, case_id, seq);
create index on notice (outbox_id);

-- The day this desk was last looked over for deadlines.
alter table workspace add column reminded_on date;

-- What someone was told stays as it was, and so does the first time they opened it. It goes with the desk. What an
-- inviter was told about someone also goes when that person deletes their account.
create function keep_notice() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from workspace where id = old.workspace_id)
       or (old.kind = 'invited' and not exists (select 1 from invitation_progress where workspace_id = old.workspace_id and invitation_id::text = split_part(old.about, ' ', 1))) then
      return old;
    end if;
  elsif to_jsonb(new) - array['read_at', 'outbox_id'] = to_jsonb(old) - array['read_at', 'outbox_id'] and (old.read_at is null or new.read_at = old.read_at) then
    return new;
  end if;
  raise exception 'what someone was told cannot be changed or removed' using errcode = 'restrict_violation';
end $$;
create trigger keep_notice before update or delete on notice for each row execute function keep_notice();
create trigger keep_all before truncate on notice for each statement execute function keep_history();

create function forget_invited() returns trigger language plpgsql set search_path = credentialing as $$
begin
  delete from notice where workspace_id = old.workspace_id and kind = 'invited' and split_part(about, ' ', 1) = old.invitation_id::text;
  return old;
end $$;
create trigger forget_invited after delete on invitation_progress for each row execute function forget_invited();

-- The sign-in library saves a new password in a statement of its own. The email about it is written in that same
-- statement, so there is no new password without one. Accounts for looking around have no address.
create function tell_owner() returns trigger language plpgsql set search_path = credentialing as $$
begin
  insert into outbox (id, account_id, says) select gen_random_uuid(), id, 'password' from account where id = new.account_id and email not like '%@trial.invalid';
  return new;
end $$;
create trigger tell_owner after update of password_hash on credential for each row when (old.password_hash is distinct from new.password_hash) execute function tell_owner();

-- Notices are counted apart from links, so that news cannot use up the emails for a lost password.
alter table account_event drop constraint account_event_what_check;
alter table account_event add constraint account_event_what_check check (what in (
  'sign_up_asked', 'link_asked', 'reset_asked', 'trial_opened', 'mail_sent', 'notice_sent', 'sign_in_tried', 'refused',
  'confirmed', 'signed_in', 'signed_out', 'timed_out', 'password_changed', 'password_confirmed', 'deleted'
));
