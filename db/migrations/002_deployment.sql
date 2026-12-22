-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- When each version went live. Belongs to the site, not to any visitor's workspace.

set local search_path = credentialing;

create table deployment (
  id          text primary key,
  version     text not null check (length(version) > 0),
  commit      text,
  message     text,
  deployed_at timestamptz not null default now()
);

create function keep_history() returns trigger language plpgsql set search_path = credentialing as $$
begin
  raise exception '% rows cannot be changed or removed', tg_table_name using errcode = 'restrict_violation';
end $$;
create trigger keep_history before update or delete on deployment for each row execute function keep_history();
