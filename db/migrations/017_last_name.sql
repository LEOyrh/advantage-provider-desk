-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Which part of a provider's name is the last name. Only a person can say. Null until somebody has.

set local search_path = credentialing;

alter table listing add column last_name text check (last_name <> '');
