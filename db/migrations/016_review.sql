-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- The full review that opens by itself, and the end of one that nobody finishes.

set local search_path = credentialing;

-- The day the last full review runs out. It is written down once, when the file opens.
alter table credential_case
  add column due_on date,
  add check (due_on is null or reason = 'recredentialing');

alter table decision drop constraint decision_grounds_check;
alter table decision add constraint decision_grounds_check
  check (grounds in ('excluded', 'license', 'conduct', 'standards', 'unfinished'));

-- Somebody can lose their place for not finishing, and only when it is true: it was a full review, its day has come, and
-- they had been asked for something by a day that has passed.
create function guard_unfinished() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (
    select from credential_case c join applicant_request r on r.workspace_id = c.workspace_id and r.case_id = c.id
    where c.workspace_id = new.workspace_id and c.id = new.case_id and c.due_on <= new.decided_on and r.due_on < new.decided_on
  ) then
    raise exception 'only a full review can be ended for not being finished, after its day and after a request that has passed' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_unfinished before insert on decision for each row when (new.grounds = 'unfinished') execute function guard_unfinished();

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster', 'feed', 'review'));
