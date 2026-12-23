-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- What people taught the AI: notes on how to read a kind of page, found again by how alike two pages are.

create extension if not exists vector with schema public;

set local search_path to credentialing, public;

create table lesson (
  workspace_id uuid not null references workspace on delete cascade,
  id           uuid not null,
  seq          bigint generated always as identity,
  read_id      uuid not null, -- the reading that went wrong
  scan         text not null, -- the page it was learned on
  field        text not null,
  note         text not null check (char_length(note) between 10 and 200),
  page_vector  vector(1024) not null, -- the words of that page as numbers. Pages that look alike get similar ones
  written_by   text not null,
  written_at   timestamptz not null, -- the desk's time
  primary key (workspace_id, id),
  foreign key (workspace_id, written_by) references person (workspace_id, id)
);

-- A note is used from the day a second person approves it to the day someone stops it.
create table lesson_step (
  workspace_id uuid not null references workspace on delete cascade,
  lesson_id    uuid not null,
  what         text not null check (what in ('approved', 'stopped')),
  person_id    text not null,
  at           timestamptz not null,
  primary key (workspace_id, lesson_id, what),
  foreign key (workspace_id, lesson_id) references lesson (workspace_id, id) on delete cascade,
  foreign key (workspace_id, person_id) references person (workspace_id, id)
);

create function second_person() returns trigger language plpgsql as $$
begin
  if new.what = 'approved' and exists (select from credentialing.lesson l where l.workspace_id = new.workspace_id and l.id = new.lesson_id and l.written_by = new.person_id) then
    raise exception 'Whoever wrote a note cannot approve it.';
  end if;
  return new;
end $$;
create trigger second_person before insert on lesson_step for each row execute function second_person();

create trigger add_only before update or delete on lesson for each row execute function add_only();
create trigger keep_all before truncate on lesson for each statement execute function keep_history();
create trigger add_only before update or delete on lesson_step for each row execute function add_only();
create trigger keep_all before truncate on lesson_step for each statement execute function keep_history();

-- Which notes an AI was given before it answered.
alter table page_answer add column notes uuid[] not null default '{}';
