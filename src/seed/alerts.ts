// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * Sample alerts for a mock-up. Nothing monitors these events yet, and none of the data comes from the real site. It
 * shows what an administrator would see. The design is in docs/version-2/design.md.
 */

export interface SampleAlert {
  id: string;
  at: string;
  what: string;
  detail: string;
  /** The recipient. */
  to: string;
  /** What a person did about it. Null while the alert is open. */
  handled: { by: string; at: string; did: string } | null;
}

export const ALERTS: SampleAlert[] = [
  {
    id: "sign-in",
    at: "2026-12-28T14:41:00Z",
    what: "Ten wrong passwords on one account in 15 minutes",
    detail: "The account is locked for now. Its owner can still reset the password by email.",
    to: "Administrator",
    handled: null,
  },
  {
    id: "deadline",
    at: "2026-12-26T13:00:00Z",
    what: "A legal deadline is two days away",
    detail: "Samuel Arden has to be notified of missing items by December 28.",
    to: "Nora Pell and compliance",
    handled: null,
  },
  {
    id: "source",
    at: "2026-12-17T13:00:00Z",
    what: "A source has not responded for a day",
    detail: "Oklahoma Board of Osteopathic Examiners. One file is waiting for it: Owen Tillery.",
    to: "Ike Sandoval",
    handled: null,
  },
  {
    id: "data-bank",
    at: "2026-12-22T21:18:00Z",
    what: "One person opened 20 Data Bank results in an hour",
    detail: "Dr. Ingrid Lund. The usual number is two or three a day.",
    to: "Compliance",
    handled: { by: "Ruth Adair", at: "2026-12-22T22:05:00Z", did: "Confirmed with Dr. Lund. They were preparing files for the January committee, and every result belonged to one of those files." },
  },
  {
    id: "email",
    at: "2026-12-19T12:52:00Z",
    what: "Five emails failed in an hour",
    detail: "The email service did not respond. The emails are queued and will be sent again.",
    to: "Administrator",
    handled: { by: "Sam Whitlock", at: "2026-12-19T14:10:00Z", did: "The service was offline for 40 minutes. All five emails have been sent." },
  },
  {
    id: "evidence",
    at: "2026-12-15T16:30:00Z",
    what: "A decided file no longer matches its fingerprint",
    detail: "This was a test. One value was changed directly in a copy of the database.",
    to: "Administrator and compliance",
    handled: { by: "Sam Whitlock", at: "2026-12-15T16:44:00Z", did: "Found the changed value by comparing it with the evidence saved with the decision. Test closed." },
  },
];

/** The starting points from the design. */
export const RULES: { when: string; limit: string; to: string }[] = [
  { when: "A decided file no longer matches its fingerprint", limit: "Once", to: "Administrator and compliance" },
  { when: "Wrong passwords on one account", limit: "10 in 15 minutes", to: "Administrator" },
  { when: "One person opens Data Bank results", limit: "20 in an hour", to: "Compliance" },
  { when: "A source does not respond", limit: "24 hours", to: "The coordinator" },
  { when: "Emails fail", limit: "5 in an hour", to: "Administrator" },
  { when: "The AI budget is running low", limit: "80% used", to: "Administrator" },
  { when: "A legal deadline is approaching", limit: "2 days before", to: "The coordinator and compliance" },
  { when: "Monthly monitoring has not run", limit: "Day 28", to: "Compliance" },
];
