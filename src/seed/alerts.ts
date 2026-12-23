// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/**
 * A mock-up. Nothing watches for these yet, and nothing here comes from the real site. It shows what whoever runs this
 * would see. The design is in docs/version-2/design.md.
 */

export interface SampleAlert {
  id: string;
  at: string;
  what: string;
  detail: string;
  /** Who gets it. */
  to: string;
  /** What somebody did about it. Null while it waits. */
  handled: { by: string; at: string; did: string } | null;
}

export const ALERTS: SampleAlert[] = [
  {
    id: "sign-in",
    at: "2026-12-28T14:41:00Z",
    what: "Ten wrong passwords on one account in 15 minutes",
    detail: "The account takes no more tries for now. Its owner can still set a new password by email.",
    to: "Administrator",
    handled: null,
  },
  {
    id: "deadline",
    at: "2026-12-26T13:00:00Z",
    what: "A legal deadline is two days away",
    detail: "Samuel Arden has to be told what is missing by December 28.",
    to: "Nora Pell and compliance",
    handled: null,
  },
  {
    id: "source",
    at: "2026-12-17T13:00:00Z",
    what: "A source has not answered for a day",
    detail: "Oklahoma Board of Osteopathic Examiners. One file waits for it: Owen Tillery.",
    to: "Ike Sandoval",
    handled: null,
  },
  {
    id: "data-bank",
    at: "2026-12-22T21:18:00Z",
    what: "One person opened 20 Data Bank results in an hour",
    detail: "Dr. Ingrid Lund. On a usual day it is two or three.",
    to: "Compliance",
    handled: { by: "Ruth Adair", at: "2026-12-22T22:05:00Z", did: "Asked them. They were preparing the files for the January committee, and each one was on its list." },
  },
  {
    id: "email",
    at: "2026-12-19T12:52:00Z",
    what: "Five emails failed in an hour",
    detail: "The email service did not answer. The emails wait and are tried again.",
    to: "Administrator",
    handled: { by: "Sam Whitlock", at: "2026-12-19T14:10:00Z", did: "The service was down for 40 minutes. All five have gone out since." },
  },
  {
    id: "evidence",
    at: "2026-12-15T16:30:00Z",
    what: "A decided file no longer matches its fingerprint",
    detail: "A practice run: one value was changed on purpose, around the app, in a copy.",
    to: "Administrator and compliance",
    handled: { by: "Sam Whitlock", at: "2026-12-15T16:44:00Z", did: "Found the changed value by comparing it with the evidence saved in the decision. Practice run closed." },
  },
];

/** The starting points from the design. */
export const RULES: { when: string; limit: string; to: string }[] = [
  { when: "A decided file no longer matches its fingerprint", limit: "Once", to: "Administrator and compliance" },
  { when: "Wrong passwords on one account", limit: "10 in 15 minutes", to: "Administrator" },
  { when: "One person opens Data Bank results", limit: "20 in an hour", to: "Compliance" },
  { when: "A source does not answer", limit: "24 hours", to: "The coordinator" },
  { when: "Emails fail", limit: "5 in an hour", to: "Administrator" },
  { when: "The AI budget runs low", limit: "80% used", to: "Administrator" },
  { when: "A legal deadline comes close", limit: "2 days before", to: "The coordinator and compliance" },
  { when: "The monthly check has not run", limit: "Day 28", to: "Compliance" },
];
