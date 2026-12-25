-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- The second reviewer of a decline signs for themselves. Until now the chair named one, and nobody asked that person.
-- The chair proposes a decline, and it becomes a decision when the person they named has confirmed it.

set local search_path = credentialing;

-- What the chair signed, and for which evidence.
create table proposed_decline (
  workspace_id  uuid not null,
  seq           bigint generated always as identity,
  id            uuid not null,
  case_id       text not null,
  proposed_by   text not null,
  proposed_on   date not null,
  reason        text not null check (length(trim(reason)) >= 15),
  grounds       text not null check (grounds in ('excluded', 'license', 'conduct', 'standards', 'unfinished')),
  votes_for     int not null check (votes_for >= 0),
  votes_against int not null check (votes_against > votes_for),
  no_conflicts  boolean not null check (no_conflicts),
  reviewer      text not null,
  evidence_hash text not null,
  primary key (workspace_id, id),
  unique (workspace_id, id, case_id),
  foreign key (workspace_id, case_id) references credential_case on delete cascade,
  foreign key (workspace_id, proposed_by) references person deferrable initially deferred,
  foreign key (workspace_id, reviewer) references person deferrable initially deferred,
  check (votes_for + votes_against >= 3),
  check (reviewer <> proposed_by)
);
create index on proposed_decline (workspace_id, case_id, seq);

-- How it ended, once. Without a row here it is waiting. When the evidence has changed, nobody has to sign that it is over.
create table proposed_decline_end (
  workspace_id uuid not null,
  proposal_id  uuid not null,
  case_id      text not null,
  kind         text not null check (kind in ('confirmed', 'sent_back', 'withdrawn', 'lapsed')),
  reason       text,
  ended_by     text,
  ended_on     date not null,
  primary key (workspace_id, proposal_id),
  foreign key (workspace_id, proposal_id, case_id) references proposed_decline (workspace_id, id, case_id) on delete cascade,
  foreign key (workspace_id, ended_by) references person deferrable initially deferred,
  check ((kind = 'lapsed') = (ended_by is null)),
  check ((kind = 'sent_back') = (reason is not null)),
  check (reason is null or length(trim(reason)) >= 15)
);

do $$
declare t text;
begin
  foreach t in array array['proposed_decline', 'proposed_decline_end'] loop
    execute format('create trigger add_only before update or delete on credentialing.%I for each row execute function credentialing.add_only()', t);
    execute format('create trigger keep_all before truncate on credentialing.%I for each statement execute function credentialing.keep_history()', t);
    execute format('create trigger guard_closed before insert on credentialing.%I for each row execute function credentialing.guard_closed()', t);
  end loop;
end $$;

create function waiting_decline(ws uuid, on_case text) returns boolean language sql stable set search_path = credentialing as $$
  select exists (
    select from proposed_decline p where p.workspace_id = ws and p.case_id = on_case
      and not exists (select from proposed_decline_end e where e.workspace_id = ws and e.proposal_id = p.id)
  )
$$;

-- Only the chair proposes, to somebody who could decide files, and one at a time. That neither of them worked on the file
-- is checked when it becomes a decision, by the guards from 001 and 012.
create function guard_proposal() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (select from person where workspace_id = new.workspace_id and id = new.proposed_by and role = 'committee_chair') then
    raise exception 'only the committee chair can propose a decline' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select from person where workspace_id = new.workspace_id and id = new.reviewer and role in ('medical_director', 'committee_chair')) then
    raise exception 'this person cannot check a decision for discrimination' using errcode = 'insufficient_privilege';
  end if;
  if waiting_decline(new.workspace_id, new.case_id) then
    raise exception 'a proposed decline of this file is waiting already' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard_proposal before insert on proposed_decline for each row execute function guard_proposal();

-- The person who was named answers, and the person who proposed it can withdraw it.
create function guard_proposal_end() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if new.kind <> 'lapsed' and not exists (
    select from proposed_decline p where p.workspace_id = new.workspace_id and p.id = new.proposal_id
      and new.ended_by = case new.kind when 'withdrawn' then p.proposed_by else p.reviewer end
  ) then
    raise exception 'only the second reviewer can answer a proposed decline, and only its chair can withdraw it' using errcode = 'insufficient_privilege';
  end if;
  if exists (select from proposed_decline p where p.workspace_id = new.workspace_id and p.id = new.proposal_id and new.ended_on < p.proposed_on) then
    raise exception 'a proposed decline cannot end before the day it was signed' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_proposal_end before insert on proposed_decline_end for each row execute function guard_proposal_end();

-- A decline has to be the last one that was proposed, word for word and for the same evidence, and the person it names
-- has to have confirmed it that day. The declines that are here already had no such step, and they stay as they are. It
-- runs after the insert, so an incomplete decision still hears first what is missing in it.
create function guard_second_review() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if new.outcome = 'approved' then
    if waiting_decline(new.workspace_id, new.case_id) then
      raise exception 'a proposed decline of this file is waiting for its second reviewer' using errcode = 'restrict_violation';
    end if;
    if new.route <> 'committee' and exists (select from proposed_decline where workspace_id = new.workspace_id and case_id = new.case_id) then
      raise exception 'the committee has voted on this file, so only the committee can decide it' using errcode = 'insufficient_privilege';
    end if;
  elsif not exists (
    select from (select * from proposed_decline where workspace_id = new.workspace_id and case_id = new.case_id order by seq desc limit 1) p
      join proposed_decline_end e on e.workspace_id = p.workspace_id and e.proposal_id = p.id
    where e.kind = 'confirmed' and e.ended_by = new.fairness_reviewer and e.ended_on = new.decided_on
      and (p.proposed_by, p.evidence_hash, p.reason, p.grounds, p.votes_for, p.votes_against)
        = (new.decided_by, new.evidence_hash, new.reason, new.grounds, new.votes_for, new.votes_against)
  ) then
    raise exception 'the second reviewer has not confirmed this decline' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard_second_review after insert on decision for each row execute function guard_second_review();

alter table notice drop constraint notice_kind_check;
alter table notice add constraint notice_kind_check
  check (kind in ('signed', 'asked', 'answered', 'ready', 'decided', 'source_down', 'deadline', 'found', 'invited', 'email_failed', 'escalated', 'replied', 'second_look', 'roster', 'feed', 'review', 'second_review', 'returned'));
