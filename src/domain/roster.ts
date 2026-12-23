// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { isDate, longDate } from "./dates";
import { sha256 } from "./hash";
import { hasSsn } from "./ssn";

/**
 * Who works at an organization, and what the plan has to do about each of them. A hospital or a medical group sends its
 * list. Being on it does not let anyone see members: everybody who practices on their own needs a review of their own.
 */

/** The last three need none (Medicare Managed Care Manual, chapter 6, section 60.3). */
export const WORKS_AS = {
  independent: "Sees members on their own",
  supervised: "Works only under someone's direct supervision",
  hospital: "Works only as part of hospital care",
  trainee: "Student, resident or fellow",
} as const;
export type WorksAs = keyof typeof WORKS_AS;

/** One person at one place. A change ends the line and starts a new one, so the list can be read for any day. */
export interface RosterLine {
  id: string;
  organizationId: string;
  npi: string;
  name: string;
  profession: string;
  locationId: string;
  worksAs: WorksAs;
  /** Can members find them in the plan's directory? */
  listed: boolean;
  startedOn: string;
  endedOn: string | null;
  endedWhy: "left" | "changed" | null;
}

/** Hospital staff need no review of their own, unless the directory offers them to members. */
export const needsOwnReview = ({ worksAs, listed }: Pick<RosterLine, "worksAs" | "listed">) => worksAs === "independent" || (worksAs === "hospital" && listed);

/** What the plan knows about someone from their own file. */
export interface Known {
  providerId: string;
  name: string;
  formerNames: string[];
  /** In the network since. */
  since: string | null;
  /** The file that is open now. */
  openCase: string | null;
  /** When the plan last said no, or took them out of the network. */
  outSince: string | null;
}

/** Their name is on the exclusion list, and nobody has found that it means someone else. */
export interface Held {
  caseId: string;
  /** Somebody compared the number, and it is them. */
  confirmed: boolean;
}

export type Standing = "held" | "in_network" | "applying" | "out" | "no_review" | "invited" | "nobody";

export interface Colleague {
  npi: string;
  name: string;
  profession: string;
  lines: RosterLine[];
  needsReview: boolean;
  standing: Standing;
  says: string;
  /** What that means. */
  more: string;
  known: Known | null;
  held: Held | null;
}

/** Only these two may see members. */
export const maySeeMembers = (standing: Standing) => standing === "in_network" || standing === "no_review";

function standingOf(held: Held | null, needsReview: boolean, known: Known | null, invitedOn: string | null, how: string): Pick<Colleague, "standing" | "says" | "more"> {
  if (held?.confirmed) return { standing: "held", says: "Excluded from federal health programs", more: "Cannot see members, and cannot work there." };
  if (held) return { standing: "held", says: "Their name is on the exclusion list", more: "Cannot see members until somebody has compared the Social Security number." };
  if (known?.since) return { standing: "in_network", says: `In network since ${longDate(known.since)}`, more: "" };
  if (known?.openCase) return { standing: "applying", says: "Applying", more: "Cannot see members before the decision." };
  // Somebody the plan turned down stays out, whatever the list says they do there now.
  if (known?.outSince) return { standing: "out", says: `Not in the network since ${longDate(known.outSince)}`, more: "Cannot see members. Tell the organization." };
  if (!needsReview) return { standing: "no_review", says: "Needs no review of their own", more: `${how}.` };
  if (invitedOn) return { standing: "invited", says: `Invited on ${longDate(invitedOn)}`, more: "Cannot see members yet." };
  return { standing: "nobody", says: "Has never applied", more: "Cannot see members. Recruiting has them on its list." };
}

/** Everybody who works there now, those who need something first. */
export function colleagues(lines: RosterLine[], knownBy: Map<string, Known>, invited: Map<string, string>, heldBy: Map<string, Held>): Colleague[] {
  const by = Map.groupBy(lines.filter((l) => l.endedOn === null), (l) => l.npi);
  const order: Standing[] = ["held", "out", "nobody", "invited", "applying", "in_network", "no_review"];
  return [...by.entries()]
    .map(([npi, mine]): Colleague => {
      const known = knownBy.get(npi) ?? null;
      const held = heldBy.get(npi) ?? null;
      const needsReview = mine.some(needsOwnReview);
      return { npi, name: mine[0].name, profession: mine[0].profession, lines: mine, needsReview, known, held, ...standingOf(held, needsReview, known, invited.get(npi) ?? null, WORKS_AS[mine[0].worksAs]) };
    })
    .sort((a, b) => order.indexOf(a.standing) - order.indexOf(b.standing) || a.name.localeCompare(b.name));
}

// Reading a list somebody pasted --------------------------------------------------

/** One row of the list, once every word of it is understood. */
export interface Row {
  npi: string;
  name: string;
  profession: string;
  locationId: string;
  worksAs: WorksAs;
  listed: boolean;
  startedOn: string | null;
}

export const MOST_ROWS = 500;

const COLUMNS = {
  npi: /^npi( number| no)?$/,
  name: /^((provider|practitioner|full) )?name$|^(provider|practitioner)$/,
  first: /^first( name)?$/,
  last: /^last( name)?$/,
  profession: /^(profession|title|credentials?|degree)$/,
  place: /^((practice )?location( name)?|place|site|clinic|office|campus)$/,
  worksAs: /^(works as|role)$/,
  listed: /^(in (the )?)?directory$/,
  startedOn: /^(started( on)?|start( date)?|effective( date)?)$/,
} as const;
type Column = keyof typeof COLUMNS;

const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LETTERS = /[,\s]+(MD|DO|NP|APRN|CNP|PA|PA-C|RN|LPN|DDS|DPM|PhD)\.?$/i;

/** One row of a spreadsheet. A value in quotes may hold a comma. */
function cells(line: string, between: string): string[] {
  const out = [""];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const at = line[i];
    if (at === '"' && quoted && line[i + 1] === '"') out[out.length - 1] += line[++i];
    else if (at === '"' && (quoted || out.at(-1)!.trim() === "")) quoted = !quoted;
    else if (at === between && !quoted) out.push("");
    else out[out.length - 1] += at;
  }
  return out.map((cell) => cell.replace(/\s+/g, " ").trim());
}

/** "Rusk, Colleen, NP" and "Colleen Rusk NP" are the same person. */
function nameFrom(typed: string): { name: string; letters: string } {
  const letters = LETTERS.exec(typed);
  const name = letters ? typed.slice(0, letters.index) : typed;
  const [last, first, more] = name.split(",").map((part) => part.trim());
  return { name: first && more === undefined ? `${first} ${last}` : name.trim(), letters: letters?.[1].toUpperCase() ?? "" };
}

function dateFrom(typed: string): string | null {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed);
  const date = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : typed;
  return isDate(date) ? date : null;
}

function worksAsFrom(typed: string): WorksAs | null {
  const said = plain(typed);
  if (said === "" || /^(independent|own|on their own)$/.test(said)) return "independent";
  if (/supervis/.test(said)) return "supervised";
  if (/^(resident|fellow|student|trainee)$/.test(said)) return "trainee";
  return /^hospital( based| staff)?$/.test(said) ? "hospital" : null;
}

export interface Place {
  id: string;
  name: string;
}

/**
 * Reads the whole list or none of it. A number with a typing mistake would otherwise take the right person off the
 * roster, so one row that cannot be read stops the rest.
 */
export function readRoster(text: string, organization: { hospital: boolean; places: Place[] }): { rows: Row[]; problems: string[] } {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) return { rows: [], problems: ["Paste the list with its first row, the one that names the columns."] };
  if (lines.length > MOST_ROWS + 1) return { rows: [], problems: [`That is more than ${MOST_ROWS} rows. Send it in parts, as changes.`] };

  const between = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const heads = cells(lines[0], between).map(plain);
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([column, words]) => [column, heads.findIndex((head) => words.test(head))])) as Record<Column, number>;
  const lacking = [at.npi < 0 && "NPI", at.name < 0 && (at.first < 0 || at.last < 0) && "name"].filter(Boolean);
  if (lacking.length > 0) return { rows: [], problems: [`The first row has no column for the ${lacking.join(" or the ")}.`] };

  const rows: Row[] = [];
  const problems: string[] = [];
  const seen = new Map<string, number>();
  lines.slice(1).forEach((line, i) => {
    const number = i + 2;
    const cell = (column: Column) => cells(line, between)[at[column]] ?? "";
    const wrong = (says: string) => void problems.push(`Row ${number}: ${says}`);
    // Nine digits can be a slip or a Social Security number, so what stands there is never repeated.
    const npi = cell("npi").replace(/[\s-]/g, "");
    if (!/^\d{10}$/.test(npi)) return wrong(npi === "" ? "there is no NPI number." : `an NPI number has 10 digits, and this one has ${npi.replace(/\D/g, "").length}.`);
    if (hasSsn(line)) return wrong("this looks like a Social Security number. Take that column out, we do not need it.");
    const { name, letters } = nameFrom(at.name >= 0 ? cell("name") : `${cell("first")} ${cell("last")}`.trim());
    if (name.length < 2 || name.length > 120 || !/\p{L}/u.test(name)) return wrong("there is no name.");
    const profession = (cell("profession") || letters).slice(0, 40);

    const typed = cell("place");
    const place = organization.places.find((p) => plain(p.name) === plain(typed)) ?? (typed === "" && organization.places.length === 1 ? organization.places[0] : null);
    if (!place) return wrong(typed === "" ? `it does not say where ${name} works.` : `"${typed}" is not one of its places.`);

    const worksAs = worksAsFrom(cell("worksAs"));
    if (!worksAs) return wrong(`we do not know "${cell("worksAs")}". Use independent, supervised, hospital or resident.`);
    if (worksAs === "hospital" && !organization.hospital) return wrong(`${name} cannot work as hospital staff here. This is not a hospital.`);
    if (worksAs === "supervised" && /^(MD|DO)$/i.test(profession)) return wrong(`${name} is a physician. Every physician needs a review, so "supervised" cannot be right.`);

    const said = plain(cell("listed"));
    const listed = /^(yes|y|x|true)$/.test(said) ? true : /^(no|n|false)$/.test(said) ? false : null;
    if (listed === null && said !== "") return wrong(`the directory column says "${cell("listed")}". Use yes or no.`);
    if (listed === null && worksAs === "hospital") return wrong(`say whether ${name} is in the directory. Hospital staff who are need a review of their own.`);

    const start = cell("startedOn");
    const startedOn = start === "" ? null : dateFrom(start);
    if (start !== "" && !startedOn) return wrong(`"${start}" is not a date we can read. Use 12/28/2026.`);

    const key = `${npi} ${place.id}`;
    if (seen.has(key)) return wrong(`the same number and place as in row ${seen.get(key)}.`);
    seen.set(key, number);
    rows.push({ npi, name, profession, locationId: place.id, worksAs, listed: listed ?? worksAs === "independent", startedOn });
  });
  return problems.length > 0 ? { rows: [], problems } : { rows, problems };
}

// Comparing it with what the plan has ---------------------------------------------

export interface Comparison {
  added: Row[];
  /** `stillAt` has the other places where the list still has them. */
  left: (RosterLine & { stillAt: string[] })[];
  changed: { was: RosterLine; now: Row; what: string[] }[];
  same: number;
  /** Not wrong for certain, and somebody has to look before the list is taken over. */
  look: string[];
}

const key = ({ npi, locationId }: { npi: string; locationId: string }) => `${npi} ${locationId}`;

/** `whole` says that anyone missing from the list has left. Without it, nobody does. */
export function compareRoster(roster: RosterLine[], rows: Row[], whole: boolean, knownBy: Map<string, Known>): Comparison {
  const current = new Map(roster.filter((l) => l.endedOn === null).map((l) => [key(l), l]));
  const listed = new Set(rows.map(key));
  const added = rows.filter((row) => !current.has(key(row)));
  const left = whole ? [...current.values()].filter((l) => !listed.has(key(l))).map((l) => ({ ...l, stillAt: rows.filter((row) => row.npi === l.npi).map((row) => row.locationId) })) : [];
  const changed = rows.flatMap((now) => {
    const was = current.get(key(now));
    if (!was) return [];
    const what = [
      plain(was.name) !== plain(now.name) && `name was ${was.name}`,
      now.profession !== "" && plain(was.profession) !== plain(now.profession) && `was ${was.profession || "without a profession"}`,
      was.worksAs !== now.worksAs && `${WORKS_AS[now.worksAs]}. Before: ${WORKS_AS[was.worksAs]}`,
      was.listed !== now.listed && (now.listed ? "now in the directory" : "no longer in the directory"),
      now.startedOn !== null && now.startedOn !== was.startedOn && `start date was ${longDate(was.startedOn)}`,
    ].filter((one): one is string => one !== false);
    return what.length > 0 ? [{ was, now, what }] : [];
  });

  const look: string[] = [];
  for (const row of [...added, ...changed.map((c) => c.now)]) {
    const known = knownBy.get(row.npi);
    if (known && ![known.name, ...known.formerNames].some((name) => plain(name) === plain(row.name))) look.push(`NPI ${row.npi} belongs to ${known.name} here, and the list says ${row.name}.`);
    if (known?.outSince && !known.since && !known.openCase) look.push(`${row.name} is not in the network since ${longDate(known.outSince)}. They cannot see members.`);
  }
  for (const row of added) {
    const other = left.find((l) => l.npi !== row.npi && plain(l.name) === plain(row.name));
    if (other) look.push(`${row.name} leaves with NPI ${other.npi} and comes back with ${row.npi}. One of the two may be a typing mistake.`);
  }
  if (left.length > 1 && left.length * 2 > current.size) look.push(`${left.length} of ${current.size} lines would end. Make sure this is the whole list.`);
  return { added, left, changed, same: rows.length - added.length - changed.length, look: [...new Set(look)] };
}

/** What somebody looked at before saying yes. If the roster or the list is another one by then, the mark is too. */
export const markOf = (organizationId: string, roster: RosterLine[], comparison: Comparison) =>
  sha256([organizationId, roster.filter((l) => l.endedOn === null).map((l) => l.id).sort(), comparison]);

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export const sumUp = ({ added, left, changed }: Comparison) =>
  [added.length > 0 && `${added.length} new`, left.length > 0 && `${left.length} left`, changed.length > 0 && plural(changed.length, "change", "changes")].filter(Boolean).join(", ") || "nothing new";
