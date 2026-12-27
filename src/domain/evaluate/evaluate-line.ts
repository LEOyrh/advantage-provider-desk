// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addDays, isDate, longDate } from "../dates";
import { usable } from "../fields";
import { fingerprintOf } from "../hash";
import { LETTER_FOR_LICENSE, REQUIREMENTS, SETTLED_BY, isFor, type Requirement } from "../policy";
import type { ApplicantRequest, CaseFile, FindingKind, Location, Resolution, SourceCheck } from "../types";
import { checkAnswer } from "./check-answer";
import { checkDocument, checkReadings, mayUseLetter } from "./check-document";
import { RAN_OUT, everHeard, isWrong, itCounts, namesIn, repeatOf, rulesOut, saidBeforeThat, standing, wrongFrom } from "./checks";
import {
  confirmedBefore, confirmedHere, hasLeft, isNewAfter, namedAtWork, staffOf, stillRuledOut, subjectOf, whichFile,
} from "./confirmed";
import { shown, stored, type Add } from "./finding-text";
import { last } from "./last";
import type { Finding, Line, LineState } from "./line";
import { documentsFor, latestReadings } from "./readings";
import { onlyTheirs, openRequest, wasAskedFor } from "./requests";
import { everyOwner, formsOn, onForm, ownersOf } from "./signed-form";

/** Which lines a file has, and what is true about each of them. */

interface Target {
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  location: Location | null;
  /** They do not work there any more. */
  gone?: boolean;
  needed?: boolean;
}

/** Which requirements apply, once for the subject or once for each location, owner or person on the roster. */
export function targetsFor(file: CaseFile, today: string): Target[] {
  const { subject, reason } = file.record;
  // Only a clear "no" on the form takes a requirement away. An answer nobody could read does not.
  const saysNo = (field: string) => onForm(file, field).some((r) => r.value.toLowerCase() === "no");
  const doesWithout = ({ id }: Requirement) => (id === "board_certification" ? saysNo("board_certified") : ["dea", "state_drug_registration"].includes(id) && saysNo("prescribes_controlled"));

  const applies = (requirement: Requirement) => {
    if (!isFor(requirement, subject)) return false;
    if (requirement.only && requirement.only !== reason) return false;
    // A file about something else can still not be approved over a name that nobody has compared.
    if (reason === "monitoring") return file.checks.some((check) => check.requirementId === requirement.id) || (requirement.id === "exclusion" && namedAtWork(subjectOf(file), file).length > 0);
    // Whoever lost a registration can say that they do without it now. What the source said about it stays.
    return !doesWithout(requirement) || file.checks.some((check) => check.requirementId === requirement.id && isWrong(check));
  };
  const inScope = (requirement: Requirement, target: string) =>
    reason !== "monitoring" || file.checks.some((c) => c.requirementId === requirement.id && c.target === target);

  return REQUIREMENTS.filter(applies).flatMap((requirement): Target[] => {
    if (requirement.per === "location") {
      return subject.locations
        .filter((l) => inScope(requirement, l.id))
        .map((location) => ({ requirement, target: location.id, targetName: location.name, location }));
    }
    if (requirement.per === "owner" && subject.kind === "organization") {
      return ownersOf(file)
        .filter((o) => inScope(requirement, o.id))
        .map((owner) => ({ requirement, target: owner.id, targetName: owner.name, location: null }));
    }
    if (requirement.per === "staff" && subject.kind === "organization") {
      // What was asked stays on the file after someone has left.
      const asked = (id: string) => file.checks.some((c) => !c.copyOf && c.requirementId === requirement.id && c.target === id);
      return staffOf(file)
        .filter((s) => asked(s.id) || (reason !== "monitoring" && !s.own && s.leftOn === null))
        .map((s) => {
          const gone = hasLeft(s, today);
          return { requirement, target: s.id, targetName: gone ? `${s.name}, who left on ${longDate(s.leftOn!)}` : s.name, location: null, gone };
        });
    }
    return [{ requirement, target: null, targetName: null, location: null, needed: !doesWithout(requirement) }];
  });
}

/** The person or the place that an item is about, also when a newer form or a newer list has taken it off the file. */
export function targetNameOf(file: CaseFile, lineId: string): string | null {
  const target = lineId.slice(lineId.indexOf(":") + 1);
  return [...everyOwner(file), ...staffOf(file), ...file.record.subject.locations].find(({ id }) => id === target)?.name ?? null;
}

export function evaluateLine(file: CaseFile, { requirement, target, targetName, location, gone = false, needed = true }: Target, today: string, ageless: boolean): Line {
  const id = target ? `${requirement.id}:${target}` : requirement.id;
  const maxAgeDays = ageless ? null : requirement.maxAgeDays;
  const documents = documentsFor(file, requirement, target, location);
  const readings = documents.flatMap((doc) => latestReadings(file, doc, requirement));
  const value = (field: string) => readings.find((r) => r.field === field && usable(r))?.value ?? null;

  const byLetter = documents.at(-1)?.kind === "license_letter" && mayUseLetter(file.record.subject, LETTER_FOR_LICENSE);
  const about = file.checks.filter((c) => c.requirementId === requirement.id && c.target === target);
  const checks = about.filter((c) => !c.copyOf);
  // An earlier file ended with a no. What was wrong then is still something to weigh, and it says nothing about today.
  const earlier = about.filter((c) => c.copyOf);
  const everything = [...earlier, ...checks];
  // Without a document that says the state, whoever was asked the last time is the one to ask. A tribal clinic's doctor can
  // have a license from another state, and what one board said is not for another board to take back.
  const licenseState = value("license_state");
  const source = (licenseState === null && last(checks)?.source) || (requirement.source?.(file.record.subject, licenseState ?? location?.state ?? "OK") ?? null);
  const check = standing(checks, maxAgeDays, today);
  const repeat = check && repeatOf(check, checks, maxAgeDays, today);
  // A decided file was complete under the rules of that day.
  const inDoubt = check?.method === "by_hand" && !file.decision;
  const before = check ? saidBeforeThat(check, everything, requirement) : [];
  const confirmedOnce = confirmedBefore(file, id);
  const elsewhere = confirmedOnce?.over === null ? confirmedOnce : null;
  const who = targetName ?? file.record.subject.name;
  // Someone on a roster who was confirmed once, and for whom that is over.
  const onRoster = requirement.per === "staff" ? staffOf(file).find((s) => s.id === target) : undefined;
  const cleared = onRoster?.clearedOn ?? null;
  const isNew = (on: string) => (cleared !== null ? on > cleared : isNewAfter(confirmedOnce, on));
  const over = cleared ?? confirmedOnce?.over ?? null;
  const isOld = over !== null && check?.answer != null && !isNew(check.checkedOn) && namesIn(check.answer, who).length > 0;
  const heard = check?.answer ? everHeard(check, everything.filter((c) => (c === check && !isOld) || isNew(c.checkedOn)), requirement, who) : null;
  const atWork = requirement.id === "exclusion" ? namedAtWork(subjectOf(file), file) : [];
  for (const { what, on, place } of atWork) if (heard && !heard.names.some((one) => fingerprintOf(one.what) === fingerprintOf(what))) heard.names.push({ what, lastOn: on, place });

  const letters = file.documents.filter((doc) => doc.kind === "explanation" && doc.target === id);

  const needsDocument = needed && requirement.documents.length > 0 && file.record.reason !== "monitoring";
  const evidence = {
    documents: [...documents, ...letters].map((d) => d.id),
    readings: readings.map((r) => [r.id, r.field, r.value]),
    answer: check ? [check.outcome, check.answer] : null,
  };
  const problems: { kind: FindingKind; title: string; detail: string; storedAs: string; stored: string; about: unknown; ownId?: string }[] = [];
  const add: Add = (kind, title, detail, about = stored(detail), ownId) => problems.push({ kind, title: shown(title), detail: shown(detail), storedAs: stored(title), stored: stored(detail), about, ownId });

  if (needsDocument && documents.length === 0) {
    add("missing", `${requirement.title} is missing`, `We do not have this yet. ${requirement.asks}`);
  } else {
    if (needsDocument) checkReadings(requirement, documents, readings, add);
    if (problems.length === 0) {
      checkDocument({ file, requirement, documents, value, readings, location, today }, add);
    }
  }
  const documentIsGood = !problems.some((p) => !SETTLED_BY[p.kind]);
  // The plan pays somebody in the network while their review goes on. What a source says about them counts before their
  // papers are in, and outside of this file it always does.
  const countsAlone = file.record.reason === "recredentialing" || ageless;
  if (source && check && (documentIsGood || countsAlone)) {
    const copy = documentIsGood ? { value, documents } : { value: () => null, documents: [] };
    // Next to a letter it is fine that a license has ended, so "Inactive" from a second person does not confirm "Revoked".
    const isTakenAway = ({ answer }: SourceCheck) => answer?.status !== undefined && rulesOut(answer.status, byLetter);
    const lastSaid = byLetter ? last(everything.slice(0, everything.indexOf(check)).filter((c) => c.answer?.status && !RAN_OUT.test(c.answer.status) && (wrongFrom(c, everything, isTakenAway) !== null || itCounts(c, everything)))) : null;
    checkAnswer({ file, requirement, needed, maxAgeDays, check, before, heard, repeat, inDoubt, targetName, today, byLetter, lastSaid, ...copy }, add);
  }
  const confirmed = confirmedHere(file, id, cleared ?? "");
  if (elsewhere && check?.answer && check.checkedOn <= elsewhere.on && !confirmed) {
    add("out_of_date", `${requirement.title}: confirmed on another file`, `A match on this list was confirmed on ${longDate(elsewhere.on)} on ${whichFile(elsewhere)}. This result is from ${longDate(check.checkedOn)}. A later check with no match is needed.`);
  }

  if (isOld && !confirmed) {
    add("out_of_date", `${requirement.title}: a new check is needed`, `An earlier match on this list ended on ${longDate(over)}. This result is from ${longDate(check!.checkedOn)}, so it does not cover the time after that date. Check the list again.`);
  }

  const toFinding = ({ about, ownId, stored, ...p }: (typeof problems)[number], i: number): Finding => {
    // Two problems of the same kind on one line are settled one by one, so each has its own id.
    const nth = problems.slice(0, i).filter((other) => other.kind === p.kind).length + 1;
    const findingId = ownId ?? (nth === 1 ? `${id}/${p.kind}` : `${id}/${nth}/${p.kind}`);
    // The quote is the question with its yes or no, so it is the same whatever they report. On a form they signed since, it can be something else.
    const form = FROM_THE_FORM.includes(p.kind) ? formsOn(file).slice(1).at(-1)?.id : undefined;
    const fingerprint = fingerprintOf([evidence, p.kind, stored, ...(form ? [form] : [])]);
    const sameAs = fingerprintOf([id, p.kind, about]);
    // A name or an action is the same whatever else changes on the file, so nobody has to say twice what it was.
    const isAbout = (r: Resolution) => (r.sameAs && STAYS.includes(p.kind) ? r.sameAs === sameAs : r.findingId === findingId && r.fingerprint === fingerprint);
    // Somebody has found out since that it is them after all, or it is over and the list has the name again.
    const stillCounts = (r: Resolution) =>
      p.kind !== "possible_match" ||
      (r.outcome === "not_the_same_person" ? stillRuledOut(r.resolvedOn, cleared ? onRoster!.confirmedOn : confirmedOnce?.on) : elsewhere !== null || isNew(r.resolvedOn));
    return {
      ...p,
      id: findingId,
      lineId: id,
      settledBy: SETTLED_BY[p.kind] ?? [],
      fingerprint,
      sameAs,
      resolution: last(file.resolutions.filter((r) => isAbout(r) && stillCounts(r))),
      ...(form && { form }),
    };
  };
  const findings = problems.map(toFinding);

  const fingerprint = fingerprintOf([evidence, check?.id ?? null]);
  const review = last(file.reviews.filter((r) => r.lineId === id && r.fingerprint === fingerprint));
  const line: Line = {
    id,
    requirement,
    target,
    targetName,
    gone,
    needed,
    documents,
    byLetter,
    letters,
    readings,
    source,
    check,
    repeat,
    tries: checks,
    earlier,
    atWork,
    hidden: inDoubt && repeatOf(check, checks, maxAgeDays, check.checkedOn) === null,
    escalation: last(file.escalations.filter((e) => e.lineId === id && !e.reply)),
    findings,
    fingerprint,
    review,
    state: "done",
    goodUntil: goodUntil(requirement, check, value("attestation_date"), today),
    confirmed,
    elsewhere,
    said: check?.answer && heard ? { ...check.answer, ...(check.answer.actions && { actions: heard.actions.map((one) => one.what) }) } : null,
  };
  line.state = stateOf(line, openRequest(file, requirement.id, target));
  if (line.state !== "done") line.goodUntil = null;
  return line;
}

/** What a board says next to what the form says. These lines have no paper of their own, but they do go by the form. */
const FROM_THE_FORM: FindingKind[] = ["disclosed", "not_disclosed"];

/** What only a person can answer. It stays on the file until somebody has, whatever a later answer says or leaves out. */
const STAYS: FindingKind[] = ["possible_match", "board_action", "claims_history", "changed", "taken_back", "owner_gone"];

function stateOf(line: Line, request: ApplicantRequest | null): LineState {
  const own = stateWithoutColleague(line, request);
  // Whoever asked a colleague wants to hear the answer before signing. Work that is still missing can go on.
  return line.escalation && ["settle", "review", "done"].includes(own) ? "with_colleague" : own;
}

function stateWithoutColleague(line: Line, request: ApplicantRequest | null): LineState {
  const open = line.findings.filter((f) => !f.resolution);
  // An excluded person rules out the place they work at for as long as they work there.
  if (!line.gone && line.confirmed) return "barred";
  // A license that is not in effect rules out approval once a person has looked at it, whoever is deciding. If the
  // record may belong to someone else, that has to be answered first.
  if (line.findings.some((f) => f.kind === "not_in_effect" && f.resolution) && !open.some((f) => f.kind === "mismatch")) return "barred";
  // Something a source says about somebody in the network does not wait for their papers.
  if (line.check && open.some((f) => f.kind === "unreadable" || f.kind === "missing") && open.some((f) => f.settledBy.length > 0)) return "settle";
  const unreadable = open.filter((f) => f.kind === "unreadable");
  if (unreadable.length > 0) return wasAskedFor(request, unreadable) ? "with_applicant" : "read";
  // Whoever was asked about something else on this line has not been asked for it.
  const theirs = onlyTheirs(line);
  if (theirs.length > 0) return wasAskedFor(request, theirs) ? "with_applicant" : "ask_applicant";
  if (line.source && !line.check) return "check";
  if (open.some((f) => f.kind === "second_look" || f.kind === "hands_differ")) return "confirm";
  if (open.some((f) => ["source_down", "out_of_date", "not_found", "unclear", "expired"].includes(f.kind))) return "check";
  if (open.length > 0) return "settle";
  // By now every problem is settled. Settling one means the person had the evidence in front of them, so it counts as
  // reviewing the line.
  return line.review || line.findings.length > 0 ? "done" : "review";
}

function goodUntil(requirement: Requirement, check: SourceCheck | null, signedOn: string | null, today: string): string | null {
  if (requirement.maxAgeDays === null) return null;
  const from = requirement.source ? check?.checkedOn : signedOn;
  if (!from || !isDate(from)) return null;
  const until = addDays(from, requirement.maxAgeDays);
  return until >= today ? until : null;
}
