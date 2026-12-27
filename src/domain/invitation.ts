// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { openStep, type Answers } from "./application";
import { daysBetween } from "./dates";

/**
 * What recruiters can see about the providers they invited: how far each one is, and advice for when a provider gets
 * stuck. They never see an answer. They also don't see at which yes-or-no question a provider stopped, because that
 * could reveal the answer.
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
  invitedOn: string;
  /** Null until the provider starts. */
  part: Part | null;
  movedOn: string | null;
  sentOn: string | null;
  decided: boolean;
}

export function partOf(answers: Answers, today: string): Part {
  const open = openStep(answers, today);
  if (open === null) return "sign";
  return open === "npi" || open === "you" || open === "place" || open === "work" ? open : "questions";
}

/** After this many days without progress, someone should call the provider. */
export const QUIET_DAYS = 7;

export function ago(day: string, today: string): string {
  const days = Math.max(0, daysBetween(day, today));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

const HELPS: Record<Part, string> = {
  npi: "They can look the number up by name in the national registry.",
  you: "This part asks for their name, date of birth and specialty. You can complete it with them on the phone in about two minutes.",
  place: "If they work in more than one place, they only need to enter the main one for now.",
  work: "This is the longest part. Offer to go through it with them on the phone. They only need the month and year of each job.",
  questions: "Tell them that answering yes does not automatically lead to a decline. Do not ask what they answered.",
  sign: "They only have to review it and sign. If they forgot their password, they can reset it on the sign-in page.",
};

export interface Standing {
  group: "call" | "going" | "arrived";
  says: string;
  help: string | null;
  since: string;
}

export function standing(i: Invitation, today: string): Standing {
  if (i.sentOn) return { group: "arrived", says: i.decided ? "Decided. Credentialing will notify them" : "Submitted. Credentialing is reviewing it", help: null, since: i.sentOn };
  const since = i.movedOn ?? i.invitedOn;
  const quiet = daysBetween(since, today) >= QUIET_DAYS;
  const says = i.part === null ? "Has not started" : i.part === "sign" ? "Completed but not signed yet" : `In progress. Next is ${PARTS[i.part]}`;
  const help = i.part === null ? "They may have missed the link. Call them, and create a new link if they need one." : HELPS[i.part];
  return { group: quiet ? "call" : "going", says, help: quiet ? help : null, since };
}

export const withLetters = ({ name, profession }: { name: string; profession: string }) => (profession ? `${name}, ${profession}` : name);

const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** A message that the recruiter can paste into an email or text. The app doesn't send it. */
export const messageFor = (name: string, from: string, link: string) =>
  `Hi ${firstName(name)}, this is ${from}. We would like to invite you to join our network. You can apply here:\n\n${link}\n\nIt should take about ten minutes, and you can stop and come back. Please have your work history for the last five years ready. Call me if you have any questions.`;
