-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- What to do when something fails and the usual steps are used up: ask a named colleague, who has a day to answer by.
-- And what one person checked by hand counts once a second person has checked the same.

set local search_path = credentialing;

-- A question about one line of a file, for one person.
create table escalation (
  workspace_id uuid not null,
  seq          bigint generated always as identity,
  id           uuid not null,
  case_id      text not null,
  line_id      text not null,
  to_person    text not null,
  question     text not null check (length(trim(question)) between 15 and 500),
  asked_by     text not null,
  asked_on     date not null,
  due_on       date not null,
  primary key (workspace_id, id),
  unique (workspace_id, id, case_id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, to_person) references person deferrable initially deferred,
  foreign key (workspace_id, asked_by) references person deferrable initially deferred,
  check (to_person <> asked_by),
  check (due_on >= asked_on)
);
create index on escalation (workspace_id, case_id, seq);

-- One reply for each question: the answer, or the question was taken back.
create table escalation_reply (
  workspace_id  uuid not null,
  escalation_id uuid not null,
  case_id       text not null,
  kind          text not null check (kind in ('answered', 'taken_back')),
  says          text,
  replied_by    text not null,
  replied_on    date not null,
  primary key (workspace_id, escalation_id),
  foreign key (workspace_id, escalation_id, case_id) references escalation (workspace_id, id, case_id) on delete cascade,
  foreign key (workspace_id, replied_by) references person deferrable initially deferred,
  check ((kind = 'answered') = (says is not null)),
  check (says is null or length(trim(says)) >= 15)
);

create function asked_person() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if new.kind = 'answered' and not exists (select 1 from escalation where workspace_id = new.workspace_id and id = new.escalation_id and to_person = new.replied_by) then
    raise exception 'only the person who was asked can answer' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger asked_person before insert on escalation_reply for each row execute function asked_person();

do $$
declare t text;
begin
  foreach t in array array['escalation', 'escalation_reply'] loop
    execute format('create trigger add_only before update or delete on credentialing.%I for each row execute function credentialing.add_only()', t);
    execute format('create trigger keep_all before truncate on credentialing.%I for each statement execute function credentialing.keep_history()', t);
    execute format('create trigger guard_closed before insert on credentialing.%I for each row execute function credentialing.guard_closed()', t);
  end loop;
end $$;

-- Two more things a decision has to agree with. Which check by hand a line rests on comes from the evidence. That a
-- second person repeated it, and that no question is open, is looked up in the tables.
create function guard_doubts() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.evidence -> 'lines') line
    join source_check c on c.workspace_id = new.workspace_id and c.case_id = new.case_id and c.id = line -> 'check' ->> 'id'
    where line ->> 'state' in ('done', 'barred') and c.method = 'by_hand' and not exists (
      select 1 from source_check other
      where other.workspace_id = c.workspace_id and other.case_id = c.case_id and other.requirement_id = c.requirement_id
        and other.target is not distinct from c.target and other.method = 'by_hand' and other.checked_by <> c.checked_by)
  ) then
    raise exception 'a check by hand has to be repeated by a second person' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from escalation e where e.workspace_id = new.workspace_id and e.case_id = new.case_id
      and not exists (select 1 from escalation_reply r where r.workspace_id = e.workspace_id and r.escalation_id = e.id)
  ) then
    raise exception 'a colleague was asked about this file and has not answered' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from escalation_reply where workspace_id = new.workspace_id and case_id = new.case_id and kind = 'answered'
      and replied_by in (new.decided_by, new.fairness_reviewer)
  ) then
    raise exception 'someone who worked on a file cannot decide it' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard_doubts before insert on decision for each row execute function guard_doubts();

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look'));
