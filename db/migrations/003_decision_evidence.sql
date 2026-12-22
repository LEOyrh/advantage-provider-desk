-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- A decision has to agree with the evidence stored inside it. Before this, the database took the app's word for it.

set local search_path = credentialing;

create function guard_evidence() returns trigger language plpgsql set search_path = credentialing as $$
begin
  if jsonb_typeof(new.evidence -> 'lines') is distinct from 'array' or new.evidence -> 'lines' = '[]' then
    raise exception 'a decision has to carry the evidence it rests on' using errcode = 'check_violation';
  end if;
  if new.route = 'medical_director' and new.evidence ->> 'route' is distinct from 'medical_director' then
    raise exception 'a file that is not clean goes to the committee' using errcode = 'insufficient_privilege';
  end if;
  if new.outcome = 'approved' then
    if exists (select 1 from jsonb_array_elements(new.evidence -> 'lines') line where line ->> 'state' is distinct from 'done') then
      raise exception 'a file with anything open cannot be approved' using errcode = 'check_violation';
    end if;
    -- This one does not depend on what the app wrote. The person who compared the numbers left their own row.
    if exists (select 1 from resolution where workspace_id = new.workspace_id and case_id = new.case_id and outcome = 'same_person') then
      raise exception 'a provider confirmed on an exclusion list cannot be approved' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger guard_evidence before insert on decision for each row execute function guard_evidence();

-- An identity check says how someone compared the number. An empty one says nothing.
alter table resolution add check (identity_check is null or length(trim(identity_check)) >= 10);

-- The guards on evidence run once for each row, and emptying a whole table touches no rows.
do $$
declare t text;
begin
  foreach t in array array['document', 'reading', 'source_check', 'line_review', 'resolution', 'applicant_request', 'decision', 'monitoring_run', 'audit_event', 'deployment'] loop
    execute format('create trigger keep_all before truncate on credentialing.%I for each statement execute function credentialing.keep_history()', t);
  end loop;
end $$;
