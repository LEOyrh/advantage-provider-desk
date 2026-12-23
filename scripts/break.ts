// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
/**
 * Passing tests only mean something if they can fail. This breaks one safeguard at a time, runs the tests, and
 * expects them to go red. A safeguard whose loss nobody notices is listed at the end, and the script exits 1.
 *
 *   npm run break            every safeguard
 *   npm run break -- ground  only the ones whose file or description contains "ground"
 *
 * It works on copies of the project in .break, a few at a time, so your own files are never touched. The tests most
 * likely to notice go first. The others run only when those saw nothing, so a break is missed only if every test misses it.
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";

interface Break {
  what: string;
  file: string;
  find: string;
  put: string;
}

const inFile = (file: string, breaks: [what: string, find: string, put: string][]): Break[] => breaks.map(([what, find, put]) => ({ what, file, find, put }));
const NEVER = "Date.now() < 0";

const BREAKS: Break[] = [
  ...inFile("src/domain/ground.ts", [
    ["take a range of years for a date", "const DATE = /(?<!\\d)\\d{4}-(?:0[1-9]|1[0-2])", "const DATE = /\\d{4}-\\d{2}"],
    ["miss a word in another alphabet", "split(/[^\\p{L}\\p{N}]+/u)", "split(/[^a-z0-9]+/)"],
    ["take a dash for a name", "return quote.includes(squash(reading.value));", "return true;"],
    ["accept a quote that is not in the document", "!squash(document).includes(quote)", "false"],
    ["ignore short numbers, the bug from the first AI run", "said.has(word) || JOINERS", "word.length < 3 || said.has(word) || JOINERS"],
    ["accept a date the quote does not show", "every((date) => stated.has(date))", "every(() => true)"],
    ["accept yes when the quote says no", "return words(quote).includes(reading.value.toLowerCase())", "return true"],
  ]),
  ...inFile("src/domain/fields.ts", [
    ["take a yes from the wrong question", "return words ? [...new Set(INTRODUCED[known.format].all(line.slice(words.index + words[0].length)).map(plain))] : [];", "return [...new Set(INTRODUCED[known.format].all(words ? line.slice(words.index + words[0].length) : line).map(plain))];"],
    ["take a no that answers the next question", "found.length === 1 && found[0] === plain(value)", "found.includes(plain(value))"],
    ["take what a person typed when it holds two dates", "return found.length === 1 ? (known.format", "return found.length > 0 ? (known.format"],
    ["use a reading whose words are not on the page", "reading.grounded && fits(reading.field, reading)", "fits(reading.field, reading)"],
  ]),
  ...inFile("src/domain/page.ts", [
    ["believe an AI about words that are not on the scan", "if (!place) return null;", "if (!place) return [0, 0, 1, 1] as Box;"],
    ["believe an AI whose value on a scan is not what it quotes", "if (!isGrounded(quote, { value, quote }) || ", "if ("],
    ["call two names in another alphabet the same", "split(/[^\\p{L}\\p{N}]+/u)", "split(/[^a-z0-9]+/)"],
    ["take a value from anywhere on the scan", "belongTogether(l.box, v.box) && ", ""],
    ["take the insurer on a scan for the insured", 'beside.test(tokens(label).join(" ")) && ', ""],
    ["take a number off a scan that is not the one it quotes", " && sameValue(value, quote)", ""],
    ["take a name on a scan that no known label introduces", 'beside === "none" || ', 'beside !== "none" && '],
    ["take half a name off a scan", "if (after && after[1] - right < near) return false;", ""],
    ["take the end of a name off a scan", "return !before || left - before[3] >= near;", "return true;"],
    ["take half a number off a scan", "if (!value.whole) return false;", ""],
    ["take a name on a scan with another one in front of it", "return label.to === value.from - 1;", "return true;"],
    ["take one of two dates on a scan that both say expires", "return others.length === 0 ? place.box : null;", "return place.box;"],
    ["take a value on a scan from far below its words", " && gap <= 2 * (value[3] - value[1])", ""],
    ["take two AIs that agree on a scan for proof", '? "agree" : "differ"', '? "seen" : "differ"'],
    ["overlook that two AIs differ on a scan", 'sameValue(first.value, second.value) ? "agree" : "differ"', '"agree"'],
  ]),
  ...inFile("src/extraction/scan.ts", [
    ["call the second reader of a scan without a sign-in", "ready: () => Boolean(signIn)", "ready: () => true"],
    ["let a company that keeps the page read a scan", "providerOptions: { gateway: { zeroDataRetention: true } },", ""],
    ["take a value from a scan that nobody asked for", "field: z.enum(fields as [string, ...string[]])", "field: z.string()"],
    ["take the last of two answers about a scan", "said.has(reading.field) || ", ""],
    ["point at a place that is off the scan", " && right <= width * 1.05 && bottom <= height * 1.05", ""],
    ["take an error for an answer about a scan", "if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 300)}`);", ""],
  ]),
  ...inFile("src/server/scans.ts", [
    ["give the second reader the notes too", 'askReader(ctx, scan, "second", open, [], outside)', 'askReader(ctx, scan, "second", open, await notesFor(ctx.db, ctx.workspaceId, scan.id, open), outside)'],
    ["say that a recorded answer about a scan was made with notes", "tokensOut: saved.tokensOut, notes: [] };", "tokensOut: saved.tokensOut, notes };"],
    ["leave out of the log that the AI had notes", "told.notes.length > 0 ? ", "false ? "],
    ["let one desk read scans without end", "n.desk >= READ_LIMITS.perDesk || ", ""],
    ["let one address read scans without end", "n.address >= READ_LIMITS.perAddressADay || ", ""],
    ["let everyone together read scans without end", " || n.all >= READ_LIMITS.fromEveryoneADay", ""],
    ["forget to count a call about a scan", '    await tx.query("insert into credentialing.model_call (workspace_id, opened_from, model) values ($1, $2, $3)", [ws, openedFrom, model]);\n', ""],
    ["pass a recorded answer about a scan off as live", 'reader: saved.model, how: "recorded"', 'reader: saved.model, how: "live"'],
    ["keep an answer about a scan that nobody asked for", "answer.said.filter((s) => fields.includes(s.field))", "answer.said"],
    ["ask the second reader of a scan about everything", 'state.values.filter((v) => v.standing !== "seen").map((v) => v.field);', "state.values.map((v) => v.field);"],
    ["file a scan that still has something open", 'must(now.next === "file", "Some values still need a person to look at them.");', ""],
    ["let two AIs that agree settle a value on a scan", 'values.filter((v) => v.standing !== "seen" && !v.person)', 'values.filter((v) => v.standing !== "seen" && v.standing !== "agree" && !v.person)'],
    ["work on a scan as it was before it was read again", "find((page) => page.readId === readId)", "find((page) => page.readId === readId) ?? Object.values(await loadPages(db, ws))[0]"],
    ["file a scan that changed while someone was looking", "must(now.upTo === upTo, CHANGED);", ""],
    ["pay to read a scan that is in the file", "must(!(await filedOn(ctx.db, ctx.workspaceId)).has(documentId(scan.id)), IN_THE_FILE);", ""],
    ["keep a reading of a scan that came after it was filed", "must(!(await filedOn(tx, ctx.workspaceId)).has(documentId(scan.id)), IN_THE_FILE);", ""],
    ["leave out of the log that nobody could read a value", " Nobody could read ${left}.", ""],
    ["file one scan twice", 'must(!now.filed, IN_THE_FILE);', ""],
    ["change an answer about a scan that is in the file", 'must(!state.filed, IN_THE_FILE);', ""],
    ["file a value from a scan that a person could not find", "if (v.person?.value === null) return [];", 'if (v.person?.value === null) return [{ id: `${document.id}/${v.field}`, documentId: document.id, field: v.field, grounded: true, value: v.first?.value ?? "", quote: "", readBy: "ai", reader }];'],
    ["say that the AI read what a person read off a scan", 'readBy: "person", reader: v.person!.id', 'readBy: "ai", reader: v.person!.id'],
    ["let a person overrule the text reader on a scan", 'must(value.standing !== "seen", "The text reader already found this one on the page.");', ""],
    ["take a Social Security number off a scan", "const written = noSsn(verdict.written);", "const written = verdict.written;"],
    ["let any role have a scan read", 'onDesk(ctx, "have a page read", COORDINATOR,', 'onDesk(ctx, "have a page read", ["coordinator", "compliance", "medical_director", "committee_chair"],'],
    ["let any role put a scan into a file", 'onFile(ctx, tried, caseId, COORDINATOR,', 'onFile(ctx, tried, caseId, ["coordinator", "compliance", "medical_director", "committee_chair"],'],
    // Both places, because one of them alone is enough.
    ["show one desk the scans of another", 'where workspace_id = $1\n       and ${"read" in where ? "read_id = $2::uuid" : `read_id in (select distinct on (scan) read_id from credentialing.page_answer where workspace_id = $1 and step', 'where $1::uuid is not null\n       and ${"read" in where ? "read_id = $2::uuid" : `read_id in (select distinct on (scan) read_id from credentialing.page_answer where $1::uuid is not null and step'],
  ]),
  ...inFile("src/app/(desk)/scans/page.tsx", [["offer everyone the button to have a scan read", 'const mayRead = person.role === "coordinator";', "const mayRead = true;"]]),
  ...inFile("src/components/scans.tsx", [["leave out on the page that an answer about a scan is an earlier one", '"It cannot be asked right now, so this is an answer it gave earlier."', '"Live."']]),
  ...inFile("db/migrations/010_scan.sql", [
    ["change what a reader said about a scan", "create trigger add_only before update or delete on page_answer for each row execute function add_only();\n", ""],
    ["empty the list of answers about scans", "create trigger keep_all before truncate on page_answer for each statement execute function keep_history();\n", ""],
    ["let a reader answer twice about one scan", "create unique index on page_answer (workspace_id, read_id, step) where step <> 'person';\n", ""],
    ["forget what a desk has spent on scans once it is gone", "workspace_id uuid references workspace on delete set null", "workspace_id uuid references workspace on delete cascade"],
  ]),
  ...inFile("src/domain/roster.ts", [
    ["let someone the plan turned down come back as supervised staff", "if (known?.outSince) return {", "if (known?.outSince && needsReview) return {"],
    ["let a member of the network see patients while their name is on the exclusion list", "if (held) return {", "if (held && !known?.since) return {"],
    ["look at only one of two jobs", "mine.some(needsOwnReview)", "needsOwnReview(mine[0])"],
    ["let hospital staff who are in the directory go without a review", 'worksAs === "independent" || listed', 'worksAs === "independent"'],
    ["let someone see members before the exclusion list has answered", "if (!answer) return {", "if (false) return {"],
    ["take an answer about another name", "last && plain(last.name) === plain(name) ? last : null", "last ?? null"],
    ["let a license reach a place in another state", "if (known.licensedIn.includes(state)) return null;", "return null;"],
    ["let someone see members before their first day", "if (line.startedOn > today) return", "if (false) return"],
  ]),
  ...inFile("src/domain/roster-list.ts", [
    ["take over the rows that can be read and forget the others", "problems.length > 0 ? stop(...problems) : { rows, unread, problems }", "{ rows, unread, problems }"],
    ["take a physician for somebody who needs no review", "if (isPhysician(all)) return wrong(", "if (false) return wrong("],
    ["take any title for someone who is supervised", "if (unknown) return wrong(", "if (false) return wrong("],
    ["go by the title alone when the name says that someone is a physician", "const all = [...titlesIn(profession), ...theirs];", "const all = titlesIn(profession);"],
    ["read unsupervised as supervised", "/^(supervised|(under )?(direct )?supervision)$/", "/supervis/"],
    ["take hospital staff at a clinic", 'if (worksAs === "hospital" && !hospital) return', "if (false) return"],
    ["guess whether hospital staff are in the directory", 'if (listed === null && worksAs === "hospital") return', "if (false) return"],
    ["take supervised staff whom members can find in the directory", 'if (listed && (worksAs === "supervised" || worksAs === "trainee")) return', "if (false) return"],
    ["take a list with Social Security numbers", 'if (hasSsn(row.join(","))) return', "if (false) return"],
    ["repeat what stands where the NPI number should be", "and this one has ${npi.replace(/\\D/g, \"\").length}.", "and this is ${cell(\"npi\")}."],
    ["take one number for two people on one list", "if (before && plain(before.name) !== plain(name)) return", "if (false) return"],
    ["take a start date in 2062", "startedOn > addDays(today, MOST_DAYS_AHEAD) || ", ""],
    ["drop a column without a word", "...(unread.length > 0 ? [", "...(false ? ["],
    ["take the first of two columns that could be the same", "if (twice.length > 0) return stop(...twice);", ""],
    ["read on after a quotation mark that is never closed", "return quoted ? null : table", "return table"],
    ["take the last name Do for a title", "&& !(oneCase && /^(do|ma|pa|ot|od)$/i.test(words.at(-1)!))", ""],
    ["take the number of an organization for a person", "if (of) return [", "if (false) return ["],
    ["let a physician we know come in as supervised staff", 'return theirs && row.worksAs === "supervised" && isPhysician', "return false && isPhysician"],
    ["take everybody off the roster who is not among the changes", "const left = whole ?", "const left = true ?"],
    ["say nothing when a number belongs to someone else", "if (![known.name", "if (false && ![known.name"],
    ["say nothing when a number had another name on any roster", "} else if (other) odd.push(", "} else if (false) odd.push("],
    ["say nothing when a physician becomes supervised staff", "if (before) odd.push(", "if (false) odd.push("],
    ["say nothing when someone has two numbers", "if (has) {", "if (false) {"],
    ["say nothing when a number is almost the one of someone else", "if (near) odd.push(", "if (false) odd.push("],
    ["say nothing when one leaves and almost the same name comes", "if (similar) odd.push(", "if (false) odd.push("],
    ["say nothing when most of a roster would be gone", "if (left.length * 2 > current.size)", "if (false)"],
    ["take one list for another", "sha256([organizationId, roster.filter((l) => l.endedOn === null).map((l) => l.id).sort(), comparison])", "sha256([organizationId])"],
  ]),
  ...inFile("src/server/rosters.ts", [
    ["let anyone update a roster", 'onDesk(ctx, "update a roster", COORDINATOR,', 'onDesk(ctx, "update a roster", [ctx.person.role],'],
    ["update a roster that changed after someone looked", "must(mark === input.mark,", "must(true,"],
    ["update a roster without anyone looking at the notes", "must(comparison.look.length === 0 || input.looked,", "must(true,"],
    ["wait for the monthly check to look at new staff", "const found = await screenNew(", "const found = null && await screenNew("],
    ["look up nobody when only a name changes", "[...comparison.added, ...comparison.changed.map((c) => c.now)].map((row) => row.npi)", "comparison.added.map((row) => row.npi)"],
    ["take over what the plan knows better", ", ...contradictions(list, known, new Map(all.filter((s) => !isPerson(s)).map((s) => [s.npi, s.name])))]", "]"],
    ["compare names with this roster only", "comparison = compareRoster(roster, list, whole, known, { others, unread })", "comparison = compareRoster(roster, list, whole, known, { unread })"],
    ["forget what somebody looked at", ", lookedAt: comparison.look }", " }"],
    ["tell recruiting about someone who only has another start date", "!needsOwnReview(was) && needsOwnReview(now)", "needsOwnReview(now)"],
    ["keep it from recruiting that a new doctor has to apply", "if (fresh.length === 0) return;", "return;"],
    ["show the people to invite to those who do not recruit", "if (!mayInvite(person.role)) return [];", ""],
  ]),
  ...inFile("src/server/colleagues.ts", [
    ["forget an excluded person once their own file is closed", "of confirmedIn(file)) {", "of file.decision ? [] : confirmedIn(file)) {"],
    ["keep the exclusion of a doctor from the places they work at", "isPerson(subject) ? requirementId === \"exclusion\" && subject.npi :", "isPerson(subject) ? false :"],
    ["hold nobody back before the numbers are compared", "f.kind === \"possible_match\" && !f.resolution", "f.kind === \"possible_match\" && f.resolution?.outcome === \"same_person\""],
    ["let someone see members again because the check got old", "of momentOf(file, today).state.lines) {", "of evaluate(file, today).lines) {"],
  ]),
  ...inFile("src/server/tell.ts", [["send the made-up staff's email to the applicant", "case when p.role = 'applicant' then w.account_id end", "w.account_id"]]),
  ...inFile("src/server/screening.ts", [
    ["leave a doctor who was confirmed at a clinic without a file that somebody can decide", "if (self?.confirmed?.some((one) => one.line === \"exclusion\" && one.place !== null) &&", "if (self?.confirmed?.some(() => Date.now() < 0) &&"],
    ["open a file and say nothing about why", "    ...(owedFor ? [`Confirmed on", "    ...(Date.now() < 0 && owedFor ? [`Confirmed on"],
    ["keep a monthly finding from compliance", '["compliance", "medical_director"].includes(p.role)', '["medical_director"].includes(p.role)'],
    ["tell people again what they know already", " && (!says || isNews(hit.check, says))", ""],
    ["keep no answer about staff that opened no file", "await keepAnswers(tx, ws, subject,", "if (!tx) await keepAnswers(tx, ws, subject,"],
    ["look up the staff of a network hospital only", "theirs.some((f) => !f.decision) || ", ""],
    ["look up the staff of a place that left the network", "const questions = concerns ? ", "const questions = true ? "],
  ]),
  ...inFile("src/domain/evaluate.ts", [
    ["approve a hospital while a doctor works there who is excluded on their own file", "staffOf(file).filter((s) => s.excluded && ", "staffOf(file).filter((s) => false && "],
    ["approve somebody who was confirmed at a place where they work", "here?.state !== \"barred\" && !isOver(on, here)", "Date.now() < 0 && !isOver(on, here)"],
    ["take a clear answer from the same day for a later one", "line.check.checkedOn <= on) return false;", "line.check.checkedOn < on) return false;"],
    ["leave nobody a way to ask the list again", "if (elsewhere && check?.answer && check.checkedOn <= elsewhere.on &&", "if (elsewhere && check?.answer && Date.now() < 0 &&"],
    ["count what somebody compared before it was confirmed on another file", " || !elsewhere || r.outcome === \"same_person\" || r.resolvedOn > elsewhere.on", " || r.id !== \"\""],
    ["ask for every name again that was there before it was confirmed on another file", "c === check || !elsewhere || c.checkedOn > elsewhere.on", "c !== null"],
    ["forget a name or an action once the source leaves it out", "for (const c of checks.slice(0, checks.indexOf(check) + 1).reverse())", "for (const c of [check])"],
    ["ask again about a name because something else has changed", "(r.sameAs && STAYS.includes(p.kind) ? r.sameAs === sameAs : ", "("],
    ["overlook a new report in the Data Bank", ", actions.map((one) => fingerprintOf(one.what)).sort());", ");"],
    ["ask one board about a license from another", "(licenseState === null && last(checks)?.source) || ", ""],
    ["forget a suspension that two people saw", "(c) => itCounts(c, checks) && c.answer!.status", "(c) => c.method === \"automatic\" && itCounts(c, checks) && c.answer!.status"],
    ["stop somebody because of one look at a board", "(check.method === \"automatic\" || checks.some(", "(true || checks.some("],
    ["stop somebody because the same person looked twice", "other.checkedBy !== check.checkedBy && ", ""],
    ["stop somebody although two people saw something else", " && differAbout(check.answer!, other.answer).length === 0", ""],
    ["rule somebody out for good because a namesake stays on the list", "names.length > 0 ? names.every((f) => f.resolution?.outcome === \"not_the_same_person\") : line.check.answer.found === false", "line.check.answer.found === false"],
    ["let somebody in while a name on the list is still open", "names.every((f) => f.resolution?.outcome === \"not_the_same_person\") : line", "true : line"],
    ["let the medical director alone bring back somebody who was confirmed at a place where they work", "...elsewhere.map((one) => `Confirmed on the", "...elsewhere.filter(() => Date.now() < 0).map((one) => `Confirmed on the"],
    ["let a clean list wipe out what somebody confirmed on the file", "const confirmed = confirmedHere(file, id);", "const confirmed = confirmedHere(file, id) && check?.answer?.found !== false;"],
    ["hide from the committee that the license was suspended until last week", "if (shape !== \"credential\") return null;", "if (Date.now() > 0) return null;"],
    ["forget what a proof said once it is old", "const maxAgeDays = ageless ? null : requirement.maxAgeDays;", "const maxAgeDays = requirement.maxAgeDays;"],
    ["hold a former employee against a hospital for good", "if (!line.gone && line.confirmed)", "if (line.confirmed)"],
    ["read a signed file by who works there today", "file.decision ? file.decision.evidence.record : file.record", "file.record"],
    ["leave the staff out of a hospital's file", ' || (reason !== "monitoring" && !s.own && s.leftOn === null)', ""],
  ]),
  ...inFile("src/domain/monitor.ts", [
    ["open no file in the monthly check for someone confirmed at a place where they work", "const owed = atWork && ", "const owed = Date.now() < 0 && atWork && "],
    ["open a file about the same exclusion every month", "!says?.lines.some((line) => line.requirement.id === \"exclusion\") ? checks", "true ? checks"],
    ["go by what somebody said about a name before it was confirmed", " && r.resolvedOn > last);", ");"],
    ["ask every month about a name that somebody has compared", "return settled.some((r) => r.outcome === \"not_the_same_person\" && ", "return settled.some((r) => Date.now() < 0 && "],
    ["forget what somebody compared before the rows said which name it was", "[{ ...f.resolution, sameAs: f.sameAs, approved", "[{ ...f.resolution, approved"],
    ["ask again about a name that the file does not show any more", "    ...file.resolutions.map((r) => ({ ...r, approved: false })),\n", ""],
    ["forget the people on a roster in the monthly check", "return [...rest, ...staff];", "return rest;"],
    ["ask about people who left the place long ago", "!s.own && s.leftOn === null && wanted", "!s.own && wanted"],
  ]),
  ...inFile("src/domain/policy.ts", [["ask a medical group for a facility license", "!(requirement.facilitiesOnly &&", "!(false &&"]]),
  ...inFile("src/db/load.ts", [["take someone who came back for gone", "case when bool_or(r.ended_on is null) then null", "case when false then null"],
    ["take the day a line was corrected for the day someone left", "(max(r.ended_on) filter (where r.ended_why = 'left'))::text", "max(r.ended_on)::text"],
    ["look up nobody for a place who once had a place in the network", "and m.status = 'active') as own", ") as own"],
    ["take someone confirmed as excluded for somebody the plan checks itself", "not ${S}.excluded_person($1, r.npi) and exists (", "exists ("],
  ]),
  ...inFile("src/components/roster.tsx", [["say that staff may see members at a hospital that is not in the network", "{open ? ", "{true ? "]]),
  ...inFile("src/app/(desk)/network/[id]/roster/page.tsx", [["open the roster form to every role", "if (!mayUpdateRoster(person.role)) redirect(", "if (false) redirect("]]),
  ...inFile("src/domain/stops.ts", [
    ["pay an excluded provider up to the day somebody noticed", "since: entry?.since ?? seenOn", "since: seenOn"],
    ["go by the day of somebody else with the same name", "seen.flatMap(named).find((one) => nameId(lineId, one) === r.sameAs)", "seen.flatMap(named)[0]"],
    ["go by the day of somebody else with the same name, on an older row", "named(seen.at(-1)!)[Number(nth) - 1]", "named(seen.at(-1)!)[0]"],
    ["count a match from the day somebody compared it", "having[0]?.checkedOn ?? r.resolvedOn", "r.resolvedOn"],
    ["count a match from the day there was only somebody else with that name", "entry ? seen.filter((c) => named(c).some((one) => fingerprintOf(one) === fingerprintOf(entry))) : seen", "seen"],
    ["start a hold again with every answer", "(tries.find((c) =>", "(tries.findLast((c) =>"],
    ["hold bills for the days with somebody else's name", ".some((entry) => open.has(nameId(id, entry)))", ".length > 0"],
    ["forget a confirmation about an owner", "if (person === null) return id === subject.id && ", "if (person === null) return Date.now() < 0 && "],
    ["take \"no record\" for the last word on a license that ran out", " && (c.answer!.status !== undefined || c.answer!.expires !== undefined)", ""],
    ["stop the bills for something they do not hang on", "if (!MUST_BE_IN_EFFECT.has(requirement.id)) return null;", ""],
    ["give a license back as soon as the board does", "since: takenAway ? lapse.since : null", "since: null"],
    ["hold somebody for good whose license was renewed", "since: takenAway ? lapse.since : null", "since: lapse.since"],
    ["take no record for a renewal", "} else if (lapse && status !== undefined) {", "} else if (lapse) {"],
    ["say that a license had run out when nobody ever saw that", "i === answers.length - 1 ? today : checkedOn", "today"],
    ["overlook that a license ran out since somebody asked", "i === answers.length - 1 ? today : checkedOn", "checkedOn"],
    ["count a suspension from the last answer", "since: lapse?.since ?? (stopped", "since: (stopped"],
    ["stop the money on the last good day of a license", "addDays(expires!, 1)", "expires!"],
  ]),
  ...inFile("src/domain/feed.ts", [
    ["go on paying someone confirmed on the exclusion list", "[...onFile.filter((one) => NO_PAY.includes(one.requirementId)), ...atWork]", "[...atWork]"],
    ["go on paying someone who was confirmed on the file of a hospital", "NO_PAY.includes(one.requirementId)), ...atWork]", "NO_PAY.includes(one.requirementId))]"],
    ["forget a stop once the proof is too old", "evaluate(file, today, { ageless: true })", "evaluate(file, today)"],
    ["pay from the later of two lists", "!endOf(one)).sort((a, b) => a.since.localeCompare(b.since))", "!endOf(one)).sort((a, b) => b.since.localeCompare(a.since))"],
    ["never pay someone again whom the committee approved after the match", "approvals.find((day) => day > found.on)", "undefined as string | undefined"],
    ["pay someone again because of an approval from the same day", "approvals.find((day) => day > found.on)", "approvals.find((day) => day >= found.on)"],
    ["pay for the years on the exclusion list once somebody is off it", "[member.since, ...ended, ...back].reduce(later)", "[member.since, ...back].reduce(later)"],
    ["hold it against a nurse for good that they were on the list once", "return still ? confirmedAbout([], atWork).never : null;", "return confirmedAbout([], atWork).never;"],
    ["leave a doctor with a suspended license in the directory", "since: later(member.since, lapse.since!), listed: false,", "since: later(member.since, lapse.since!), listed: true,"],
    ["hold a doctor everywhere because of a license in one state", "line.target === null || line.target === place.id || (board", "true || (board"],
    ["leave a doctor alone at a hospital that needs the license which was suspended", " || (board !== null && line.tries.at(-1)?.source === board)", ""],
    ["go by the state on the map when the license is from somewhere else", "(askedOf ?? licensingBoard(subject, place.state))", "licensingBoard(subject, place.state)"],
    ["hold nothing for a facility whose owner is excluded", "  if (owner) {", "  if (owner && Date.now() < 0) {"],
    ["take a doctor out of the directory because of a name", "named.file.record.subject.name)), listed, why", "named.file.record.subject.name)), listed: false, why"],
    ["pay on while nobody has compared a name on the list", "if (named) return", "if (named && Date.now() < 0) return"],
    ["pay for the time without a license", "[member.since, ...ended, ...back].reduce(later)", "[member.since, ...ended].reduce(later)"],
    ["put a medical group in the directory next to its doctors", "subject.facilityType === MEDICAL_GROUP", "subject.facilityType === \"\""],
    ["let someone see members at a place that is not in the network", "return line.there && OPEN.includes(line.there.status) && works?.not === null;", "return line.there && works?.not === null;"],
    ["send members to someone who may not see them there", "&& works?.not === null;", ";"],
    ["go by a line that starts next month", "l.endedOn === null && l.startedOn <= today", "l.endedOn === null"],
    ["count the time at a hospital from before it was in the network", "open.map((l) => later(startOf(l), l.organization!.since))", "open.map((l) => startOf(l))"],
    ["pay for the time in which a list said that they had left, because a later one gives an old day", "return left && startedOn <= left ? addedOn : startedOn;", "return startedOn;"],
    ["let a second organization move the first day", "l.organization!.since)).sort();", "l.organization!.since)).sort().reverse();"],
    ["pay for the time between leaving a place and coming back", "away && first > away ? [first,", "away && Date.now() < 0 ? [first,"],
    ["take somebody for gone in between whom another organization had there all along", "away && first > away ?", "away ?"],
    ["count somebody from the new list although a review had them back before it", "...(reviewed > away ? [reviewed] : [])", ""],
    ["hold bills from before somebody worked there", "OPEN.includes(stands.status) ? { since: later(stands.since, day) }", "stands.status === \"in_network\" ? { since: later(stands.since, day) }"],
    ["overlook that a later full review has the place", " && file.decision?.outcome === \"approved\" ? [file.decision.decidedOn] : [])).reduce(later, member.since)", " && Date.now() < 0 ? [file.decision!.decidedOn] : [])).reduce(later, member.since)"],
    ["take a finding of the monthly check for a full review", " && file.record.reason !== \"monitoring\" && file.decision?.outcome", " && file.decision?.outcome"],
    ["pay for the time in which a place was closed to them", "return { ...stands, ...from(reviewed) };", "return stands;"],
    ["put someone in the directory whom the hospital keeps out of it", "open.some((l) => l.listed && (l.there!.listed || l.there!.group))", "open.some((l) => l.there!.listed || l.there!.group)"],
    ["send members to a doctor in a hospital that lost its license", "open.some((l) => l.listed && (l.there!.listed || l.there!.group))", "open.some((l) => l.listed)"],
    ["leave the doctors of a place that lost its network in the directory", "now.find((l) => l.there && !OPEN.includes(l.there.status))", "now.find((l) => l.there && Date.now() < 0)"],
    ["keep a doctor at a place they have left", "const left = now.length === 0 ? lines", "const left = now.length < 0 ? lines"],
    ["take a corrected line for someone who left", "(!own || l.endedWhy === \"left\")", "true"],
    ["let an old list speak louder than a newer review", "if (end && own && end.on < reviewed)", "if (end && Date.now() < 0)"],
    ["pay an excluded provider again once they leave a place", "(OPEN.includes(stands.status) ? { status: \"out\", since, listed: false, why } : stands)", "({ status: \"out\", since, listed: false, why })"],
    ["tell both systems about someone who was never in", ": entry.status !== \"out\";", ": true;"],
    ["say nothing when somebody works at a place no more", "return [...changed, ...others];", "return changed;"],
    ["say that somebody whom nobody may pay is only out of the network", "const stands = outside(stop,", "const stands = outside(null,"],
    ["tell both systems the same again and again about somebody outside", "return same ? [] :", "return Date.now() < 0 ? [] :"],
    ["overlook that the first day on the list is another one for somebody outside", " && (stop === null || stands.since === entry.since)", ""],
    ["send claims every change about new patients", "!before || !sameForClaims(before, now)", "true"],
    ["overlook a line that only claims has", "if (stop || OPEN.includes(status)) wrong.push", "if (stop) wrong.push"],
    ["overlook somebody on the exclusion list whom claims has as out of the network", "if (stop || OPEN.includes(status)) wrong.push", "if (OPEN.includes(status)) wrong.push"],
    ["let claims pay someone whom it refused for a reason of its own", "status === \"do_not_pay\") continue;", "Date.now() < 0) continue;"],
    ["overlook that claims has another first day", ".every((what) => claims[what] === ours[what])", ".every((what) => what === \"since\" || claims[what] === ours[what])"],
    ["overlook that claims has another name for the provider", ".every((what) => claims[what] === ours[what])", ".every((what) => what === \"name\" || claims[what] === ours[what])"],
    ["overlook that claims has another name for the place", ".every((what) => claims[what] === ours[what])", ".every((what) => what === \"placeName\" || claims[what] === ours[what])"],
    ["date a provider by something that members cannot see", "(entry?.listed ? [entry.name", "(entry ? [entry.name"],
  ]),
  ...inFile("src/domain/directory.ts", [
    ["publish providers whom members must not find", "published.filter(({ entry }) => entry.listed)", "published"],
    ["say yes when nobody has said whether they take new patients", "...(listing.accepting !== null && {", "...({"],
    ["overlook that a provider is missing whether they take new patients", "plan.accepting === undefined && remark", "Date.now() < 0 && remark"],
  ]),
  ...inFile("src/domain/taxonomy.ts", [["guess the kind of doctor", "return code ? [code] : [];", "return [code ?? \"207R00000X\"];"]]),
  ...inFile("src/payer/claims.ts", [
    ["turn away a stop because an address has no street", "&& message.status === \"in_network\")", "&& message.status !== \"out\")"],
    ["take the same message twice", "if (before) return", "if (before && Date.now() < 0) return"],
    ["let an old message that comes late undo a new one", "where r.version < excluded.version", ""],
  ]),
  ...inFile("src/server/feed.ts", [
    ["forget what claims refused once something else changes", "|| before?.claims === \"waiting\" || before?.claims === \"refused\"", ""],
    ["leave an old message waiting next to the new one", "set claims = 'replaced'", "set tries = c.tries"],
    ["give two changes in one second the same date", "greatest(clock_timestamp(), max(told_at) + interval '1 second')", "coalesce(max(clock_timestamp()), clock_timestamp())"],
    ["date a change to before it waited for its turn", "greatest(clock_timestamp(),", "greatest(now(),"],
    ["never send again what got no answer", "await note(db, ws, id, { claims: \"waiting\", answer: \"No answer.\" });", "await note(db, ws, id, { claims: \"refused\", answer: \"No answer.\" });"],
    ["ask a system that is down again right away", "try_after = now() + make_interval(mins => ($3::int[])[least(c.tries + 1, cardinality($3::int[]))])", "try_after = now() + make_interval(mins => 0 * ($3::int[])[1])"],
    ["send in any order", "due.sort((a, b) => a.seq - b.seq)", "due.sort((a, b) => b.seq - a.seq)"],
    ["tell nobody that claims refused something", "if (!reply.taken) await", "if (Date.now() < 0) await"],
    ["tell nobody that claims does not answer", "if (tries === FEED.tellAfter)", "if (tries < 0)"],
    ["ask a system that is down once for every change", "if (down) throw new ClaimsDown();", ""],
    ["leave out of the log what other systems were told", "action: \"told\",", "action: \"sent\","],
  ]),
  ...inFile("src/seed/build.ts", [["leave nobody a way to ask the board again before the committee meets", "line.state === \"barred\" ? !line.confirmed :", "line.state === \"barred\" ? false :"]]),
  ...inFile("src/server/feed-commands.ts", [
    ["tell claims that somebody on the exclusion list is only out of the network", "...outside(neverPaid(npi, { subjects, files }), today,", "...outside(null, today,"],
    ["take a mailbox for the place where members go", "must(!/^p\\.?\\s*o\\.?\\s*box/i.test(street)", "must(street.length >= 0"],
    ["let anybody correct the claims system", "onDesk(ctx, \"correct the claims system\", COORDINATOR,", "onDesk(ctx, \"correct the claims system\", [ctx.person.role],"],
    ["let anybody change the address of a place", "onDesk(ctx, \"change the address of a place\", COORDINATOR,", "onDesk(ctx, \"change the address of a place\", [ctx.person.role],"],
    ["correct claims while the right line is on its way", "must(!wrong.onItsWay,", "must(wrong,"],
    ["say that claims has it right without looking", "const still = now?.find((one) => one.key === key);", "const still = undefined as Wrong | undefined;"],
    ["date a provider by a correction that only claims heard", "claims: true, members: false", "claims: true, members: true"],
    ["save an address and not tell the directory", "await log(\"place\", `Changed the address of", "if (place) return \"\";\n      await log(\"place\", `Changed the address of"],
  ]),
  ...inFile("src/server/directory.ts", [
    ["publish the desk of a real person", "and w.account_id is null", ""],
    ["date a provider by the last change of any kind", "on: shownOn ?? madeOn", "on: madeOn"],
  ]),
  ...inFile("src/app/directory/[id]/serve.ts", [
    ["date a file to a few seconds from now", "Math.min(found.changedAt.getTime(), Date.now())", "found.changedAt.getTime()"],
    ["send the whole directory to a crawler that has it", "if (hasIt(request.headers, tag, found.changedAt))", "if (Date.now() < 0)"],
    ["go by the date when the tag says that the file changed", "if (tags !== null) return", "if (tags?.includes(tag)) return"],
    ["believe a crawler that has it from the future", "since <= Date.now() && ", ""],
  ]),
  ...inFile("src/server/commands.ts", [
    ["let somebody compare a name on the day it was confirmed, for nothing", "must(!(input.outcome === \"not_the_same_person\" && line.elsewhere && today <= line.elsewhere.on),", "must(true,"],
    ["decide about someone in the network and tell nobody", "if (hold === \"all\" || (await isMember(tx, ws, file.record.subject.id))) await bringUpToDate(tx, ws, ctx.now, caseId);", ""],
    ["count someone who comes back from the day they first came", "since = case when m.status = 'ended' then excluded.since else m.since end, ", ""],
  ]),
  ...inFile("src/server/rosters.ts", [
    ["change a roster and not tell the directory", "      await bringUpToDate(tx, ws, ctx.now);\n", ""],
    ["forget the day we heard that somebody works there", "startedOn: row.startedOn ?? today, addedOn: today }", "startedOn: row.startedOn ?? today, addedOn: null }"],
    ["take a correction for somebody new", "startedOn: now.startedOn ?? was.startedOn, addedOn: was.addedOn }", "startedOn: now.startedOn ?? was.startedOn, addedOn: today }"],
  ]),
  ...inFile("src/db/rows.ts", [["forget which name or which action somebody settled", "same_as: r.sameAs ?? null,", "same_as: null,"]]),
  ...inFile("src/server/notices.ts", [["let the day go by on which somebody starts", "    await bringUpToDate(tx, ws, now);\n", ""]]),
  ...inFile("src/app/actions.ts", [["save a change and leave claims for the hourly run", "    await tellClaims();\n", ""]]),
  ...inFile("src/app/api/sweep/route.ts", [["never send again what claims did not answer", "sendEverywhere(db)", "Promise.resolve(0)"]]),
  ...inFile("db/migrations/014_feed.sql", [
    ["let someone go while claims still pays them", "last.status in ('in_network', 'on_hold')", "false"],
    ["let what was sent be changed afterwards", "old.told_at)\n     or not (new.claims = old.claims", "old.told_at) and false\n     or not (new.claims = old.claims"],
    ["say that claims need not hear what it refused", "or (old.claims = 'refused' and new.claims in ('waiting', 'replaced'))", "or old.claims = 'refused'"],
    ["let a receipt be changed", "or (old.receipt is not null and new.receipt is distinct from old.receipt)", ""],
    ["let what was sent be deleted", "if exists (select 1 from workspace where id = old.workspace_id) then\n      raise exception 'what another system", "if false then\n      raise exception 'what another system"],
    ["let someone whom nobody may pay stay in the directory", "check (coalesce(entry ->> 'status' in ('in_network', 'on_hold') or entry -> 'listed' = 'false', false)),", ""],
    ["take a change without a first day", "check (coalesce(entry ->> 'since' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and jsonb_typeof(entry -> 'listed') = 'boolean', false)),", ""],
    ["let somebody choose the number of a change", "create trigger guard_order before insert on network_change for each row execute function guard_order();", ""],
    ["put someone in the network by a message alone", "create constraint trigger guard_in_network after insert on network_change deferrable initially deferred\n  for each row when (new.entry ->> 'status' in ('in_network', 'on_hold')) execute function guard_in_network();", ""],
    ["keep someone in the network whose place has ended, in the database", " and m.status = 'active'", ""],
    ["approve somebody who was confirmed at a place where they work, in the database", "create trigger guard_confirmed_before before insert on decision for each row when (new.outcome = 'approved') execute function guard_confirmed_before();", ""],
    ["approve somebody whom nobody has looked up since, in the database", "w.line like '%:%') as over", "true) as over"],
    ["hold an owner who is gone against a facility, in the database", "w.line like '%:%') as over", "false) as over"],
    ["take any answer of the list for a clear one, in the database", "and (s.answer -> 'found' = 'false' or exists (", "and (true or exists ("],
    ["rule somebody out for good because of a namesake, in the database", "r.outcome = 'not_the_same_person' and r.resolved_on > w.confirmed_on", "false"],
    ["go by what somebody compared before it was confirmed, in the database", "r.outcome = 'not_the_same_person' and r.resolved_on > w.confirmed_on", "r.outcome = 'not_the_same_person'"],
    ["hold it against a nurse for good, in the database", "        or coalesce((\n          select later.found", "        or true or coalesce((\n          select later.found"],
    ["clear a nurse with an answer from the same day", "later.asked_on > r.resolved_on", "later.asked_on >= r.resolved_on"],
    ["clear a nurse because the roster has another name now", "            and lower(later.name) = (\n              select lower(s.name) from staff_answer s where s.workspace_id = ws and s.npi = number and s.found and s.asked_on <= r.resolved_on order by s.seq desc limit 1\n            )\n", ""],
    ["go by the first answer about a nurse and not by the last", "order by later.seq desc limit 1", "order by later.seq limit 1"],
    ["clear a nurse because the list was down", "later.found is not null and ", ""],
    ["let a clean list bring back a doctor without a decision", "exists (select 1 from provider p where p.workspace_id = ws and p.npi = number and p.kind = 'practitioner')\n        or", "false\n        or"],
    ["take a clear answer from the same day for a later one, in the database", "s.checked_on > w.confirmed_on", "s.checked_on >= w.confirmed_on"],
    ["hold what another place confirmed against someone for good", "p.npi = number and d.outcome = 'approved' and d.decided_on > found.confirmed_on", "false"],
    ["forget what another place confirmed", "r.outcome = 'same_person' and starts_with(r.finding_id, 'staff_exclusion:' || number || '/')", "false"],
    ["forget what was confirmed on a file of their own", "p.npi = number and r.outcome = 'same_person' and r.finding_id not like", "p.npi = number and false and r.finding_id not like"],
    ["end an exclusion with an approval from the same day", "d.outcome = 'approved' and d.decided_on > found.confirmed_on", "d.outcome = 'approved' and d.decided_on >= found.confirmed_on"],
  ]),
  ...inFile("db/migrations/013_roster.sql", [
    ["take a decision with no evidence in it", "if jsonb_typeof(new.evidence -> 'lines') is distinct from 'array' or", "if false and"],
    ["let the medical director sign a file that is not clean, in the database", "if new.route = 'medical_director' and", "if false and"],
    ["approve a file with a line open, in the database", "line ->> 'state' is distinct from 'done'", "false"],
    ["approve someone confirmed on an exclusion list, in the database", "r.case_id = new.case_id and r.outcome = 'same_person'", "false"],
    ["approve a place while an excluded person still works at one of its clinics", "l.ended_on is not null and l.ended_on <= new.decided_on", "l.ended_on <= new.decided_on"],
    ["approve a place before an excluded person has left", "l.ended_on is not null and l.ended_on <= new.decided_on", "l.ended_on is not null"],
    ["list a physician as supervised, in the database", "check (works_as <> 'supervised' or ", "check (true or "],
    ["list supervised staff in the directory, in the database", "check (not listed or works_as in ('independent', 'hospital'))", "check (true)"],
    ["list an organization as somebody who works there, in the database", "npi = new.npi and kind = 'organization'", "false"],
    ["change what the exclusion list said about someone", "create trigger add_only before update or delete on staff_answer for each row execute function add_only();", ""],
    ["empty the list of what the exclusion list said", "create trigger keep_all before truncate on staff_answer for each statement execute function keep_history();", ""],
    ["forget to note what a file says about staff", "create trigger note_staff_answer after insert on source_check for each row when (new.requirement_id = 'staff_exclusion') execute function note_staff_answer();", ""],
    ["approve a place where someone works who is excluded on their own file, in the database", "and excluded_person(c.workspace_id, l.npi)", "and false"],
    ["list hospital staff at a clinic, in the database", "(new.works_as <> 'hospital' or facility_type = 'Hospital')", "true"],
    ["list one person twice at one place", "create unique index one_line_at_a_time", "create index one_line_at_a_time"],
    ["rewrite a line of a roster", "to_jsonb(new) - 'ended_on' - 'ended_why' is distinct from to_jsonb(old) - 'ended_on' - 'ended_why'", "false"],
    ["end a line of a roster twice", "if old.ended_on is not null or", "if"],
    ["remove a line of a roster", "raise exception 'a line of a roster is ended, never removed' using errcode = 'restrict_violation';", "return old;"],
  ]),
  ...inFile("src/domain/lesson.ts", [
    ["take a note to the AI that gives away the answer", "if (told) return", "if (false) return"],
    ["take a note to the AI with a long number", 'if (/\\d[\\d\\s-]{3,}\\d/.test(note)) return "Leave out long numbers. Write where to look.";', ""],
    ["take a note to the AI in several lines", 'if (/[\\p{Cc}\\u2028\\u2029]/u.test(note)) return "Write it on one line.";', ""],
  ]),
  ...inFile("src/server/lessons.ts", [
    ["let someone approve their own note to the AI", 'must(lesson.by.id !== ctx.person.id, "You wrote this note, so someone else has to approve it.");', ""],
    ["take a note to the AI about something it read right", 'must(!value.first || !sameValue(value.first.value, value.person.value), "The AI read this one right, so there is nothing to learn.");', ""],
    ["take a Social Security number in a note to the AI", "noSsn(written).replace", "written.replace"],
    ["take notes to the AI without end", "must(all.length < LESSON_LIMITS.perDesk,", "must(true,"],
    ["take two notes to the AI about one thing", "must(!all.some((l) => l.scan === page.scan && l.field === field && !l.stoppedBy),", "must(true,"],
    ["let any role teach the AI", 'onDesk(ctx, "teach the AI", COORDINATOR,', 'onDesk(ctx, "teach the AI", ["coordinator", "compliance", "medical_director", "committee_chair"],'],
    ["show one desk the notes of another", "where l.workspace_id = $1 order by", "where $1::uuid is not null order by"],
  ]),
  ...inFile("src/server/recall.ts", [
    ["give the AI a note that nobody approved", "\n       and exists (select from credentialing.lesson_step s where s.workspace_id = l.workspace_id and s.lesson_id = l.id and s.what = 'approved')", ""],
    ["give the AI a note that was stopped", "\n       and not exists (select from credentialing.lesson_step s where s.workspace_id = l.workspace_id and s.lesson_id = l.id and s.what = 'stopped')", ""],
    ["give the AI a note from a page that looks different", "alike: 0.6,", "alike: 0,"],
    ["give the AI a note about another field", "field = any($3::text[])", "$3::text[] is not null"],
    ["give the AI the notes of another desk", "where workspace_id = $1 and field", "where $1::uuid is not null and field"],
    ["give the AI the notes that fit least", "order by page_vector <=> $2::vector, seq desc", "order by page_vector <=> $2::vector desc, seq"],
  ]),
  ...inFile("db/migrations/012_escalation.sql", [
    ["let anyone answer a colleague's question, in the database", "if new.kind = 'answered' and not exists", "if false and not exists"],
    ["take one check by hand for two, in the database", "where line ->> 'state' in ('done', 'barred') and c.method = 'by_hand'", "where false and c.method = 'by_hand'"],
    ["decide while a colleague still has a question, in the database", "  if exists (\n    select 1 from escalation e", "  if false and exists (\n    select 1 from escalation e"],
    ["let someone decide after they answered a question, in the database", "and case_id = new.case_id and kind = 'answered'", "and case_id = new.case_id and false"],
    ["allow an answer to be edited", "array['escalation', 'escalation_reply']", "array['escalation']"],
  ]),
  ...inFile("src/domain/evaluate.ts", [
    ["count a check by hand that nobody repeated", "  if (inDoubt) {", "  if (Date.now() < 0) {"],
    ["pass two checks by hand that differ", "if (differ.length > 0) return add(\"hands_differ\"", "if (Date.now() < 0) return add(\"hands_differ\""],
    ["let one person do both checks by hand", " && c.checkedBy !== check.checkedBy", ""],
    ["count a first check by hand of any age", "c.checkedBy !== check.checkedBy && inTime(c, maxAgeDays, today)", "c.checkedBy !== check.checkedBy"],
    ["tell the second person what the first one saw", "`One person checked this by hand on ${longDate(check.checkedOn)}.", "`One person checked this by hand and saw ${answer.status}."],
    ["keep a check by hand after the source answered for itself", "return last(sinceItAnswered(checks).filter((c) => c.method === \"by_hand\")) ??", "return last(checks.filter((c) => c.method === \"by_hand\")) ??"],
    ["lose a check by hand when the source stays silent", "return last(sinceItAnswered(checks).filter((c) => c.method === \"by_hand\")) ??", "return"],
    ["forget what a source said when it does not answer the next time", "(said && inTime(said, maxAgeDays, today) ? said : last(checks))", "last(checks)"],
    ["go on with an old answer because the source is silent now", "(said && inTime(said, maxAgeDays, today) ? said : last(checks))", "(said ?? last(checks))"],
    ["say nothing when the source had said something else before", "if (saidBefore && ACTIVE.test(", "if (saidBefore && Date.now() < 0 && ACTIVE.test("],
    ["show a single check by hand once it is old", "hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null", "hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null && inTime(check, maxAgeDays, today)"],
    ["hide a check by hand that two people did", "repeatOf(check, checks, maxAgeDays, check.checkedOn) === null", "repeat === null"],
    ["let a file be declined over an open question", ": !asked && (barred.length > 0", ": (barred.length > 0"],
    ["go on reading what nobody can read, after asking for a clear copy", "return asked ? \"with_applicant\" : \"read\";", "return \"read\";"],
    ["go on while a colleague still has a question", "return line.escalation && [", "return false && ["],
    ["let someone decide after they answered a question", "      ...file.escalations.flatMap((e) => [e.askedBy, e.reply?.by ?? null]),\n", ""],
    ["hold files decided earlier to the new rule about checks by hand", "check?.method === \"by_hand\" && !file.decision;", "check?.method === \"by_hand\";"],
    ["buy time by asking a source again", "line.tries.find((c) => c.outcome === \"answered\")?.checkedOn", "line.tries.findLast((c) => c.outcome === \"answered\")?.checkedOn"],
  ]),
  ...inFile("src/domain/evidence.ts", [
    ["copy a question about a Data Bank result into the decision", "(line.requirement.restricted ? sealWords(e) : e)", "e"],
    ["copy why a Data Bank finding was settled into the decision", "resolution && line.requirement.restricted ? sealReason(resolution) : resolution", "resolution"],
    ["overlook an answer from a colleague changed after the signature", "        (later.asked ?? []).every((asked) => same(asked, typeof asked.question === \"string\" ? file.escalations : file.escalations.map(sealWords))) &&\n", ""],
  ]),
  ...inFile("src/domain/remedy.ts", [
    ["ask the applicant about a Data Bank result", "  !line.requirement.restricted &&\n  !isWaiting", "  !isWaiting"],
    ["ask someone about a Data Bank result who may not open it", "(line.requirement.restricted ? [\"medical_director\"] : [\"compliance\", \"medical_director\", \"coordinator\"])", "[\"compliance\", \"medical_director\", \"coordinator\"]"],
    ["ask the chair, who has to decide", "[\"compliance\", \"medical_director\", \"coordinator\"])", "[\"compliance\", \"medical_director\", \"coordinator\", \"committee_chair\"])"],
    ["let someone ask themselves", "colleague.id !== asker.id && ", ""],
    ["draw every medical director into one file", "return !took.has(colleague.id) && !canStillDecline(", "return Date.now() < 0 && !canStillDecline("],
    ["forget who still has a question", ", ...file.escalations.filter((e) => !e.reply).map((e) => e.to)]", "]"],
    ["leave a page that nobody can read without a way out", "    line.state === \"read\" ||\n", ""],
    ["take an old check for a step on the way to a new one", "const first = line.state === \"confirm\" ? (line.repeat ?? line.check!) : null;", "const first = line.tries.find((c) => c.method === \"by_hand\") ?? null;"],
    ["say that two checks differ when they do not", "open.some((f) => f.kind === \"hands_differ\") ? \"Look again", "line.tries.some((c) => c.method === \"by_hand\") ? \"Look again"],
    ["tell the second person how the first one checked", "(line.hidden ? \"Checked by hand. How stays hidden until someone else has done the same check.\" : `Checked by hand. How: ${check.reference}`)", "`Checked by hand. How: ${check.reference}`"],
    ["leave a failed line without a way out", "if ([\"done\", \"barred\"].includes(line.state) || (open.length === 0 && !line.escalation)) return [];", "if (line.state !== \"check\") return [];"],
    ["leave out that a source had failed", "if (silent > 0) says.push(", "if (Date.now() < 0) says.push("],
    ["send the second check to whoever did the first", "return line.state !== \"confirm\" || line.repeat !== null || line.check!.checkedBy !== person.id;", "return true;"],
  ]),
  ...inFile("src/domain/notices.ts", [
    ["leave a colleague in the dark about a question", "tell([e.to], \"escalated\"", "tell([], \"escalated\""],
    ["keep a colleague's answer from whoever asked", "tell([e.askedBy], \"replied\"", "tell([], \"replied\""],
    ["keep a late question between two people", "if (e.dueOn < today) tell(", "if (Date.now() < 0) tell("],
    ["send for a second check from whoever did the first", "p.role === \"coordinator\" && p.id !== check.checkedBy", "p.role === \"coordinator\""],
  ]),
  ...inFile("src/server/commands.ts", [
    ["let the same person repeat their own check", "    must(line.state !== \"confirm\" || line.repeat || line.check!.checkedBy !== ctx.person.id, \"You did this check. Someone else has to repeat it.\");\n", ""],
    ["let anyone answer a colleague's question", "    if (asked.to !== ctx.person.id) throw new NotTheirs(\"Only the person who was asked can answer.\");\n", ""],
    ["answer a question that is closed", "  must(!asked.reply, \"This question is closed.\");\n", ""],
    ["settle a problem while a colleague still has a question about it", "    must(!line.escalation, \"A colleague was asked about this line. Wait for the answer, or take the question back.\");\n", ""],
    ["ask the last medical director who could check a decline", "    must(!hasToStayOut(to, file, people), \"One medical director has to stay out of this file, to check a decline if it comes to that. Ask someone else.\");\n", ""],
    ["put why a Data Bank finding was settled in the log", "${line.requirement.restricted ? \"\" : ` ${reason}`}", " ${reason}"],
    ["tell the log how the first person checked", "${after.hidden ? \"How stays hidden until someone else has done the same check.\" : `How: ${check.reference}`}", "How: ${check.reference}"],
    ["take four emoji for a sentence", "must([...clean].length >= atLeast", "must(clean.length >= atLeast"],
    ["ask two colleagues at once", "    must(!line.escalation, \"A colleague was already asked about this line.\");\n", ""],
    ["take a letter in place of a document", "    must(canExplain(line), \"A letter cannot take the place of this document.\");\n", ""],
    ["take a letter nobody asked for", "    must(request, \"Nobody is waiting for this.\");\n    const line = ", "    const line = "],
    ["take a Social Security number in a question", "safeText(input.question, 15, \"The question\")", "input.question"],
    ["take a Social Security number in an answer", "safeText(answer, 15, \"The answer\")", "answer"],
    ["take a Social Security number in a letter", "safeText(text, 30, \"Your letter\")", "text"],
    ["put a question about a Data Bank result in the log", "(line.requirement.restricted ? \".\" : `: ${words}`)", "`: ${words}`"],
  ]),
  ...inFile("src/components/evidence.tsx", [
    ["show the second person what the first one saw", "if (line.hidden) return <p>", "if (Date.now() < 0) return <p>"],
    ["show compliance why a Data Bank finding was settled", "{reads ? resolution.reason : \"Only the people who review the file can read why.\"}", "{resolution.reason}"],
  ]),
  ...inFile("src/components/remedy.tsx", [
    ["show the forms to people who cannot use them", "works ? formFor(way, props) : null", "formFor(way, props)"],
    ["offer a question to someone who has to stay out", " && !hasToStayOut(p, file, people)", ""],
    ["offer the answer to someone who was not asked", "open && e.to === person.id ? (", "open ? ("],
    ["show compliance a question about a Data Bank result", "line.requirement.restricted && !REVIEWERS.includes(person.role)", "Date.now() < 0"],
  ]),
  ...inFile("db/migrations/011_lesson.sql", [
    ["let the database take it when someone approves their own note", "create trigger second_person before insert on lesson_step for each row execute function second_person();\n", ""],
    ["rewrite a note to the AI", "create trigger add_only before update or delete on lesson for each row execute function add_only();\n", ""],
    ["take back an approval of a note", "create trigger add_only before update or delete on lesson_step for each row execute function add_only();\n", ""],
    ["empty the list of notes to the AI", "create trigger keep_all before truncate on lesson for each statement execute function keep_history();\n", ""],
    ["empty the list of approvals of notes", "create trigger keep_all before truncate on lesson_step for each statement execute function keep_history();\n", ""],
  ]),
  ...inFile("src/domain/ssn.ts", [
    ["store a Social Security number in raised digits", 'text.normalize("NFKC")', "text"],
    ["store a Social Security number in groups of another size", " || makesNine(plain)", ""],
    ["store a Social Security number that ends like a year", "SSN.test(plain) || ", ""],
    ["store a Social Security number in Arabic digits", '.replace(/\\p{Nd}/gu, (digit) => (/[0-9]/.test(digit) ? digit : "0"))', ""],
  ]),
  ...inFile("src/domain/dates.ts", [["date an evening signature tomorrow", 'timeZone: "America/Chicago"', 'timeZone: "UTC"']]),
  ...inFile("src/domain/application.ts", [
    ["let a name add lines to the application", 'if (/[\\p{Cc}\\u2028\\u2029]/u.test(text)) return "Write this on one line.";', ""],
    ["take a Social Security number on the application", "hasSsn(text) ?", "false ?"],
    ["take a real NPI number for a made-up one", "% 10 === 0", "% 10 === 11"],
    ["skip the question about a gap", "return gaps.length > 0 ? note(", "return false ? note("],
    ["keep a reason that was given for another gap", "gapText(gapsIn(next.jobs, today)) === gapText(gapsIn(answers.jobs, today))", "true"],
    ["store characters that nobody can see", 'text.replace(/[\\p{Cf}\\p{DI}\\u2800]/gu, "")', "text"],
    ["store a gap that can pass for the space in front of an answer", '.replace(/\\p{Zs}+/gu, " ")', ""],
    ["sign with a sentence after the name", '.replace(TITLES, "")', '.replace(/,.*$/, "")'],
    ["sign with a drawing after the name", "(typed === name || NAME.test(typed)) && ", ""],
    ["take a job that started in the year 201", "job.from < EARLIEST_JOB", "false"],
    ["take a yes about discipline without a word on what happened", 'a.discipline === "yes" ? note(', "false ? note("],
    ["take a job that ends before it starts", "job.to < job.from", "false"],
  ]),
  ...inFile("src/domain/policy.ts", [
    ["let a facility in without a license", 'new Set(["license", "facility_license", "medicare_agreement"])', 'new Set(["license"])'],
    ["explain a board action away", 'board_action: ["for_committee"]', 'board_action: ["explained", "for_committee"]'],
    ["explain away a license that is not in effect", 'not_in_effect: ["for_committee"]', 'not_in_effect: ["explained", "for_committee"]'],
    ["explain a felony away", 'declared: ["for_committee"]', 'declared: ["explained", "for_committee"]'],
    ["keep lost privileges from the committee", '  declared: "Action against a license, lost privileges, a felony conviction, a limit on doing the work or illegal drug use, reported by the applicant.",\n', ""],
    ["keep federal tort cover from the committee", '  tort_cover: "Federal tort cover in place of a policy.",\n', ""],
    ["let a coordinator explain cover below the minimum", 'low_cover: ["for_committee"]', 'low_cover: ["explained", "for_committee"]'],
    ["keep the tribal exemption from the committee", '  license_exemption: "A license from another state, used under the tribal health program exemption.",\n', ""],
  ]),
  ...inFile("src/domain/evaluate.ts", [
    ["let a source that is down pass", 'add("source_down",', `if (${NEVER}) add("source_down",`],
    ["let Inactive pass as active", "const ACTIVE = /^active$/i", "const ACTIVE = /active/i"],
    ["pass a license when the source has no record", 'add("not_found",', `if (${NEVER}) add("not_found",`],
    ["pass a record that does not say whether it is in effect", 'unclear("There is a record, but it does not say whether it is in effect.")', "void 0"],
    ["pass a license that ran out", "} else if (answer.expires && answer.expires < today) {", `} else if (${NEVER}) {`],
    ["pass an expired copy when the source gives no end date", "if (!answer.expires && copyEnds && copyEnds < today)", `if (${NEVER})`],
    ["pass an end date nobody can read", "if (answer.expires && !isDate(answer.expires)) {", `if (${NEVER}) {`],
    ["ignore a different number at the source", "else if (given && !same(given, answer.number!))", `else if (${NEVER})`],
    ["ignore a different name at the source", "if (!knownAs(name, subject)) add(", `if (${NEVER}) add(`],
    ["ignore a different name in the Data Bank", "if (!knownAs(answer.name, subject)) add(", `if (${NEVER}) add(`],
    ["pass a discipline answer that lists nothing at all", 'if (!answer.actions) unclear("It does not say whether any board has acted.");', ""],
    ["overlook discipline the application left out", "if (shown && !saidYes)", `if (${NEVER})`],
    ["overlook a felony the applicant reports", 'if (said) add("declared",', `if (${NEVER}) add("declared",`],
    ["wait for a board before the committee hears of discipline", 'if (said) add("declared",', 'if (said && field !== "discipline_disclosed") add("declared",'],
    ["see only the first gap in the work history", "else for (const gap of gaps) add(", "else for (const gap of gaps.slice(0, 1)) add("],
    ["overlook discipline only the applicant reports", "if (!shown && saidYes)", `if (${NEVER})`],
    ["put Data Bank content in a finding", "`Open the result to read what it says.", "`${actions[0].what.text}"],
    ["accept checks of any age", "age > maxAgeDays)", "age > 99999)"],
    ["accept insurance that has ended", 'if (expires < today) add("expired"', `if (${NEVER}) add("expired"`],
    ["accept cover below the minimum", 'money(value("per_claim")!) < PLAN.minimumCover.perClaim || money(value("aggregate")!) < PLAN.minimumCover.aggregate', NEVER],
    ["accept a survey of any age", "addMonths(surveyed, PLAN.surveyAcceptedForMonths) >= today", "true"],
    ["accept a signature from the future", "if (signed > today) {", `if (${NEVER}) {`],
    ["skip the human review", 'return line.review || line.findings.length > 0 ? "done" : "review"', 'return "done"'],
    ["keep a review after the evidence changed", "r.lineId === id && r.fingerprint === fingerprint", "r.lineId === id"],
    ["keep a settlement after the evidence changed", "r.findingId === findingId && r.fingerprint === fingerprint", "r.findingId === findingId"],
    ["finish a line when one of its problems is settled", 'if (open.length > 0) return "settle";', 'if (open.length > 0 && open.length === line.findings.length) return "settle";'],
    ["raise only the first problem on a line", "const findings = problems.map(toFinding);", "const findings = problems.slice(0, 1).map(toFinding);"],
    ["approve a license that is not in effect", 'line.findings.some((f) => f.kind === "not_in_effect" && f.resolution)', NEVER],
    ["approve someone confirmed to be on an exclusion list", "if (!line.gone && line.confirmed)", "if (Date.now() < 0)"],
    ["stretch the tribal exemption to people it does not employ", "location.tribalProgram && location.employed", "location.tribalProgram"],
    ["check only the owners in the profile", "...new Map(added.map((o) => [o.id, o])).values()", ""],
    ["check only the first owner", "return ownersOf(file)\n", "return ownersOf(file).slice(0, 1)\n"],
    ["ignore owners who differ from the profile", "if (differences.length > 0)", `if (${NEVER})`],
    ["drop a requirement when the answer is not a clear no", 'r.value.toLowerCase() === "no")', "r.value !== null)"],
    ["judge an old decision by today's date", "file.decision?.decidedOn ?? asOf", "asOf"],
    ["keep a monthly finding from the committee", 'file.record.reason === "monitoring" && findings.length > 0', NEVER],
    ["forget who checked by hand", "...file.checks.map((c) => c.checkedBy),", ""],
    ["forget who asked the applicant", "...file.requests.map((r) => r.sentBy),", ""],
  ]),
  ...inFile("src/domain/evidence.ts", [
    ["leave the documents out of the fingerprint", "text: sha256(body)", 'text: ""'],
    ["leave Data Bank answers out of the fingerprint", "sealed: sha256(check.answer)", 'sealed: ""'],
    ["copy Data Bank answers into the decision", "line.check && line.requirement.restricted ?", `line.check && ${NEVER} ?`],
    ["overlook a source's answer changed after the signature", "same(check, isSealed(check) ? file.checks.map(seal) : file.checks) &&", ""],
    ["overlook a review changed after the signature", "same(review, file.reviews) &&", ""],
    ["overlook a value changed after the signature", "readings.every((reading) => same(reading, file.readings)) &&", ""],
    ["overlook a settlement changed after the signature", "findings.every(({ resolution }) => same(resolution, typeof resolution?.reason === \"object\" ? file.resolutions.map(sealReason) : file.resolutions))", "true"],
    ["overlook a document changed after the signature", "sha256(file.documents.find((d) => d.id === id)?.body) === text", "true"],
    ["trust the stored fingerprint", "evidenceHash(decision.evidence) !== decision.evidenceHash", "false"],
  ]),
  ...inFile("src/domain/cost.ts", [
    ["forget the papers that run out every year", "network.clinicians * toRead(EVERY_YEAR.clinician, model)", "0"],
    ["forget the pages that are read twice", "((1 + READ_AGAIN) * once)", "once"],
    ["count fewer providers than there are", "clinicians: 24_114", "clinicians: 14_114"],
    ["send the W-9 to the model", "application: 13, \"curriculum vitae\"", "\"W-9\": 1, application: 12, \"curriculum vitae\""],
  ]),
  ...inFile("docs/reference/proof.md", [["name a safeguard that is not there", "`let a facility in without a license`", "`let a clinic in without a license`"]]),
  ...inFile("src/domain/decide.ts", [
    ["let people decide files they worked on", "if (workedOn.has(person.id))", `if (${NEVER})`],
    ["let the medical director sign a committee file", 'evaluation.route === "committee" && person.role !== "committee_chair"', NEVER],
    ["decide while lines are open", 'if (evaluation.stage !== "ready")', `if (${NEVER})`],
    ["approve a file that is ruled out", "if (evaluation.barred.length > 0)", `if (${NEVER})`],
    ["decline without a written reason", "if (input.reason.trim().length < 15)", `if (${NEVER})`],
    ["decline on board certification alone", 'if (input.grounds === "board_certification_only")', `if (${NEVER})`],
    ["let the medical director decline", 'input.outcome === "declined" && person.role !== "committee_chair"', NEVER],
    ["decline a clean file without a vote", 'evaluation.route === "committee" || outcome === "declined"', 'evaluation.route === "committee"'],
    ["take a second reviewer from any role", '(reviewer.role === "medical_director" || reviewer.role === "committee_chair")', "true"],
    ["take a second reviewer who worked on the file", " && !workedOn.has(reviewer.id)", ""],
  ]),
  ...inFile("src/domain/monitor.ts", [
    ["flag old discipline again every month", "settled.some((r) => r.approved && r.sameAs === finding.sameAs)", "false"],
    ["flag nothing in the monthly check", "hits.filter((hit) => !isKnown(hit))", "[] as Hit[]"],
    ["add nothing to a file that is already open", "return isNews(check, open) || (maxAgeDays", "return (maxAgeDays"],
    ["leave old proof on a file after the list said the same again", " || (maxAgeDays !== null && daysBetween(line.check!.checkedOn, check.checkedOn) > maxAgeDays)", ""],
    ["forget to ask again about someone new when the list was down", "if (!line) return found.has(check);", "if (!line) return false;"],
    ["leave a clean answer about staff off a file that waits for it", "if (!line.check) return line.requirement.per === \"staff\";", "if (!line.check) return false;"],
    ["see that a license was renewed and tell nobody", "(isNews(check, open) || line.findings.some((f) => f.kind === \"out_of_date\"))", "false"],
    ["leave old proof on a file although the list was clean this month", " || line.findings.some((f) => f.kind === \"out_of_date\"))", ")"],
    ["put every clean answer of the month on an open file", "return line.findings.length > 0 && !line.confirmed && ", "return "],
  ]),
  ...inFile("src/server/commands.ts", [
    ["let the plan change an answer the applicant typed", "file.readings.some((r) => r.documentId === document.id && r.reader === caseId)", "false"],
    ["ask the registry without end", '(await mayAskRegistry(ctx.db, ctx.workspaceId)) ? askRegistry(row.npi) : "too often"', "askRegistry(row.npi)"],
    ["ask the registry about a line it knows nothing of", "if (!wanted) return null;", "if (!line) return null;"],
    ["let one desk fill the database", "must(await mayChange(tx, ws), ", "must(true, "],
    ["make something up about a real person", "const real = couldBeReal(file.record.subject.npi);", "const real = false;"],
    ["let any role run any command on a file", 'if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role cannot do this.");\n    if (ctx', "if (ctx"],
    ["let any role run any command on a desk", 'if (!roles.includes(ctx.person.role)) throw new NotTheirs("Your role cannot do this.");\n    // Asked', "// Asked"],
    ["pay for an answer that a used-up desk cannot keep", "    must(await mayChange(ctx.db, ctx.workspaceId), FULL);\n", ""],
    ["let an applicant into someone else's file", 'if (ctx.person.role === "applicant" && ctx.person.caseId !== caseId) throw', "if (false) throw"],
    ["make a change without a line in the log", 'await insert(tx, "audit_event", [rows.auditRow(ws, { at: ctx.now.toISOString(), actor: ctx.person.id, action, caseId, summary, detail })]);', ""],
    ["write somebody else's name in the log", "actor: ctx.person.id, action, caseId, summary, detail", 'actor: "nora", action, caseId, summary, detail'],
    ["review evidence nobody looked at", "must(line.fingerprint === fingerprint", "must(true"],
    ["settle evidence nobody looked at", "must(finding.fingerprint === input.fingerprint", "must(true"],
    ["sign evidence nobody looked at", "must(input.fingerprint === hash", "must(true"],
    ["settle a problem in a way it does not allow", "must(finding.settledBy.includes(input.outcome)", "must(true"],
    ["take a person's reading without a quote", "must(isGrounded(document.body, reading)", "must(true"],
    ["take a person's reading in any form", "must(fits(input.field, reading)", "must(true"],
    ["store a Social Security number", "must(!hasSsn(clean)", "must(true"],
    ["open a Data Bank result to compliance", "REVIEWERS, async ({ state, log })", "[...REVIEWERS, \"compliance\"], async ({ state, log })"],
    ["ask the monthly questions from the wrong file", ' && f.record.reason !== "monitoring").at(-1)', ").at(-1)"],
    ["let a monthly finding push the full review back", 'addMonths(today, input.reviewInMonths!), why === "monitoring"]', "addMonths(today, input.reviewInMonths!), false]"],
    ["keep new owners out of the profile", 'await insert(tx, "owner", added.map(', 'await insert(tx, "owner", added.slice(0, 0).map('],
  ]),
  ...inFile("src/app/actions.ts", [
    ["forget the address when someone starts over", "session.workspaceId, await visitorMark()", "session.workspaceId, null"],
    ["throw away what someone signed by starting over", 'if (session.owned) redirect("/queue");', ""],
  ]),
  ...inFile("src/server/workspace.ts", [
    ["let starting over get around the limit", "createWorkspace(db, openedFrom, old.lookups)", "createWorkspace(db, null, old.lookups)"],
    ["let one address fill the demo", " && n.same < LIMITS.fromOneAddressADay", ""],
    ["let everyone in at once", " && n.recent < LIMITS.fromEveryoneAMinute", ""],
    ["take away a copy someone is using", "last_used_at < now() - interval '1 day' and id in", "id in"],
    ["sweep away what someone signed", "where account_id is null and (last_used_at", "where (last_used_at"],
    ["sign on a made-up day", "now: row.accountId ? new Date() : ", "now: "],
    ["let signed applications take the place of visitors", "from credentialing.workspace where account_id is null`", "from credentialing.workspace`"],
    ["look up a cookie that is not an id", "/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)", "true"],
  ]),
  ...inFile("src/server/applications.ts", [
    ["store an answer that has a problem", "for (const { field } of problems) Object.assign(next, { [field]: draft.answers[field] });", ""],
    ["undo what someone corrected about themselves", "(another || next[field] === \"\")", "true"],
    ["ask the registry about a made-up number", "!couldBeReal(npi) || alreadyKnown ? null", "alreadyKnown ? null"],
    ["let one account keep the registry busy", "lookups > MOST.lookups ?", "false ?"],
    ["take the number of an organization", "if (reply?.outcome === \"organization\") return", `if (${NEVER}) return`],
    ["say that the registry did not answer when nobody asked it", "lookups > MOST.lookups ? null :", "lookups > MOST.lookups ? ({ outcome: \"down\" } as const) :"],
    ["date the registry's answer on the day of the signature", "checkedOn: registry.askedOn", "checkedOn: today"],
    ["sign with a question still open", "if (open) return `One", "if (Date.now() < 0) return `One"],
    ["sign answers that changed after they were shown", "if (shownMark(draft.answers) !== input.shown)", `if (${NEVER})`],
    ["sign without agreeing to sign on screen", "if (!input.agreed)", `if (${NEVER})`],
    ["sign with somebody else's name", "if (!sameName(typedName, draft.answers.name))", `if (${NEVER})`],
    ["sign after being signed out", "if (!(await stillSignedIn(tx, account)))", `if (${NEVER})`],
    ["sign questions that changed after they were shown", ", printForm(formOf(answers, null))]", "]"],
    ["take a list of jobs from a field on a form", 'field !== "jobs" && ', ""],
    ["sign without the password", "if (entered.stop) return entered.stop as { ok: false; error: string };", ""],
    ["sign twice with two taps", "if (problem) return { ok: false, error: problem };", ""],
    ["let one account send applications without end", "if (sent >= MOST.applications)", `if (${NEVER})`],
    ["send two applications for one NPI number", "if (await alreadySent(tx, account.id, draft.answers.npi))", `if (${NEVER})`],
    ["call a changed application intact", "intact: sha256(signed) === hash", "intact: true"],
    ["show one account what another has signed", "where account_id = $1 order by signed_at desc", "where $1::text is not null order by signed_at desc"],
    ["show a signature as a wrong password", "  await writeEvent(desk.db, \"password_confirmed\"", "  if (Date.now() < 0) await writeEvent(desk.db, \"password_confirmed\""],
    ["leave the registry's answer off the file", "if (registry?.npi === answers.npi) {", `if (${NEVER}) {`],
  ]),
  ...inFile("src/sources/registry.ts", [
    ["take an error from the registry for an answer", "if (!response.ok) throw new Error(\"The registry did not answer.\");", "if (!response.ok) return [];"],
  ]),
  ...inFile("src/server/session.ts", [
    ["open somebody's own desk to anyone with its number", "if (workspace.accountId !== null && workspace.accountId !== (await currentAccount())?.id) return null;", ""],
  ]),
  ...inFile("src/domain/typed.ts", [
    ["lose a job that was typed beside the other button", 'return typed || form.has("add") ? job : null;', 'return form.has("add") ? job : null;'],
    ["take text of any length from a form", "value.length <= 5000 && ", ""],
    ["let a browser hand in a list of jobs", "  delete typed.jobs;\n", ""],
    ["call half a date a day that does not exist", '[day && day.padStart(2, "0")]', '[day.padStart(2, "0")]'],
    ["say nothing about a number that nobody has", " && !couldBeReal(digits)", " && false"],
    ["check a job in the browser by other rules", "if (job) return jobProblems(", "if (job) return [];\n  if (job) return jobProblems("],
  ]),
  ...inFile("src/components/use-checked.ts", [
    ["say nothing about a wrong box until someone goes on", "    if (!isEmpty(box) || problem(key)) lookAt(key);\n", ""],
    ["complain about every empty box someone passes", "if (!isEmpty(box) || problem(key)) lookAt(key);", "lookAt(key);"],
    ["complain about a date that is half typed", "if (!box || box.contains(event.relatedTarget)) return;", "if (!box) return;"],
    ["leave an error standing after it was put right", 'if (problem(key) || target.type === "radio") lookAt(key);', 'if (target.type === "radio") lookAt(key);'],
    ["look at one box of a job and forget the others", "Object.fromEntries([...new Set([...Object.keys(before), key])].map((k) => [k, now[k] ?? null]))", "({ ...before, [key]: now[key] ?? null })"],
    ["send a part with something wrong in it", "    event.preventDefault();\n    setFound(wrong);", "    setFound(wrong);"],
    ["leave someone to look for the problem", '?.focus();\n  }, [state, stops]);', ';\n  }, [state, stops]);'],
    ["ask for everything before someone may go back", 'if (!typed.has(key) || "anyway" in by.dataset)', 'if ("anyway" in by.dataset)'],
    ["lose something typed wrong without a word", 'if (!typed.has(key) || "anyway" in by.dataset) delete', "delete"],
    ["lose half a job without a word", "      if (JOB.some((key) => typed.has(key))) JOB.forEach((key) => typed.add(key));\n", ""],
    ["hold back someone who wants to leave it out", ' || "anyway" in by.dataset', ""],
    ["comment on a name that is half typed", 'if (key === "npi" || cautions[key]) ', ""],
  ]),
  ...inFile("src/components/answers.tsx", [["leave what was typed behind when someone jumps to another part", 'form={PART} name="to" value={id}', 'name="to" value={id}']]),
  ...inFile("src/components/apply-form.tsx", [
    ["forget a yes when someone looks something up", '          <input type="hidden" name={name} value="yes" />\n', ""],
    ["send a signature with another name on it", "if (!matches) wrong.typedName", "if (!name) wrong.typedName"],
    ["send a signature without the box", 'if (!data.has("agreed"))', `if (${NEVER})`],
    ["send a signature without the password", 'if (!data.get("password"))', `if (${NEVER})`],
    ["say about a job only that something is wrong", '<Wrong id={`${id}-to`}>{to.wrong}</Wrong>', '<Wrong id={`${id}-to`}>{undefined}</Wrong>'],
    ["make no look chosen before anyone chose", "choice(value === \"no\" && !yes)", "choice(value !== \"yes\")"],
    ["send a yes for a no", "name={name} value=\"no\"", "name={name} value=\"yes\""],
    ["tell a person that they only look around", "{password && <p", "{<p"],
    ["leave someone who looks around without a password", " defaultValue={password ?? undefined}", ""],
  ]),
  ...inFile("src/app/(apply)/actions.ts", [
    ["send a browser wherever the form says", "isStep(to) ? `/apply/${to}`", "to ? `/apply/${to}`"],
    ["hold someone on a part they want to leave", "  if (leaving) return go(leaving);\n  return saved.ok", "  return saved.ok"],
    ["hold someone back for half a job", "    if (leaving) return go(leaving);\n    if (!added.ok)", "    if (!added.ok)"],
    ["show an old answer after the back button", "  revalidatePath(\"/(apply)\", \"layout\");\n", ""],
  ]),
  ...inFile("src/app/(apply)/apply/sent/[id]/copy/route.ts", [["leave the form out of the copy", "[signed.document, ", "["]]),
  ...inFile("src/app/(apply)/layout.tsx", [
    ["show the application while accounts are closed", "{accountsOpen() ? ", "{accountsOpen() || true ? "],
  ]),
  ...inFile("db/migrations/005_application.sql", [
    ["change an application after it was signed", "before update or delete on signed_application for each row", "before update or delete on signed_application for each row when (false)"],
  ]),
  ...inFile("src/server/accounts.ts", [
    ["take a Social Security number as somebody's name", "if (hasSsn(name))", `if (${NEVER})`],
    ["let someone guess one password forever", "account > LIMITS.triesPerAccount || ", ""],
    ["let one address try every account", " || address > LIMITS.triesPerAddress", ""],
    ["let slow guessing go on for good", "wrong > LIMITS.wrongInARow ? LOCKED : ", ""],
    ["allow thirty guesses", "triesPerAccount: 10,", "triesPerAccount: 30,"],
    ["let refused tries lock an account for good", "(where mine and not refused)::int as wrong", "(where mine)::int as wrong"],
    ["count tries only after they were made", "over(now.account, now.address, now.wrong)", "over(before.account + 1, before.address + 1, before.wrong + 1)"],
    ["write down every try of a flood", "  if (already) return { tried: \"\", stop: already };\n", ""],
    ["write down every request of a flood", "  if (already !== \"send\") return already;\n", ""],
    ["fill someone's inbox", ": person > LIMITS.mailPerPerson", ": false"],
    ["tell someone that an inbox has had enough", "? \"enough\"", "? BUSY"],
    ["let one address ask for emails all day", "address > LIMITS.mailPerAddress", "false"],
    ["count all kinds of email together", "where what = $3 and at", "where what in ('sign_up_asked', 'link_asked', 'reset_asked') and $3::text <> '' and at"],
    ["send more than the email service allows", ": LIMITS.mailADay)", ": Infinity)"],
    ["let sign-ups use up everyone's emails", "LIMITS.signUpMailADay :", "LIMITS.mailADay :"],
    ["keep the email count after a new password", "email_mark = $1 and id > last and at", "email_mark = $1 and at"],
    ["count emails without counting them", 'await writeEvent(db, what, { mark: what === "mail_sent" ? emailMark(secret, email.to) : null })', "null"],
    ["count an email that never went out", '    await writeEvent(db, "refused", { about: line });\n', ""],
    [
      "let many at the same moment pass the day's limit",
      '  const line = await writeEvent(db, what, { mark: what === "mail_sent" ? emailMark(secret, email.to) : null });\n  try {\n    await send(email);',
      '  await send(email);\n  const line = await writeEvent(db, what, { mark: what === "mail_sent" ? emailMark(secret, email.to) : null });\n  try {',
    ],
    ["lose the reason why a link did not go out", '.catch((error) => console.error("An email was not sent.", error))', ".catch(() => {})"],
    ["take a leaked password", "(await Promise.race([isPasswordCompromised(password), late]))", "false"],
    ["wait forever for the list of leaked passwords", "Promise.race([isPasswordCompromised(password), late])", "Promise.race([isPasswordCompromised(password)])"],
    ["take any password when leaks cannot be looked up", "return \"We check new passwords against known leaks, and that check is not answering. Try again in a few minutes.\";", "return null;"],
    ["count one emoji as two characters", "[...password].length < RULES.passwordMin", "password.length < RULES.passwordMin"],
    ["let a stranger's sign-up stand in the owner's way", "  await db.query(\"delete from credentialing.account where email = $1 and not email_confirmed\", [body.email]);\n", ""],
    ["replace an account that is confirmed", "where email = $1 and not email_confirmed", "where email = $1"],
    ["make the answer to a sign-up wait for the account", "desk.later(startAccount(desk, { name, email, password: input.password }))", "await startAccount(desk, { name, email, password: input.password })"],
    ["make the answer to a sign-in wait for the link", "desk.later(sendNewLink(desk, email, mark, tried))", "await sendNewLink(desk, email, mark, tried)"],
    ["send a new link to someone with the wrong password", "if (entered === \"unconfirmed\") desk.later", "if (typeof entered === \"string\") desk.later"],
    ["say that an email was free", "  return WRONG;\n}\n\nasync function sendNewLink", "  return entered === \"unconfirmed\" ? NOT_YOURS : WRONG;\n}\n\nasync function sendNewLink"],
    ["let a sign-in outlive a new password", "if (changed.length === 0) return", "if (changed.length >= 0) return"],
    ["trust a link nobody signed", "await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: [\"HS256\"] })", "{ payload: JSON.parse(Buffer.from(token.split(\".\")[1], \"base64url\").toString()) }"],
    ["confirm an account without its password", "if (typeof entered !== \"object\") return NOT_YOURS;", ""],
    ["leave other links working after a new password", "  await db.query(\"delete from credentialing.one_time_code where value = $1\", [id]);\n", ""],
    ["leave a changed password out of the log", "  await writeEvent(db, \"password_changed\", { account: id, mark: emailMark(secret, email) });\n", ""],
    ["stay signed in when nobody is there", " and last_seen_at > now() - make_interval(mins => $2::int)", " and $2::int > 0"],
    ["keep every old session", "where expires_at < now() or last_seen_at < now() - make_interval(mins => $1::int)", "where $1::int < 0"],
    ["keep people who never confirmed", "where not email_confirmed and created_at", "where false and created_at"],
    ["delete an account without its password", "return { ...counted, stop: refusal(\"That is not your password.\") };", "return counted;"],
    ["guess a password at the delete button", "if (counted.stop) return counted;\n  try {\n    await desk.auth.api.verifyPassword", "try {\n    await desk.auth.api.verifyPassword"],
    ["guess a password at the link in the email", "const { tried, stop } = await countTry(desk, mark);\n  if (stop) return stop;\n  let entered", "const { tried } = await countTry(desk, mark);\n  let entered"],
    ["show wrong guesses as nothing", "(what <> 'sign_in_tried' or not exists (", "(what <> 'sign_in_tried' and not exists ("],
    ["push a sign-in off the list by guessing", "partition by what in ('sign_in_tried', 'refused', 'sign_up_asked', 'reset_asked') order", "order"],
    ["leave old sessions until the next sign-up", "    desk.later(tidy(desk.db));\n", ""],
    ["send email to an address nobody has", "  if (isTrial({ email: email.to })) return;\n", ""],
    ["know the password of a person", "(isTrial({ email }) ? createHmac", "(email ? createHmac"],
    ["keep accounts for looking around for good", "where email like '%' || $1::text and created_at < now() - make_interval(hours => $2::int)", "where $1::text = '' and $2::int = 0"],
    ["throw out someone who has only just started looking around", "hours => $2::int)\", [TRIALS, RULES.sessionHours]", "hours => $2::int)\", [TRIALS, 1]"],
    ["take people along when the ones who look around go", "where email like '%' || $1::text and created_at", "where $1::text <> '' and created_at"],
    ["let one address open accounts all day", "count(*) filter (where address_mark = $1)::int as here, count(*)", "0 * count(*) filter (where address_mark = $1)::int as here, count(*)"],
    ["let everyone open accounts without end", "count(*)::int as \"all\"", "0 as \"all\""],
    ["let a crowd look around at the same moment", "    if (await full(tx)) return false;\n", ""],
    ["use up a place for someone who did not get in", "    if (await full(tx)) return false;\n    await writeEvent(tx, \"trial_opened\", { address: addressMark });\n", "    await writeEvent(tx, \"trial_opened\", { address: addressMark });\n    if (await full(tx)) return false;\n"],
    ["confirm everyone when someone looks around", "set email_confirmed = true where email = $1", "set email_confirmed = true where $1::text <> ''"],
    ["make passwords anyone can work out", "createHmac(\"sha256\", secret).update(`Trial", "createHmac(\"sha256\", \"\").update(`Trial"],
    ["let the log hold a password", ".update(`Trial ${email}`)", ".update(`trial ${email}`)"],
    ["sign someone up with an address that gets no email", ".success && !isTrial({ email });", ".success;"],
    ["lock out a class that shares an address", "isTrial(account) ? { ...desk, addressMark: null } : desk", "desk"],
    ["let anyone guess a filled-in password forever", "countTry(isTrial(account) ? { ...desk, addressMark: null } : desk, emailMark(desk.secret, account.email))", "(isTrial(account) ? { tried: \"\", stop: null as Result | null } : countTry(desk, emailMark(desk.secret, account.email)))"],
    ["show what an earlier account did", "and id > (select coalesce(max(id), 0) from credentialing.account_event where email_mark = $1 and what = 'deleted')", ""],
  ]),
  ...inFile("src/server/auth.ts", [
    ["let someone in before they confirm their email", "requireEmailVerification: true", "requireEmailVerification: false"],
    ["stay signed in for a week", "expiresIn: RULES.sessionHours * 60 * 60", "expiresIn: 7 * 24 * 60 * 60"],
    ["let a link for a new password work for a month", "resetPasswordTokenExpiresIn: RULES.linkMinutes * 60", "resetPasswordTokenExpiresIn: 30 * 24 * 60 * 60"],
    ["store links that anyone with the table can use", "storeIdentifier: \"hashed\"", "storeIdentifier: \"plain\""],
    ["keep the owner in the dark when someone uses their email", "links.alreadyHere(user)", "Promise.resolve()"],
    ["keep which browser someone uses", "userAgent: null, ipAddress: null", ""],
  ]),
  ...inFile("src/server/desk.ts", [
    ["open accounts without a secret", "SECRET !== null && (Boolean", "(Boolean"],
    ["open accounts with an empty secret", "process.env.AUTH_SECRET ||", "process.env.AUTH_SECRET ??"],
    ["open accounts with no way to send email", "(Boolean(MAIL_KEY) || !HOSTED)", "true"],
    ["sign someone in without giving them a cookie", "plugins: [nextCookies()]", "plugins: []"],
    ["send links to the wrong site", "https://advantage-provider-desk.leoyrh.com", "https://example.com"],
  ]),
  ...inFile("src/server/email.ts", [
    ["put an address in the system log", "`The email service answered ${answer.status}`", "`The email service answered ${answer.status} for ${to}`"],
    ["put a working link in the host's request log", "/${page}#${", "/${page}?token=${"],
    ["send only a wall of link text", ", html: withButtons(text)", ""],
    ["let words in an email become part of the page", ".map(escaped).join", ".join"],
    ["leave a button without its link", 'href="${escaped(lines.at(-1)!)}"', 'href="#"'],
    ["send someone with a forgotten password to the wrong page", "link(\"reset\", token)", "link(\"confirm\", token)"],
  ]),
  ...inFile("src/server/workspace.ts", [
    ["make a mark of an address that anyone can work out", "process.env.AUTH_SECRET || ", ""],
  ]),
  ...inFile("src/app/(account)/layout.tsx", [
    ["show the forms while accounts are closed", "{accountsOpen() ? (", "{accountsOpen() || true ? ("],
  ]),
  ...inFile("src/app/(account)/actions.ts", [
    ["let someone look around while accounts are closed", "Promise<FormState> {\n  if (!accountsOpen()) return CLOSED;\n", "Promise<FormState> {\n"],
    ["open a second account for someone who is signed in", "  if (await currentAccount()) redirect(\"/apply\");\n", ""],
  ]),
  ...inFile("src/app/(account)/account/page.tsx", [
    ["call a wrong password a sign-in", "wrong_password: \"Someone entered a wrong password\"", "wrong_password: \"Signed in\""],
  ]),
  ...inFile("src/components/account-form.tsx", [
    ["show a password while it is typed", "(shown ? \"text\" : \"password\")", "\"text\""],
    ["lose the code from the link", "value={code ?? \"\"}", "value=\"\""],
  ]),
  ...inFile("db/migrations/004_accounts.sql", [
    ["rewrite the log of sign-ins", "before update or delete on account_event for each row", "before update or delete on account_event for each row when (false)"],
    ["empty the log of sign-ins", "before truncate on account_event for each statement", "before truncate on account_event for each statement when (false)"],
    ["refuse something without saying what", "check (what <> 'refused' or about is not null)", "check (true)"],
  ]),
  ...inFile("db/migrations/001_init.sql", [
    ["allow evidence to be edited", "raise exception '% rows cannot be changed or removed', tg_table_name using errcode = 'restrict_violation';", "return new;"],
    ["take a signature from any role", "if signer is distinct from", "if false and signer is distinct from"],
    ["take a signature from someone who worked on the file", "if exists (\n    select 1 from (", "if false and exists (\n    select 1 from ("],
    ["take a second reviewer from any role, in the database", "if new.fairness_reviewer is not null and", "if false and new.fairness_reviewer is not null and"],
    ["take a second reviewer who worked on the file, in the database", "where who in (new.decided_by, new.fairness_reviewer)", "where who in (new.decided_by)"],
    ["add evidence to a decided file", "if exists (select 1 from decision where", "if false and exists (select 1 from decision where"],
    ["accept a committee of one", "coalesce(votes_for + votes_against, 0) >= 3", "coalesce(votes_for + votes_against, 0) >= 1"],
    ["accept a vote that went the other way", "then votes_for > votes_against else votes_against > votes_for end", "then true else true end"],
    ["accept the signer as their own second reviewer", "check (fairness_reviewer is distinct from decided_by)", "check (true)"],
    ["take a check by hand without a name", "(checked_by is not null and coalesce(length(trim(reference)), 0) >= 10)", "true"],
    ["settle a name match without an identity check", "check ((outcome in ('not_the_same_person', 'same_person')) = (identity_check is not null))", "check (true)"],
    ["wave a name match through as explained", "finding_id not like '%/possible_match' or outcome", "true or outcome"],
  ]),
  ...inFile("db/migrations/003_decision_evidence.sql", [
    ["take an empty identity check", "check (identity_check is null or length(trim(identity_check)) >= 10)", "check (true)"],
    ["empty a whole table of evidence", "for each statement execute function credentialing.keep_history()", "for each statement when (false) execute function credentialing.keep_history()"],
  ]),
  ...inFile("db/migrations/002_deployment.sql", [["rewrite the deployment history", "raise exception '% rows cannot be changed or removed', tg_table_name using errcode = 'restrict_violation';", "return new;"]]),
  ...inFile("src/db/deployments.ts", [["record one deployment twice", " on conflict (id) do nothing", ""]]),
  ...inFile("src/docs/read.ts", [
    ["send a link in the docs to the wrong page", "path.posix.dirname(from)", '"."'],
    ["leave half a page out of search", "headings.map((heading, i) => {", "headings.slice(0, 1).map((heading, i) => {"],
  ]),
  ...inFile("docs/reference/commands.md", [["forget to write down a command", "### checkByHand", "### byHand"]]),
  ...inFile("docs/architecture/data-model.md", [["forget to write down a table", "| `monitoring_run` |", "| `run` |"]]),
  ...inFile("docs/architecture/overview.md", [["link to a page that is not there", "(security.md#where-each-rule-is-enforced)", "(security.md#where-each-rule-lives)"]]),
  ...inFile("docs/changelog.md", [["release a version the changelog does not have", "page has the time of each release.", "page has the time of each release.\n\n## 0.2.9"]]),
  ...inFile("docs/setup.md", [["forget to write down a setting", "| `DATABASE_URL` | Only when hosted | Where Postgres is. `POSTGRES_URL` works too |", ""]]),
  ...inFile("docs/architecture/reading.md", [["draw a diagram without saying what it shows", "%% The model gets one document", "%% A\nflowchart TD\n%% The model gets one document"]]),
  ...inFile("src/docs/rank.ts", [["find sections that have only one of the words", "scores.includes(0) ? 0 : ", ""]]),
  ...inFile("src/db/load.ts", [["drop the copyright line from a file", "All rights reserved.", ""]]),
  ...inFile("LICENSE", [["publish without a license", "All rights reserved.", "MIT."]]),

  ...inFile("src/domain/invitation.ts", [
    ["say which question someone stopped at", `? open : "questions";`, "? open : (open as Part);"],
    ["say nothing when somebody has decided", `i.decided ? "Decided. Credentialing gives them the answer" : `, ""],
    ["never say who to call", ">= QUIET_DAYS", "> 100_000"],
    ["ask what somebody answered", " Do not ask what they answered.", ""],
  ]),
  ...inFile("src/server/invitations.ts", [
    ["let a coordinator invite", `["recruiter", "compliance"]`, `["recruiter", "compliance", "coordinator"]`],
    ["show the invitations to every role", "if (!mayInvite(person.role)) return [];", ""],
    ["search the registry as often as anyone likes", "if (!(await mayAskRegistry(ctx.db, ctx.workspaceId))) return ASKED_ENOUGH;\n  const reply = await searchRegistry(typed);", "const reply = await searchRegistry(typed);"],
    ["fill the log with new links", "if (!(await mayChange(tx, ctx.workspaceId))) return CHANGED_ENOUGH;", ""],
    ["fill a desk with invitations", "if (sent >= MOST_INVITATIONS)", "if (sent < 0)"],
    ["invite someone whose number is closed", `reply.answer.status !== "Active"`, "false"],
    ["invite someone the form is not for", "if (!reply.fits)", "if (false)"],
    ["invite someone who has a file here", "if (file) return", "if (false) return"],
    ["write the link in the log", "NPI ${number}, to apply.`", "NPI ${number}, to apply with ${code}.`"],
    ["leave the old link working", "set code_hash = $3 where", "set code_hash = coalesce(code_hash, $3) where"],
    ["renew the link of someone who is done", "and p.invitation_id = i.id and p.sent_on is not null)", "and p.invitation_id = i.id and p.sent_on < '2000-01-01')"],
    ["let two people use one invitation", "if (other) return false;", ""],
    ["leave the invitation with whoever had the first link", "and invitation_id = $2 and code_hash = $3 and account_id is distinct", "and invitation_id = $2 and $3::text is not null and account_id is distinct"],
    ["start with a link that was replaced a moment ago", "if (!i) return false;", "if (!i) return true;"],
    ["follow one application from two desks", "await tx.query(\"delete from credentialing.invitation_progress where account_id = $1 and npi = $2 and invitation_id <> $3 and sent_on is null\", [accountId, i.npi, i.id]);", ""],
    ["send someone with a new link back to the start", "case when p.account_id = $3 then p.part else 'npi' end", "'npi'"],
    ["step back on the list after a yes", "case when array_position($5::text[], $3) > array_position($5::text[], part) then $3 else part end", "case when $5::text[] is null then part else $3 end"],
    ["move somebody else's invitation", "     where account_id = $1 and npi = $2 and sent_on is null`,\n    [accountId, answers.npi", "     where $1::text is not null and npi = $2 and sent_on is null`,\n    [accountId, answers.npi"],
    ["take a decision from any desk", " and (workspace_id = $1 or account_id = (select account_id from credentialing.workspace where id = $1))", " and $1::uuid is not null"],
  ]),
  ...inFile("db/migrations/006_invitation.sql", [
    ["make room for the name of a question", "'questions', 'sign')", "'questions', 'sign', 'felony')"],
    ["keep the time of each answer", "moved_on      date", "moved_on      timestamptz"],
    ["keep what someone did with an invitation after they are gone", "account_id    text references account on delete cascade", "account_id    text references account on delete set null"],
  ]),
  ...inFile("src/server/workspace.ts", [["hand out new questions to the registry for starting over", "createWorkspace(db, openedFrom, old.lookups) : null", "createWorkspace(db, openedFrom) : null"]]),
  ...inFile("src/app/actions.ts", [["put the code of an invitation in the request log", "/invite#${made.code}", "/invite?code=${made.code}"]]),
  ...inFile("src/server/applications.ts", [
    ["replace what someone typed with the invitation", `if (next[field] === "") next[field] = letter[field];`, "next[field] = letter[field];"],
    ["let the registry replace what someone typed", `const another = draft.answers.npi !== "" && next.npi`, "const another = next.npi"],
    ["mix an invitation into another application", `if (npi !== "" && npi !== letter.npi)`, "if (false)"],
    ["leave the list standing still", "    await noteProgress(tx, accountId, after.answers, today);\n", ""],
    ["forget to say that an application was sent", "    await noteSent(tx, account.id, draft.answers.npi, today);\n", ""],
  ]),
  ...inFile("src/server/commands.ts", [["tell whoever recruited them about a decline", "    await noteDecision(tx, ws, subject.npi);", "    if (approved) await noteDecision(tx, ws, subject.npi);"]]),
  ...inFile("src/server/session.ts", [
    ["show the desk to whoever recruits", '=> role !== "recruiter" && role !== "applicant";', '=> role !== "applicant";'],
    ["show the invitations page to every role", "if (mayInvite(role)) return session;", "return session;"],
  ]),
  ...inFile("src/app/(apply)/actions.ts", [["show a stranger who was invited", `if (letter.used) return { state: "used", from };`, ""]]),
  ...inFile("src/sources/registry.ts", [
    ["show text from the registry as it came", `oneLine(value ?? "").slice(0, 200)`, `value?.trim() ?? ""`],
    ["let a star through to the registry", ".replace(/[^\\p{L}\\p{N}' -]/gu, \" \")", ""],
    ["list former names as if they were current", "alsoKnownAs: former ? cased(former.last_name) : null", "alsoKnownAs: null"],
    ["take a nurse anesthetist for a nurse practitioner", "(C?NP|FNP|FNPC|AGNP)", "(C?NP|APRN|FNP|FNPC|AGNP)"],
    ["turn away a doctor who left the letters out", ` || (mainOf(entry)?.code.startsWith("20") ?? false)`, ""],
    ["find people whose practice is in another state", ` address_purpose: "PRIMARY",`, ""],
  ]),
  ...inFile("src/domain/notices.ts", [
    ["tell the applicant how it was decided before the plan does", '"There is a decision on your application."', "`Your application was ${decision.outcome}.`"],
    ["remind someone of what they already sent", "openRequest(file, r.requirementId, r.target)?.id === r.id && ", ""],
    ["remind people of a file that is decided", "  if (file.decision) return [];\n", ""],
    ["ask someone to decide a file they worked on", " && cannotDecide(state, p, peopleWhoWorkedOn(file)) === null", ""],
    ["remind of one file when two have the same deadline", "about: `${caseId} ${what}`", "about: what"],
    ["send a file for the committee to the medical directors", 'p.role === (state.route === "committee" ? "committee_chair" : "medical_director") && cannotDecide(state, p, peopleWhoWorkedOn(file)) === null', 'p.role === "medical_director"'],
    ["tell nobody when a file is finished for the second time", 'before?.state.stage !== "ready"', "!before"],
    ["leave an answer from the applicant unnoticed", 'tell([assignedTo], "answered"', 'tell([], "answered"'],
  ]),
  ...inFile("src/server/notices.ts", [
    ["open somebody else's notice", "where workspace_id = $1 and person_id = $2 and id::text = any($3::text[]) limit 1", "where workspace_id = $1 and $2::text is not null and id::text = any($3::text[]) limit 1"],
    ["mark notices as read that were not on the page", "and id::text = any($3::text[]) and read_at is null", "and $3::text[] is not null and read_at is null"],
    ["ask for a call about one file when the email was about two", "about: `${caseId} ${id}`", "about: id"],
    ["let news use up the emails for a lost password", 'mail.says === "password" ? "mail_sent" : "notice_sent"', '"mail_sent"'],
    ["give up on an email without a line in the system log", "      console.error(`Gave up on an email (${mail.says}, ${mail.id}).`);\n", ""],
    ["leave no trace of an email that did not go out", '      console.error("An email in the outbox did not go out.", error);\n', ""],
    ["tell whoever invited someone the minute", "new Date(`${dayIn(await deskClock(tx, ws))}T18:00:00Z`)", "await deskClock(tx, ws)"],
    ["hold a desk before its account when it is time to remind", "    await holdOwner(tx, ws);\n", ""],
    ["mark somebody else's notice as read", "and person_id = $2 and id::text = any($3::text[]) and read_at", "and $2::text is not null and id::text = any($3::text[]) and read_at"],
    ["show everyone the same tray", "where workspace_id = $1 and person_id = $2) n", "where workspace_id = $1 and $2::text is not null) n"],
    ["count notices as new that are on no page", " or ($3::int is null and n.read_at is null)", ""],
    ["take an email before the file it is about", " for no key update", ""],
    ["take an email before the desk it is about", "    for (const { ws } of desks) await holdOwner(tx, ws);\n", ""],
    ["show one account what is new for another", "where s.account_id = $1 and n.read_at is null", "where $1::text is not null and n.read_at is null"],
    ["send a second copy once the email service forgot the first", "if (mail.tooLate) {", "if (false) {"],
    ["give up on an email without telling anyone", "if (await handOver(db, mail.id)) count.failed", "if (await giveUpOn(db, mail.id, false)) count.failed"],
    ["take a failed email for one that was sent", 'await noteMailFailed(db, mail.id, error instanceof Error ? error.message : "No reason given");', "await noteMailSent(db, mail.id);"],
    ["use a new key for every try", "key: mail.id", "key: randomUUID()"],
    ["let one broken desk keep the others from their reminders", '.catch((error) => console.error("Could not look over a desk for deadlines.", error))', ""],
    ["look for deadlines for people who only look around", "a.email not like '%' || $2::text and ", "$2::text is not null and "],
  ]),
  ...inFile("src/server/outbox.ts", [
    ["write to someone who only looks around", "if (!account || isTrial(account)) return null;", "if (!account) return null;"],
    ["add to an email that may be out already", "and tries = 0 and gave_up_at is null limit 1) and tries = 0 and gave_up_at is null returning id", "and sent_at is null and gave_up_at is null limit 1) and gave_up_at is null returning id"],
    ["add to an email that was given up", "and tries = 0 and gave_up_at is null limit 1) and tries = 0 and gave_up_at is null returning id", "and tries = 0 limit 1) and tries = 0 returning id"],
    ["hold a file before its desk", '  await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ws]);\n', ""],
    ["send an email and ask for a call about it as well", "and (tries = 0 or not $2::boolean)", "and (tries >= 0 or not $2::boolean)"],
    ["take an email that someone else is sending", "try_after = now() + least(", "try_after = now() + 0 * least("],
    ["send more news in a day than its share", "else today.notices < $5::int and", "else $5::int > 0 and"],
    ["give up on the email about a new password after one try", "passwordTries: 45", "passwordTries: 1"],
    ["leave an email that the limits hold back to itself", "heldDays: 2,", "heldDays: 2000,"],
    ["let one person use up the day's news", "< $6::int end", "< $6::int * 100 end"],
    ["say that there is news when something is needed", "case when $2 = 'asks' then 'asks' else says end", "case when $2 = 'asks' then says else says end"],
  ]),
  ...inFile("src/server/email.ts", [
    ["send other words under a key that was used", "`${key}-${fingerprintOf(email)}`", "key"],
    ["send an email without the key that stops a copy", ', ...(once && { "idempotency-key": once })', ""],
    ["say in an email what it is about", '"There is something new on your application."', '"There is a decision on your application."'],
  ]),
  ...inFile("src/server/commands.ts", [
    ["lose a notice and carry on", "await tellNews(tx, ws, caseId, { file, state }, ctx.now);", "await tellNews(tx, ws, caseId, { file, state }, ctx.now).catch(() => {});"],
    ["say nothing to a place when someone who works there is confirmed as excluded", "if (input.outcome === \"same_person\" && them) await screenWhereTheyWork(tx, ctx, them);", ""],
    ["say nothing to the other places when one of them confirmed it", "line.requirement.per === \"staff\" && line.target;", "false;"],
    ["say nothing to a place when someone who works there loses their place in the network", 'if (!approved && subject.kind === "practitioner") await screenWhereTheyWork(tx, ctx, subject.npi);', ""],
  ]),
  ...inFile("src/server/commands.ts", [["hold a file before its account", '      await holdOwner(tx, ws);\n      if (hold === "all")', '      if (hold === "all")']]),
  ...inFile("src/server/invitations.ts", [
    ["leave whoever invited someone in the dark", 'for (const invitation of sent) await tellInviter(tx, invitation, "sent");', ""],
    ["bring up an old decision as news", "and not decided and (workspace_id = $1", "and (workspace_id = $1"],
    ["hold an invitation before its desk when it gets a new link", '    await tx.query("select 1 from credentialing.workspace where id = $1 for key share", [ctx.workspaceId]); // before what is on it\n', ""],
    ["hold an invitation before the desk it is on", "  await holdDesks(tx, theirs, [ws, npi]);\n", ""],
  ]),
  ...inFile("src/server/session.ts", [
    ["show no page when the reminders fail", '.catch((error) => console.error("Could not look over a desk for deadlines.", error))', ""],
    ["forget the reminders", "await remind(db, workspace.id, workspace.now)", "await Promise.resolve()"],
  ]),
  ...inFile("src/app/api/sweep/route.ts", [
    ["run the hourly job for anyone while it has no secret", "if (!secret || !same(", "if (secret && !same("],
    ["run the hourly job for anyone who sends something", "!same(request.headers.get(\"authorization\") ?? \"\", `Bearer ${secret}`)", 'request.headers.get("authorization") === null'],
    ["stop the hourly job at the first step that fails", "      failed.push(name);", "      throw error;"],
    ["say that the hourly job went well when it did not", "{ status: failed.length > 0 ? 500 : 200 }", "{ status: 200 }"],
  ]),
  ...inFile("src/app/(apply)/actions.ts", [["leave the email about a signature lying around", "  deliverSoon();\n  return go(", "  return go("]]),
  ...inFile("src/app/actions.ts", [
    ["leave the email about a change lying around", "    deliverSoon();\n", ""],
    ["send the values on a page to someone who cannot open it", "  if (!result.ok && !opensFiles(session.person.role)) return result;\n", ""],
    ["go on counting a notice that was opened", '  revalidatePath("/(desk)", "layout");\n', ""],
  ]),
  ...inFile("db/migrations/008_notice.sql", [
    ["change what someone was told", "to_jsonb(new) - array['read_at', 'outbox_id'] = to_jsonb(old) - array['read_at', 'outbox_id']", "true"],
    ["change when someone opened it", "(old.read_at is null or new.read_at = old.read_at)", "true"],
    ["take back what someone was told", "if not exists (select 1 from workspace where id = old.workspace_id)\n       or (", "if true\n       or ("],
    ["empty the list of what everyone was told", "create trigger keep_all before truncate on notice for each statement execute function keep_history();\n", ""],
    ["keep telling whoever invited someone about an account that is gone", "create trigger forget_invited after delete on invitation_progress for each row execute function forget_invited();\n", ""],
    ["change a password without telling the owner", "create trigger tell_owner after update of password_hash on credential for each row when (old.password_hash is distinct from new.password_hash) execute function tell_owner();\n", ""],
    ["keep the emails of someone who is gone", "references account on delete cascade,\n  says", "references account,\n  says"],
  ]),
  ...inFile("src/server/access.ts", [
    ["show everyone who looked at what", '=> role === "compliance"', '=> role !== "applicant"'],
    ["take two different looks for the same one", " and what = $5 and summary = $7", " and what = $5"],
    ["leave out someone who goes back and forth", " and what in ('opened', 'refused')", ""],
    ["write down another time than the desk's", "now.toISOString()", 'new Date(0).toISOString()'],
    ["show the oldest lines of the log first", "order by at desc, recorded_at desc, seq desc", "order by at, recorded_at, seq"],
    ["pass a full log off as complete", ".length > 0;\n\nexport const LOOKS_FULL", ".length > 1;\n\nexport const LOOKS_FULL"],
    ["say what someone is now for what they were when they looked", "line.role ?? person?.role", "person?.role"],
    ["let an applicant pass for a colleague in the spreadsheet", 'role ? ROLE_NAMES[role] : ""', '""'],
    ["write down only the first look ever", "\n         and recorded_at > now() - interval '10 minutes'", ""],
    ["let one desk write lines forever", ") and not exists (select from credentialing.access_event where workspace_id = $1 offset $8)", ") and $8::int is not null"],
    ["run what someone typed when the log is opened as a spreadsheet", "/^[=+\\-@\\t\\r\\n\\uFF1D\\uFF0B\\uFF0D\\uFF20]/.test(text)", "false"],
    ["run what someone typed on an Asian keyboard", "\\n\\uFF1D\\uFF0B\\uFF0D\\uFF20]/", "]/"],
    ["show one desk who looked on another", "from credentialing.access_event where workspace_id = $1 and $3::boolean", "from credentialing.access_event where $3::boolean"],
  ]),
  ...inFile("src/server/commands.ts", [
    ["turn someone away without a line in the log", "if (error instanceof NotTheirs)", "if (false)"],
    ["say that someone was refused and not what", "`Tried to ${tried} and was told:", "`Tried to do something here and was told:"],
    ["log only some of the decisions that are not theirs", "(Object.values(NOT_THEIRS) as string[]).includes(refusal)", "refusal === NOT_THEIRS.decline"],
    ["take a decision that is not theirs for one that is badly filled in", "    if (refusal && (Object.values(NOT_THEIRS) as string[]).includes(refusal)) throw new NotTheirs(refusal);\n", ""],
    ["log a form that was filled in wrong as a refusal", "if (error instanceof NotTheirs)", "if (error instanceof Refused)"],
  ]),
  ...inFile("src/server/invitations.ts", [["turn someone away from the invitations without a line", '  await noteLook(ctx, "refused", null, `Tried to ${tried}. Their role cannot.`);\n', ""],
    ["turn someone away who invites, without a line", "npi: string | null): Promise<Invited> {\n  if (!mayInvite(ctx.person.role)) return notYours(ctx, \"invite a provider\");", "npi: string | null): Promise<Invited> {\n  if (!mayInvite(ctx.person.role)) return NOT_YOURS;"],
    ["turn someone away who makes a new link, without a line", "id: string): Promise<Invited> {\n  if (!mayInvite(ctx.person.role)) return notYours(ctx, \"make a new link for a provider\");", "id: string): Promise<Invited> {\n  if (!mayInvite(ctx.person.role)) return NOT_YOURS;"],
  ]),
  ...inFile("src/app/(desk)/cases/[id]/page.tsx", [
    ["show the files to whoever recruits", 'person.role === "recruiter" || (person.role === "applicant" && person.caseId !== id)', 'person.role === "applicant" && person.caseId !== id'],
    ["show a file without writing down who saw it", '  await noteLook(session, "opened", id, "Opened the file.");\n', ""],
    ["show a file when it cannot be written down", '"Opened the file.");', '"Opened the file.").catch(() => {});'],
    ["forget who tried to open somebody else's file", '    await noteLook(session, "refused", id, "Tried to open a file that is not theirs.");\n', ""],
  ]),
  ...inFile("src/app/(desk)/network/[id]/page.tsx", [
    ["show a profile without writing down who saw it", '  await noteLook(session, "opened", files.at(-1)?.record.id ?? null, `Opened the profile of ${subject.name}, NPI ${subject.npi}.`);\n', ""],
    ["show a profile when it cannot be written down", "NPI ${subject.npi}.`);", "NPI ${subject.npi}.`).catch(() => {});"],
    ["forget which profile someone tried to open", "`open the profile of ${subject.name}, NPI ${subject.npi}`", '"open a profile"'],
    ["forget which file a profile belongs to", "files.at(-1)?.record.id ?? null", "null"],
  ]),
  ...inFile("src/server/session.ts", [
    ["send someone away from a page without a line", "if (tried) await noteLook(", "if (false) await noteLook("],
    ["act as someone else without a line in the log", "if (session) await noteSwitch(session, id);", ""],
    ["act as someone else when it cannot be written down", "if (session) await noteSwitch(session, id);", "if (session) await noteSwitch(session, id).catch(() => {});"],
    ["send someone away from the invitations without a line", '  await noteLook(session, "refused", null, "Tried to open the invitations. Their role cannot.");\n', ""],
    ["log a switch on the desk that somebody leaves", "if (before?.workspaceId === id)", "if (before)"],
    ["act as the plan on an applicant's own desk without a line", "  if (before?.workspaceId === id) await noteSwitch(before, person);\n", ""],
    ["log someone who stays who they are", "person && person.id !== session.person.id", "person"],
  ]),
  ...inFile("src/app/actions.ts", [["say that the recruiter was somebody else first", "await rememberWorkspace(samples, recruits ? RECRUITER : undefined);\n  } else if (recruits)", "await rememberWorkspace(samples);\n  }\n  if (recruits)"]]),
  ...inFile("src/domain/describe.ts", [["let an applicant pass for a colleague", 'role === "applicant" ? `${name}, applicant` : name', "name || role"]]),
  ...inFile("src/app/(desk)/log/page.tsx", [["say nothing when the log is full", "all && (await looksAreFull(session)) && (", "false && ("]]),
  ...inFile("src/app/(desk)/log/download/route.ts", [
    ["give a copy of the log to anyone", "if (!session || !mayReadLooks(session.person.role))", "if (!session)"],
    ["take a copy of the log without a line in it", '  await noteLook(session, "downloaded", wanted.file, narrowed ? "Downloaded part of the log." : "Downloaded the log.");\n', ""],
    ["give a copy of the log when it cannot be written down", ': "Downloaded the log.");', ': "Downloaded the log.").catch(() => {});'],
    ["pass a part of the log off as all of it", "some((value) => value !== null)", "some(() => false)"],
    ["forget which file the copy was about", '"downloaded", wanted.file,', '"downloaded", null,'],
    ["pass the copy of a full log off as complete", "if (await looksAreFull(session)) lines.unshift(", "if (false) lines.unshift("],
    ["cut the copy of the log short", "LIMITS.changes + LIMITS.looks", "300"],
    ["let another site start the download", '!["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))', "false"],
    ["write a line about a copy that nobody got", "new Response(null, { status: 405", "new Response(null, { status: 200"],
    ["spoil every accent in Excel", "`\\uFEFF${asCsv", "`${asCsv"],
  ]),
  ...inFile("src/app/(desk)/alerts/page.tsx", [
    ["pass the mock-up of the alerts off as real", "<strong>This page is a mock-up.</strong>", ""],
    ["leave out that nothing is watching", "Every alert on it is made up, and nothing is watching yet. What you write here is not saved.", ""],
  ]),
  ...inFile("src/components/alerts.tsx", [["show one made-up alert without its mark", '    <p className="mb-1 w-fit bg-marker px-1.5 text-sm">Made up</p>\n', ""]]),
  ...inFile("db/migrations/009_access.sql", [
    ["change who looked", "create trigger add_only before update or delete on access_event for each row execute function add_only();\n", ""],
    ["empty the list of who looked", "create trigger keep_all before truncate on access_event for each statement execute function keep_history();\n", ""],
  ]),
];

const ROOT = path.resolve(import.meta.dirname, "..");
const HOME = path.join(ROOT, ".break");
const only = new RegExp(process.argv[2] ?? "", "i");
/** "2/16" is the second of sixteen shares, so that sixteen machines can do it at the same time. */
const [share, shares] = (process.argv[3] ?? "1/1").split("/").map(Number);
const chosen = BREAKS.filter((b) => only.test(`${b.file} ${b.what}`)).filter((_, i) => i % shares === share - 1);

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
// All of them, whichever were asked for. A list that no longer fits the code has to come to light at once.
const lost = BREAKS.filter(({ file, find }) => read(path.join(ROOT, file)).split(find).length !== 2);
if (lost.length > 0) {
  console.error(`The code moved on. Each of these has to match exactly one place:\n${lost.map((b) => `  ${b.what}: "${b.find}" in ${b.file}`).join("\n")}`);
  process.exit(1);
}
if (chosen.length === 0) throw new Error("There is nothing to break.");

/** The project as it is now, without anything git ignores. Packages are found one folder up. */
function copyProject(to: string) {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean);
  for (const file of files.filter((f) => existsSync(path.join(ROOT, f)))) cpSync(path.join(ROOT, file), path.join(to, file));
}

interface Report {
  numTotalTests: number;
  testResults: { assertionResults: { status: string; title: string }[] }[];
}

const FEED = ["feed", "claims"];
const HISTORIES = ["histories"];
const ROSTERS = ["roster", "rosters"];
const RULES = ["application", "typed", "cost", "evaluate", "answers", "extraction", "invitation"];
const REMEDY = ["remedy", "problem-pages"];
const DATABASE = ["actions", "commands", "monthly"];
const ACCOUNTS = ["accounts", "account-limits", "account-actions", "account-pages", "trial"];
const APPLYING = ["applications", "signing", "apply", "form-checks"];
const INVITING = ["invitations", "invite"];
const NOTICES = ["notices", "outbox", "tray"];
const LOG = ["access", "log-pages"];
const DOCS = ["docs"];
const SCANS = ["page", "scans", "lessons"];
const PARTS = [SCANS, REMEDY, ROSTERS, FEED, HISTORIES, RULES, DATABASE, INVITING, APPLYING, ACCOUNTS, NOTICES, LOG, DOCS];
const first = (file: string) => (/roster|colleagues/.test(file) ? ROSTERS : /feed|claims|directory|taxonomy|stops/.test(file) ? FEED : /scan|readers|domain\/page|lesson|recall/.test(file) ? SCANS : /remedy|escalation|components\/evidence|problems/.test(file) ? REMEDY : /access|\/log\/|alerts/.test(file) ? LOG : /notice|tell|outbox|sweep/.test(file) ? NOTICES : file.startsWith("src/domain") && !file.includes("dates") ? RULES : /docs|deployment|LICENSE/.test(file) ? DOCS : /invit/.test(file) ? INVITING : /appl|registry|session|dates|use-checked|components\/answers/.test(file) ? APPLYING : /account|auth|desk|email/.test(file) ? ACCOUNTS : DATABASE);
const covered = readdirSync(path.join(ROOT, "tests")).filter((file) => file.endsWith(".test.ts")).map((file) => file.replace(".test.ts", ""));
if (covered.sort().join() !== PARTS.flat().sort().join()) throw new Error("Every file in tests has to be in one of the PARTS.");

/** One red test is enough, so a run stops there. */
async function runTests(cwd: string, only: string[]) {
  const report = path.join(cwd, ".vitest/json/output.json");
  rmSync(report, { force: true }); // an old report must never stand in for a run that crashed
  await new Promise((done, fail) => {
    const run = spawn(process.execPath, [path.join(ROOT, "node_modules/vitest/vitest.mjs"), "run", ...only.map((name) => `tests/${name}.test.ts`), "--reporter=json", "--maxWorkers=2", "--bail=1"], { cwd, stdio: "ignore" });
    run.on("exit", done).on("error", fail);
  });
  const { numTotalTests, testResults } = JSON.parse(readFileSync(report, "utf8")) as Report;
  return { total: numTotalTests, failed: testResults.flatMap((file) => file.assertionResults.filter((t) => t.status === "failed").map((t) => t.title)) };
}

async function main() {
  rmSync(HOME, { recursive: true, force: true });
  const lanes = Array.from({ length: Math.min(chosen.length, Math.max(1, Math.floor(availableParallelism() / 3))) }, (_, i) => path.join(HOME, String(i)));
  const clean = path.join(HOME, "clean");
  [clean, ...lanes].forEach(copyProject);

  // The tests have to pass before anything is broken on purpose. Each group of them is tried on a clean copy, once,
  // before the first result that rests on it.
  const whole = new Map<string[], Promise<number>>();
  let last: Promise<unknown> = Promise.resolve();
  const passing = (part: string[]): Promise<number> => {
    const known = whole.get(part);
    if (known) return known;
    const now = last.then(async () => {
      const { total, failed } = await runTests(clean, part);
      if (total === 0 || failed.length > 0) throw new Error(`The tests have to pass before anything is broken on purpose. Failing: ${failed.join(" / ") || part.join(", ")}`);
      console.log(`${total} tests pass with everything in place: ${part.join(", ")}`);
      return total;
    });
    whole.set(part, now);
    last = now;
    return now;
  };

  const queue = [...chosen];
  const unnoticed: string[] = [];
  await Promise.all(
    lanes.map(async (lane) => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { what, file, find, put } = next;
        const target = path.join(lane, file);
        const original = read(target);
        writeFileSync(target, original.replace(find, () => put));
        let failed: string[] = [];
        for (const part of new Set([first(file), ...PARTS])) {
          if (failed.length > 0) break;
          const total = await passing(part);
          const result = await runTests(lane, part);
          failed = result.failed;
          // A file that no longer loads would also go red, and that would prove nothing. It has no failing test of its own.
          if (failed.length === 0 && result.total !== total) throw new Error(`"${what}" stopped the tests from loading.`);
        }
        writeFileSync(target, original);
        if (failed.length === 0) unnoticed.push(`${what} (${file})`);
        console.log(failed.length === 0 ? `MISSED  ${what}` : `caught  ${what}\n        by: ${failed[0]}`);
      }
    }),
  );

  console.log(`\n${chosen.length - unnoticed.length} of ${chosen.length} caught.`);
  if (unnoticed.length > 0) {
    console.log(`Nobody noticed:\n${unnoticed.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
