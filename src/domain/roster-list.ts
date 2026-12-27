// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate, longDate } from "./dates";
import { sha256 } from "./hash";
import { plural } from "./labels";
import { plain } from "./names";
import { couldBeReal } from "./npi";
import { WORKS_AS, type Known, type RosterLine, type WorksAs } from "./roster";
import { hasSsn } from "./ssn";

/** Reads a roster that an organization sent and compares it with the one the plan has. */

// Titles -------------------------------------------------------------------------

/**
 * Titles that can work under direct supervision, and so without their own review. The database has the same list. Any
 * other title stops the import, because "physician" can be written in many ways, such as "M.D." or "Surgeon".
 */
export const CAN_BE_SUPERVISED = [
  "RN", "LPN", "LVN", "CNA", "MA", "CMA", "RMA", "PA", "PA-C", "NP", "APRN", "CNP", "FNP", "CNS", "BSN", "MSN", "DNP",
  "PT", "PTA", "OT", "OTA", "COTA", "SLP", "RT", "RRT", "RD", "RDN", "RPH", "PHARMD", "LCSW", "LMSW", "LPC", "LMFT",
];
const PHYSICIAN = ["MD", "DO", "MBBS", "DR"];
const PHYSICIAN_IN_WORDS = ["physician", "surgeon", "doctor"];
const IN_WORDS: Record<string, string> = {
  "registered nurse": "RN",
  "licensed practical nurse": "LPN",
  "nursing assistant": "CNA",
  "certified nursing assistant": "CNA",
  "medical assistant": "MA",
  "certified medical assistant": "CMA",
  "physician assistant": "PA",
  "physician associate": "PA",
  "nurse practitioner": "NP",
  "physical therapist": "PT",
  "occupational therapist": "OT",
  "respiratory therapist": "RT",
  "registered dietitian": "RD",
  pharmacist: "RPH",
};
/** Titles and degrees that can follow a name. */
const LETTERS = new Set([...CAN_BE_SUPERVISED, ...PHYSICIAN, "DDS", "DMD", "DPM", "OD", "DC", "PHD", "FACP", "FACS", "FAAFP"]);

const withoutDots = (word: string) => word.toUpperCase().replace(/[.’']/g, "");
/** "M.D., Ph.D." gives MD and PHD. An unknown word is kept, so that it can't pass as a known title. */
function titlesIn(text: string): string[] {
  const word = IN_WORDS[plain(text)];
  if (word) return [word];
  return text.split(/[\s,;/&+]+/).map(withoutDots).filter(Boolean).flatMap((title) => (LETTERS.has(title) ? [title] : title.split("-").filter(Boolean)));
}
const isPhysician = (titles: string[]) => titles.some((t) => PHYSICIAN.includes(t)) || (titles.length === 1 && PHYSICIAN_IN_WORDS.includes(titles[0].toLowerCase()));

/** True if the word is written the way a title is. "Md" in "Md Rahman" isn't. */
const looksLikeLetters = (word: string) => LETTERS.has(withoutDots(word)) && (/\./.test(word) || word === word.toUpperCase() || word === word.toLowerCase() || word === "PhD" || word === "PharmD");

/**
 * Separates titles from the name in "Rusk, Colleen, NP", "Colleen Rusk NP" and "Dr. Colleen Rusk". The titles are kept,
 * because they can show that a person is a physician when the title column says otherwise.
 */
function nameFrom(typed: string): { name: string; titles: string[] } {
  const titles: string[] = [];
  const parts = typed
    .replace(/^(dr|doctor)\b\.?\s*/i, () => (titles.push("DR"), ""))
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  while (parts.length > 1 && parts.at(-1)!.split(" ").every(looksLikeLetters)) titles.unshift(...titlesIn(parts.pop()!));
  if (parts.length === 0) return { name: "", titles };
  // When all letters have the same case, "LINH DO" and "ANNA MA" are names, not titles.
  const oneCase = typed === typed.toUpperCase() || typed === typed.toLowerCase();
  const words = parts.at(-1)!.split(" ");
  while (words.length > 1 && looksLikeLetters(words.at(-1)!) && !(oneCase && /^(do|ma|pa|ot|od)$/i.test(words.at(-1)!))) titles.unshift(...titlesIn(words.pop()!));
  parts[parts.length - 1] = words.join(" ");
  return { name: parts.length === 2 ? `${parts[1]} ${parts[0]}` : parts.join(", "), titles };
}

// Reading ------------------------------------------------------------------------

/** One row of the list, after every value was recognized. */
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
/** Longer than any real name, location or title. */
const MOST_IN_A_CELL = 200;
/** A start date further ahead is probably a mistyped year. It would keep the person on the roster until then. */
const MOST_DAYS_AHEAD = 180;

const COLUMNS = {
  npi: ["NPI", /^npi( number| no)?$/],
  name: ["name", /^((provider|practitioner|full) )?name$|^(provider|practitioner)$/],
  first: ["first name", /^first( name)?$/],
  last: ["last name", /^last( name)?$/],
  title: ["title", /^(profession|title|degree)$/],
  letters: ["credentials", /^credentials?$/],
  place: ["place", /^((practice )?location( name)?|place|site|clinic|office|campus)$/],
  worksAs: ["role", /^(works as|role)$/],
  listed: ["directory", /^(in (the )?)?directory$/],
  startedOn: ["start date", /^(started( on)?|start( date)?|effective( date)?)$/],
} as const;
type Column = keyof typeof COLUMNS;

/**
 * Splits the text into rows and cells. A quoted value can contain the separator or a line break. Null if a quotation
 * mark is never closed.
 */
function tableFrom(text: string, between: string): string[][] | null {
  const table = [[""]];
  let quoted = false;
  /** The cell already has text, so a quotation mark after it is an ordinary character. */
  let begun = false;
  const write = (more: string) => {
    table.at(-1)![table.at(-1)!.length - 1] += more;
    begun ||= more.trim() !== "";
  };
  const start = (row: boolean) => {
    if (row) table.push([""]);
    else table.at(-1)!.push("");
    begun = false;
  };
  for (let i = 0; i < text.length; i++) {
    const at = text[i];
    if (quoted && at === '"' && text[i + 1] === '"') write(text[++i]);
    else if (at === '"' && (quoted || !begun)) quoted = !quoted;
    else if (quoted) write(at);
    else if (at === between) start(false);
    else if (at === "\n" || at === "\r") start(true);
    else write(at);
  }
  return quoted ? null : table.map((row) => row.map((cell) => cell.replace(/\s+/g, " ").trim())).filter((row) => row.some(Boolean));
}

function dateFrom(typed: string): string | null {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed);
  const date = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : typed;
  return isDate(date) ? date : null;
}

/** Matches the whole value, because "Unsupervised" and "supervisor" also contain "supervis". */
function worksAsFrom(typed: string): WorksAs | null {
  const said = plain(typed);
  if (said === "" || /^(independent|own|on their own)$/.test(said)) return "independent";
  if (/^(supervised|(under )?(direct )?supervision)$/.test(said)) return "supervised";
  if (/^(resident|fellow|student|trainee)$/.test(said)) return "trainee";
  return /^hospital( based| staff)?$/.test(said) ? "hospital" : null;
}

export interface ListOf {
  hospital: boolean;
  places: { id: string; name: string }[];
  /** The titles on the current roster by NPI, used when the list has no title column. */
  titles: Map<string, string>;
  today: string;
}

export interface List {
  rows: Row[];
  /** Columns the app doesn't use. One of them may say that a person has left. */
  unread: string[];
  problems: string[];
}

/**
 * Reads the whole list or nothing. An NPI with a typing mistake would otherwise remove the right person from the
 * roster, so one unreadable row stops the import.
 */
export function readRoster(text: string, { hospital, places, titles, today }: ListOf): List {
  const stop = (...problems: string[]): List => ({ rows: [], unread: [], problems });
  const clean = text.normalize("NFKC").replace(/^\uFEFF/, "");
  const top = clean.trimStart().split(/[\r\n]/, 1)[0];
  const between = top.includes("\t") ? "\t" : top.includes(";") ? ";" : ",";
  const table = tableFrom(clean, between);
  if (!table) return stop("A quotation mark is missing its closing mark.");
  if (table.length < 2) return stop("Paste the list with its first row, which has the column names.");
  const [heads, ...body] = table;
  if (body.length > MOST_ROWS) return stop(`That is more than ${MOST_ROWS} rows. Send it in smaller parts, as changes.`);

  const at = {} as Record<Column, number>;
  const twice: string[] = [];
  for (const [column, [word, fits]] of Object.entries(COLUMNS)) {
    const found = heads.flatMap((head, i) => (fits.test(plain(head)) ? [i] : []));
    at[column as Column] = found[0] ?? -1;
    if (found.length > 1) twice.push(`${found.map((i) => `"${heads[i]}"`).join(" and ")} could both be the ${word}. Remove the column that is not.`);
  }
  if (at.name >= 0 && (at.first >= 0 || at.last >= 0)) twice.push("There is one column for the full name and another for part of it. Remove one of them.");
  if (twice.length > 0) return stop(...twice);
  const lacking = [at.npi < 0 && "NPI", at.name < 0 && (at.first < 0 || at.last < 0) && "name"].filter(Boolean);
  if (lacking.length > 0) return stop(`The first row has no column for the ${lacking.join(" or the ")}.`);
  const used = new Set(Object.values(at));
  const unread = heads.flatMap((head, i) => (!used.has(i) && body.some((row) => row[i]) ? [head ? `"${head}"` : "one without a name"] : []));

  const rows: Row[] = [];
  const problems: string[] = [];
  const lineOf = new Map<string, number>();
  const nameOf = new Map<string, { name: string; number: number }>();
  body.forEach((row, i) => {
    const number = i + 2;
    const cell = (column: Column) => row[at[column]] ?? "";
    const wrong = (says: string) => void problems.push(`Row ${number}: ${says}`);
    if (row.some((one) => one.length > MOST_IN_A_CELL)) return wrong(`one of the cells has more than ${MOST_IN_A_CELL} characters.`);
    if (row.slice(heads.length).some(Boolean)) return wrong("this row has more columns than the first row.");
    // Nine digits can be a mistyped NPI or a Social Security number, so the error message never repeats the value.
    const npi = cell("npi").replace(/[\s-]/g, "");
    if (!/^\d{10}$/.test(npi)) return wrong(npi === "" ? "the NPI number is missing." : `an NPI number has 10 digits, and this one has ${npi.replace(/\D/g, "").length}.`);
    // Everyone on a roster is checked against the simulated exclusion list, so a real person's NPI must not be
    // accepted.
    if (couldBeReal(npi)) return wrong(`NPI ${npi} can belong to a real person, and this prototype only accepts sample data. Change its last digit.`);
    if (hasSsn(row.join(","))) return wrong("this looks like a Social Security number. Remove that column, because we do not need it.");

    const [whole, first, last] = [nameFrom(cell("name")), nameFrom(cell("first")), nameFrom(cell("last"))];
    const name = at.name >= 0 ? whole.name : `${first.name} ${last.name}`.trim();
    if (name.length < 2 || name.length > 120 || !/\p{L}/u.test(name)) return wrong("the name is missing.");
    const before = nameOf.get(npi);
    if (before && plain(before.name) !== plain(name)) return wrong(`NPI ${npi} is ${name} here and ${before.name} in row ${before.number}. A number belongs to one person.`);
    nameOf.set(npi, before ?? { name, number });

    const beside = [...whole.titles, ...first.titles, ...last.titles];
    const said = [cell("title"), cell("letters")].filter(Boolean);
    const theirs = [...said.flatMap(titlesIn), ...beside];
    const written = theirs.filter((t) => t !== "DR");
    const profession = written.length === 0 ? (titles.get(npi) ?? "") : written.every((t) => LETTERS.has(t)) ? [...new Set(written)].join(", ") : said.join(", ");
    if (profession.length > 40) return wrong(`the title of ${name} is longer than 40 characters.`);

    const typed = cell("place");
    const place = places.find((p) => plain(p.name) === plain(typed)) ?? (typed === "" && places.length === 1 ? places[0] : null);
    if (!place) return wrong(typed === "" ? `the location for ${name} is missing.` : `"${typed}" is not one of the organization's locations.`);

    const worksAs = worksAsFrom(cell("worksAs"));
    if (!worksAs) return wrong(`the role "${cell("worksAs")}" is not recognized. Use independent, supervised, hospital or resident.`);
    if (worksAs === "hospital" && !hospital) return wrong(`${name} cannot work as hospital staff here. This is not a hospital.`);
    if (worksAs === "supervised") {
      const all = [...titlesIn(profession), ...theirs];
      if (isPhysician(all)) return wrong(`${name} is a physician. Every physician needs a review, so "supervised" cannot be right.`);
      if (all.length === 0) return wrong(`the title for ${name} is missing. Supervised staff need a title, such as RN or PA.`);
      const unknown = all.find((t) => !CAN_BE_SUPERVISED.includes(t));
      if (unknown) return wrong(`"${profession}" is not recognized as a title for supervised staff. Use the abbreviation, such as RN or PA.`);
    }

    const answer = plain(cell("listed"));
    const listed = /^(yes|y|x|true)$/.test(answer) ? true : /^(no|n|false)$/.test(answer) ? false : null;
    if (listed === null && answer !== "") return wrong(`the directory column says "${cell("listed")}". Use yes or no.`);
    if (listed === null && worksAs === "hospital") return wrong(`enter whether ${name} is in the directory. Hospital staff listed in the directory need their own review.`);
    if (listed && (worksAs === "supervised" || worksAs === "trainee")) return wrong(`${name} is listed in the directory, so "${cell("worksAs")}" cannot be right.`);

    const start = cell("startedOn");
    const startedOn = start === "" ? null : dateFrom(start);
    if (start !== "" && !startedOn) return wrong(`"${start}" is not a valid date. Use this format: 12/28/2026.`);
    if (startedOn && (startedOn > addDays(today, MOST_DAYS_AHEAD) || startedOn < "1950-01-01")) return wrong(`${name} cannot have started on ${longDate(startedOn)}. Check the year.`);

    const key = `${npi} ${place.id}`;
    if (lineOf.has(key)) return wrong(`the same number and place as in row ${lineOf.get(key)}.`);
    lineOf.set(key, number);
    rows.push({ npi, name, profession, locationId: place.id, worksAs, listed: listed ?? worksAs === "independent", startedOn });
  });
  return problems.length > 0 ? stop(...problems) : { rows, unread, problems };
}

/** Conflicts between the list and what the plan knows. These can't be accepted and must be corrected in the list. */
export function contradictions(rows: Row[], known: Map<string, Known>, organizations: Map<string, string>): string[] {
  return rows.flatMap((row) => {
    const of = organizations.get(row.npi);
    if (of) return [`NPI ${row.npi} is the number of ${of}. ${row.name} needs their own number.`];
    const theirs = known.get(row.npi);
    return theirs && row.worksAs === "supervised" && isPhysician(titlesIn(theirs.profession)) ? [`${row.name} is a physician. Every physician needs a review, so "supervised" cannot be right.`] : [];
  });
}

// Comparing it with what the plan has ---------------------------------------------

export interface Comparison {
  added: Row[];
  /** `stillAt` has the other locations where the list still has this person. */
  left: (RosterLine & { stillAt: string[] })[];
  changed: { was: RosterLine; now: Row; what: string[] }[];
  same: number;
  /** Warnings that a person has to check before accepting the list. */
  look: string[];
}

const keyOf = ({ npi, locationId }: { npi: string; locationId: string }) => `${npi} ${locationId}`;
const alike = (a: string, b: string) => plain(a) === plain(b);

/** True if the numbers differ in one digit, or in two neighboring digits that are swapped. */
function nearly(a: string, b: string): boolean {
  const at = [...a].flatMap((digit, i) => (digit === b[i] ? [] : [i]));
  return at.length === 1 || (at.length === 2 && at[1] === at[0] + 1 && a[at[0]] === b[at[1]] && a[at[1]] === b[at[0]]);
}

export interface Elsewhere {
  /** Entries on the rosters of other organizations, with the name of the organization. */
  others?: (RosterLine & { of: string })[];
  unread?: string[];
}

/** `whole` means that the list is complete, so anyone missing from it has left. Otherwise nobody is removed. */
export function compareRoster(roster: RosterLine[], rows: Row[], whole: boolean, knownBy: Map<string, Known>, { others = [], unread = [] }: Elsewhere = {}): Comparison {
  const current = new Map(roster.filter((l) => l.endedOn === null).map((l) => [keyOf(l), l]));
  const listed = new Set(rows.map(keyOf));
  const added = rows.filter((row) => !current.has(keyOf(row)));
  const left = whole ? [...current.values()].filter((l) => !listed.has(keyOf(l))).map((l) => ({ ...l, stillAt: rows.filter((row) => row.npi === l.npi).map((row) => row.locationId) })) : [];
  const changed = rows.flatMap((now) => {
    const was = current.get(keyOf(now));
    if (!was) return [];
    const what = [
      !alike(was.name, now.name) && `name was ${was.name}`,
      now.profession !== "" && !alike(was.profession, now.profession) && `was ${was.profession || "without a profession"}`,
      was.worksAs !== now.worksAs && `${WORKS_AS[now.worksAs]}. Before: ${WORKS_AS[was.worksAs]}`,
      was.listed !== now.listed && (now.listed ? "now in the directory" : "no longer in the directory"),
      now.startedOn !== null && now.startedOn !== was.startedOn && `start date was ${longDate(was.startedOn)}`,
    ].filter((one): one is string => one !== false);
    return what.length > 0 ? [{ was, now, what }] : [];
  });
  const look = [...new Set([...oddThings({ roster, rows, added, changed, left, knownBy, others }), ...(unread.length > 0 ? [`The list has columns that the app does not use: ${unread.join(" and ")}. Check whether they say that someone has left.`] : [])])];
  if (left.length * 2 > current.size) look.push(`${left.length} of ${current.size} entries would be removed. Confirm that this is the complete list.`);
  return { added, left, changed, same: rows.length - added.length - changed.length, look };
}

type Found = Pick<Comparison, "added" | "left" | "changed"> & { roster: RosterLine[]; rows: Row[]; knownBy: Map<string, Known>; others: (RosterLine & { of: string })[] };

/** Finds rows that conflict with the rule that each person has one NPI for life. Each one is a warning. */
function oddThings({ roster, rows, added, left, changed, knownBy, others }: Found): string[] {
  const odd: string[] = [];
  // Skip corrected entries, because the old name on them is already known to be wrong.
  const lines = [...roster.map((l) => ({ ...l, where: "here" })), ...others.map((l) => ({ ...l, where: `at ${l.of}` }))].filter((l) => l.endedWhy !== "changed");
  const byNumber = Map.groupBy(lines, (l) => l.npi);
  const byName = Map.groupBy(lines, (l) => plain(l.name));
  const knownByName = new Map([...knownBy].map(([npi, k]) => [plain(k.name), npi]));

  for (const row of [...added, ...changed.map((c) => c.now)]) {
    const known = knownBy.get(row.npi);
    const other = byNumber.get(row.npi)?.find((l) => !alike(l.name, row.name));
    if (known) {
      if (![known.name, ...known.formerNames].some((name) => alike(name, row.name))) odd.push(`NPI ${row.npi} belongs to ${known.name} here, and the list says ${row.name}.`);
    } else if (other) odd.push(`NPI ${row.npi} is ${other.name} on the roster ${other.where}, and the list says ${row.name}.`);
    if (known?.outSince && !known.since && !known.openCase) odd.push(`${row.name} has not been in the network since ${longDate(known.outSince)}. They cannot see members.`);
    const before = row.worksAs === "supervised" && byNumber.get(row.npi)?.find((l) => isPhysician(titlesIn(l.profession)));
    if (before) odd.push(`${row.name} was ${before.profession} on the roster ${before.where}. A physician needs a review, and "supervised" would remove it.`);
  }

  const inList = new Set(rows.map((row) => row.npi));
  const missing = roster.filter((l) => l.endedOn === null && !inList.has(l.npi));
  for (const row of added) {
    const twin = byName.get(plain(row.name))?.find((l) => l.npi !== row.npi);
    const inFile = knownByName.get(plain(row.name));
    const twice = rows.find((one) => one.npi !== row.npi && alike(one.name, row.name));
    const has = twin ? `${twin.endedOn ? "was" : "is"} on the roster ${twin.where} with NPI ${twin.npi}` : inFile && inFile !== row.npi ? `has a file here with NPI ${inFile}` : twice ? `is on this list with NPI ${twice.npi} as well` : null;
    if (has) {
      odd.push(`${row.name} ${has}. This row says ${row.npi}. One of the two may be a typing mistake, or these may be two different people.`);
      continue;
    }
    const near = missing.find((l) => nearly(l.npi, row.npi));
    if (near) odd.push(`NPI ${row.npi} of ${row.name} is almost the number of ${near.name}, ${near.npi}. One of the two may be a typing mistake.`);
    const words = new Set(plain(row.name).split(" "));
    const similar = left.find((l) => !inList.has(l.npi) && l !== near && plain(l.name).split(" ").filter((word) => words.has(word)).length > 1);
    if (similar) odd.push(`${similar.name} is leaving and ${row.name} is new. Confirm that they are two different people.`);
  }
  return odd;
}

/**
 * Identifies the comparison that a person saw before accepting it. If the roster or the list changes in the meantime,
 * the mark changes too.
 */
export const markOf = (organizationId: string, roster: RosterLine[], comparison: Comparison) =>
  sha256([organizationId, roster.filter((l) => l.endedOn === null).map((l) => l.id).sort(), comparison]);

export const sumUp = ({ added, left, changed }: Comparison) =>
  [added.length > 0 && `${added.length} new`, left.length > 0 && `${left.length} left`, changed.length > 0 && plural(changed.length, "change")].filter(Boolean).join(", ") || "nothing new";
