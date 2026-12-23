-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Applying again after a no, or after a place in the network has ended. It is a new file that knows the one before it.

set local search_path = credentialing;

alter table credential_case
  add column follows text,
  add foreign key (workspace_id, follows) references credential_case,
  add check (follows is null or (reason = 'initial' and follows <> id)),
  -- One application is followed by one. Whoever wants to try once more goes on from the newest.
  add unique (workspace_id, follows);

-- Only a closed file can be followed.
create function guard_follows() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if not exists (
    select from credential_case c join decision d on d.workspace_id = c.workspace_id and d.case_id = c.id
    where c.workspace_id = new.workspace_id and c.id = new.follows and c.provider_id = new.provider_id
  ) then
    raise exception 'A new application follows a decided file of the same provider';
  end if;
  return new;
end $$;
create trigger guard_follows before insert or update of follows on credential_case for each row when (new.follows is not null) execute function guard_follows();
