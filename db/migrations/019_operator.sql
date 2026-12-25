-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Who operates an organization, if it is one that federal law has rules of its own for (25 U.S.C. 1647a and 5321(d)).
-- Null for everybody else, and for whoever applied before anybody asked.

set local search_path = credentialing;

alter table provider add column operated_by text check (operated_by is null or (kind = 'organization' and operated_by in ('ihs', 'tribe', 'urban')));
