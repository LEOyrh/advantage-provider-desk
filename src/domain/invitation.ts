// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { openStep, type Answers } from "./application";

/**
 * What staff who recruit get to know about the people they invited: how far they are, and what helps when someone gets
 * stuck. Never an answer, and never which of the yes-or-no questions someone stopped at, because that gives it away.
 */

export const PARTS = {
  npi: "their NPI number",
  you: "their own details",
  place: "where they see patients",
  work: "their work history",
  questions: "the yes-or-no questions",
  sign: "the signature",
} as const;
export type Part = keyof typeof PARTS;

export interface Invitation {
  id: string;
  npi: string;
  name: string;
  profession: string;
  specialty: string;
  city: string;
  invitedBy: string;
  invitedAt: string;
  startedAt: string | null;
  part: Part | null;
  movedAt: string | null;
  sentAt: string | null;
  outcome: "approved" | "decided" | null;
}

export function partOf(answers: Answers, today: string): Part {
  const open = openStep(answers, today);
  if (open === null) return "sign";
  return open === "npi" || open === "you" || open === "place" || open === "work" ? open : "questions";
}

/** After this many days without a step forward, somebody should call. */
export const QUIET_DAYS = 7;

const DAY = 86_400_000;
const daysSince = (moment: string, now: Date) => Math.max(0, Math.floor((now.getTime() - Date.parse(moment)) / DAY));

export function ago(moment: string, now: Date): string {
  const days = daysSince(moment, now);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

const HELPS: Record<Part, string> = {
  npi: "They can look the number up by name in the national registry.",
  you: "It is their name, date of birth and specialty. Two minutes on the phone is enough.",
  place: "If they work in more than one place, the main one is enough for now.",
  work: "This is the longest part. Offer to go through it on the phone. The month and year are enough.",
  questions: "Tell them that a yes does not decide anything by itself. Do not ask what they answered.",
  sign: "They only have to look it over and sign. If the password is gone, the sign-in page can reset it.",
};

export interface Standing {
  group: "call" | "going" | "arrived";
  says: string;
  /** What to say when someone has been quiet. */
  help: string | null;
  /** When it last changed. */
  since: string;
}

export function standing(i: Invitation, now: Date): Standing {
  if (i.sentAt) {
    const says = i.outcome === "approved" ? "In the network" : i.outcome === "decided" ? "Decided. Credentialing gives them the answer" : "Sent. Credentialing is working on it";
    return { group: "arrived", says, help: null, since: i.sentAt };
  }
  const since = i.movedAt ?? i.invitedAt;
  const quiet = daysSince(since, now) >= QUIET_DAYS;
  const says = i.part === null ? "Has not started" : i.part === "sign" ? "Everything is filled in, not signed yet" : `Filling it in. Next is ${PARTS[i.part]}`;
  const help = i.part === null ? "The link may be lost in their inbox. Call them, and make a new one if they need it." : HELPS[i.part];
  return { group: quiet ? "call" : "going", says, help: quiet ? help : null, since };
}

export const withLetters = ({ name, profession }: { name: string; profession: string }) => (profession ? `${name}, ${profession}` : name);

/** "Dana" from "Dana O'Brien-Reed". Everyone in the registry has one. */
const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** A message to paste into an email or a text. The app sends nothing by itself. */
export const messageFor = (name: string, from: string, link: string) =>
  `Hi ${firstName(name)}, this is ${from}. We would like you in our network. You can apply here:\n\n${link}\n\nIt takes about ten minutes, and you can stop and come back. Have the last five years of jobs at hand. Call me if you get stuck.`;
