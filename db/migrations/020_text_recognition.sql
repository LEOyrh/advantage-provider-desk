-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Text recognition runs live now, so each reading of a page keeps the words it found and where they are.

set local search_path = credentialing;

alter table page_answer drop constraint page_answer_step_check;
alter table page_answer add constraint page_answer_step_check check (step in ('first', 'text', 'second', 'person'));
