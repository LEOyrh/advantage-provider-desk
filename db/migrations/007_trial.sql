-- Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
-- Someone can look around the application without an email. Each such account is a line in the log, so they can be counted.

set local search_path to credentialing;

alter table account_event drop constraint account_event_what_check;
alter table account_event add constraint account_event_what_check check (what in (
  'sign_up_asked', 'link_asked', 'reset_asked', 'trial_opened', 'mail_sent', 'sign_in_tried', 'refused',
  'confirmed', 'signed_in', 'signed_out', 'timed_out', 'password_changed', 'password_confirmed', 'deleted'
));
