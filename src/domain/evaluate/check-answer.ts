// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { addMonths, daysBetween, isDate, longDate } from "../dates";
import { fingerprintOf } from "../hash";
import { normalizePersonName, plain, same } from "../names";
import { MUST_BE_IN_EFFECT, PLAN, SOURCE_NAMES, type Requirement } from "../policy";
import type { CaseDocument, CaseFile, FindingKind, SourceAnswer, SourceCheck, Subject } from "../types";
import { ACTIVE, RAN_OUT, differAbout, collectReported, isWrong, rulesOut } from "./checks";
import { checkName, knownAs, type Add, type Value } from "./finding-text";
import { last } from "./last";
import { onForm } from "./signed-form";

/** What is wrong with the answer of a source, on its own and next to the documents. */

interface AnswerContext {
  file: CaseFile;
  requirement: Requirement;
  needed: boolean;
  /** Null when the age does not matter. */
  maxAgeDays: number | null;
  check: SourceCheck;
  /** What was wrong before, see `saidBeforeThat`. */
  before: SourceCheck[];
  heard: ReturnType<typeof collectReported> | null;
  repeat: SourceCheck | null;
  /** Someone did this by hand, so a second person has to do the same. */
  inDoubt: boolean;
  value: Value;
  documents: CaseDocument[];
  targetName: string | null;
  today: string;
  /** See `Line.byLetter`. */
  byLetter: boolean;
  /** With a letter: the last answer before this one that said more than that the license ended. */
  lastSaid: SourceCheck | null;
}

/** Goes through the whole answer and raises everything, so that settling one problem can never hide another. */
export function checkAnswer({ file, requirement, needed, maxAgeDays, check, before, heard, repeat, inDoubt, value, documents, targetName, today, byLetter, lastSaid }: AnswerContext, add: Add) {
  const source = SOURCE_NAMES[check.source];
  const next = requirement.shape === "credential" ? "Check again, or verify it manually and record the method." : "Check again.";
  if (check.outcome === "down" || !check.answer) {
    add("source_down", `${source} did not respond`, `We checked on ${longDate(check.checkedOn)}. This item stays open because the source did not respond. ${next}`);
    return;
  }
  const age = daysBetween(check.checkedOn, today);
  if (maxAgeDays !== null && age > maxAgeDays) {
    add("out_of_date", `${requirement.title}: check has expired`, `The last check was on ${longDate(check.checkedOn)}, ${age} days ago. The limit is ${maxAgeDays} days.`);
    return;
  }

  const { answer } = check;
  const { subject } = file.record;
  const { names, actions } = heard!;
  const gone = (lastOn: string | null) => (lastOn ? ` The result from ${longDate(lastOn)} included this and the result from ${longDate(check.checkedOn)} does not.` : "");
  // What only a person can answer comes first. It is open whatever is missing in the newest answer.
  if (requirement.shape === "list") {
    for (const { what: match, lastOn, place } of names) {
      const isReplaced = !place && lastOn !== null && names.some((one) => one.lastOn === null && normalizePersonName(one.what.name) === normalizePersonName(match.name));
      const heardAt = isReplaced ? ` This entry was in the result from ${longDate(lastOn!)}. The newest result has a different entry for the same name, and the two can be about different people.` : place ? ` This came up on ${longDate(lastOn!)} during a check for ${place}.` : gone(lastOn);
      const now = `The list ${lastOn ? "had" : "has"} ${match.name}. ${match.text}${heardAt} A matching name does not confirm identity, so a person has to compare the Social Security number${isReplaced ? " for each entry" : ""}.`;
      const was = `The list has ${match.name}. ${match.text} A name is not proof. Someone has to compare the Social Security number.`;
      add("possible_match", `Possible match on the ${source}`, { now: now.replace(/\s+/g, " "), was: was.replace(/\s+/g, " ") }, match);
    }
  }
  if (requirement.shape === "discipline") {
    for (const { what: action, lastOn } of actions) add("board_action", { now: "Board action against a license", was: "A board has acted on a license" }, `${longDate(action.on)}: ${action.text}${gone(lastOn)}`, action);
  }
  if (requirement.shape === "claims" && actions.length > 0) {
    const reports = actions.length;
    // The content stays inside the result, where every opening is logged. A finding is copied into the log, so it only says there is something.
    add("claims_history", reports === 1 ? { now: "Data Bank report", was: "Report in the Data Bank" } : { now: `${reports} Data Bank reports`, was: `${reports} reports in the Data Bank` }, { now: `Open the result to read the details.${actions.some((one) => one.lastOn) ? " Some of it is missing from the latest result." : ""}`, was: "Open the result to read what it says." }, actions.map((one) => fingerprintOf(one.what)).sort());
  }

  if (inDoubt) {
    // Nothing about the answer is said here. The second person has to look without knowing what the first one saw.
    if (!repeat) return add("second_look", `${requirement.title}: second manual check needed`, `One person verified this manually on ${longDate(check.checkedOn)}. It counts after a second person records the same result.`);
    const differ = differAbout(answer, repeat.answer!);
    if (differ.length > 0) return add("hands_differ", `${requirement.title}: the two manual checks differ`, `They have different values for the ${differ.join(" or the ")}. One of the two people has to check again.`);
  }
  // The state took the license away, and now it has no record, or one that says the license ended. Neither gives it back.
  const saysNothingNew = answer.found === false || RAN_OUT.test(answer.status ?? "");
  const takenAway = lastSaid && saysNothingNew && rulesOut(lastSaid.answer!.status!, byLetter) ? lastSaid : null;
  if (takenAway) {
    const status = takenAway.answer!.status!;
    add("not_in_effect", `${requirement.title}: ${status.toLowerCase()}`, `The ${source} showed "${status}" on ${longDate(takenAway.checkedOn)} and ${answer.status ? `"${answer.status}"` : "had no record"} on ${longDate(check.checkedOn)}. The facility cannot be approved with a letter until the state shows the license as active again.`, [status, takenAway.checkedOn]);
  }
  // While it is not in effect, that is all there is to say. An answer without a status says nothing about that.
  for (const earlier of answer.status && rulesOut(answer.status, byLetter) ? [] : before) {
    const status = earlier.answer!.status!;
    if (plain(status) === plain(answer.status ?? "") || earlier === takenAway) continue;
    const then = `${earlier.method === "by_hand" ? "Two manual checks recorded" : `The ${source} showed`} "${status}" on ${longDate(earlier.checkedOn)}.`;
    const on = longDate(check.checkedOn);
    const now = !answer.status ? `The result from ${on} does not show a status.` : check.method === "by_hand" ? `The manual checks from ${on} show "${answer.status}".` : `On ${on} it shows "${answer.status}"${ACTIVE.test(answer.status) ? " again" : ""}.`;
    add("board_action", `${requirement.title}: ${status.toLowerCase()} before`, `${then} ${now}`, [status, earlier.checkedOn]);
  }
  const notActive = (kind: FindingKind) => add(kind, `${requirement.title}: ${answer.status!.toLowerCase()}`, answer.detail ?? `According to the ${source}.`, [answer.status, answer.detail]);
  // They do without it, so it can be over or gone. Only what was wrong with it still has to be weighed.
  if (!needed) return void (isWrong(check) && notActive("board_action"));
  const who = targetName && (requirement.per === "owner" || requirement.per === "staff") ? targetName : subject.name;
  const unclear = (what: string) => add("unclear", `${source}: incomplete result`, `${what} ${next}`);

  if (typeof answer.found !== "boolean") {
    unclear(`The result does not show whether there is a record for ${who}.`);
    return;
  }
  if (requirement.shape === "list") return;
  if (requirement.shape === "accreditation") {
    checkAccreditation(answer, { source, value, today, unclear, add });
    if (answer.found) checkWhose(answer, { requirement, subject, source, unclear, add });
    return;
  }
  if (!answer.found) {
    if (byLetter) return;
    add("not_found", `${source} has no record`, `No record was found for ${who}.${answer.detail ? ` ${answer.detail}` : ""} Confirm the name and number first. ${next}`);
    return;
  }

  // Is it in effect? A board can also put a status on a discipline record.
  const inEffect = MUST_BE_IN_EFFECT.has(requirement.id);
  if (isWrong(check)) {
    notActive(inEffect && rulesOut(answer.status!, byLetter) ? "not_in_effect" : "board_action");
  } else if (!answer.status && (requirement.shape === "credential" || requirement.shape === "identity")) {
    unclear("There is a record, but it does not show a status.");
  }
  if (answer.expires && !isDate(answer.expires)) {
    unclear(`The end date is "${answer.expires}", which is not a valid date.`);
  } else if (answer.expires && answer.expires < today && !(byLetter && isWrong(check))) {
    add(byLetter ? "board_action" : inEffect ? "not_in_effect" : "expired", `${requirement.title} has expired`, { now: `The ${source} shows an end date of ${longDate(answer.expires)}. If it was renewed, check again.`, was: `The ${source} shows it ended ${longDate(answer.expires)}. If it was renewed, ask again.` });
  }
  const copyEnds = value(requirement.fields.find((f) => f.endsWith("_expires")) ?? "");
  if (!answer.expires && copyEnds && copyEnds < today) unclear(`The result has no end date, and the copy on file ended ${longDate(copyEnds)}.`);

  if (requirement.shape === "discipline") {
    if (!answer.actions) unclear("The result does not show whether any board has taken action.");
    if (file.record.reason !== "monitoring") compareDisclosure(file, actions.length > 0, source, add);
  }
  if (requirement.shape === "claims" && !answer.actions) unclear("The result does not show whether there are any reports.");
  // Nothing in the plan's own record is right or wrong by rule. A person reads it, so there has to be something to read.
  if (requirement.shape === "performance" && !answer.detail) unclear("The record is empty.");

  const given = documents.length > 0 ? value(requirement.fields.find((f) => /number|npi|ccn/.test(f)) ?? "") : null;
  if (given && !answer.number) unclear("The result has no number, so it cannot be matched to the document.");
  else if (given && !same(given, answer.number!)) add("mismatch", `${requirement.title}: numbers differ`, { now: `The document shows ${given}. The ${source} shows ${answer.number}.`, was: `The document says ${given}. The ${source} says ${answer.number}.` });
  checkWhose(answer, { requirement, subject, source, unclear, add });
}

function checkAccreditation(answer: SourceAnswer, { source, value, today, unclear, add }: { source: string; value: Value; today: string; unclear: (what: string) => void; add: Add }) {
  if (answer.found && /^(active|accredited)$/i.test(answer.status ?? "")) {
    if (!answer.expires || !isDate(answer.expires)) return unclear("The result has no valid end date.");
    if (answer.expires >= today) return;
  }
  const title = !answer.status || /^(active|accredited|lapsed|expired)$/i.test(answer.status) ? "Accreditation has lapsed" : `Accreditation: ${answer.status.toLowerCase()}`;
  const says = answer.detail ?? (answer.found ? "It is not current." : `The ${source} has no record.`);
  const surveyed = value("survey_date");
  if (surveyed && surveyed <= today && addMonths(surveyed, PLAN.surveyAcceptedForMonths) >= today) {
    const limit = `${PLAN.surveyAcceptedForMonths}-month limit`;
    add("accreditation_lapsed", title, {
      now: `${says} A government survey was completed on ${longDate(surveyed)}, which is within the ${limit}. The result was: "${value("survey_result")}."`,
      was: `${says} A government survey finished ${longDate(surveyed)}, inside the ${limit}. It says: "${value("survey_result")}."`,
    });
  } else {
    add("missing", `${title}, and there is no recent survey`, `${says} Request a government survey report from the last ${PLAN.surveyAcceptedForMonths} months.`);
  }
}

/** What the applicant told us about discipline, next to what the boards show. Both directions matter. */
function compareDisclosure(file: CaseFile, shown: boolean, source: string, add: Add) {
  // Nobody has left anything out of a form that they have not signed yet.
  if (file.record.reason === "recredentialing" && !file.documents.some((doc) => doc.kind === "application")) return;
  const told = last(onForm(file, "discipline_disclosed"));
  const saidYes = told?.value.toLowerCase() === "yes";
  const says = `The application says: "${told?.quote ?? "nothing"}" The ${source}`;
  if (shown && !saidYes) add("not_disclosed", { now: "Discipline not reported on the application", was: "The application says there was no discipline" }, { now: `${says} shows a record of discipline.`, was: `${says} shows otherwise.` });
  if (!shown && saidYes)
    add("disclosed", { now: "Reported discipline not found", was: "The applicant reports discipline that no board shows" }, { now: `${says} has no record of it. Ask the applicant what happened and where.`, was: `${says} has nothing. Ask what happened, and where.` });
}

/** Is this record about the person or facility on this file? */
function checkWhose(answer: SourceAnswer, { requirement, subject, source, unclear, add }: { requirement: Requirement; subject: Subject; source: string; unclear: (what: string) => void; add: Add }) {
  if (!answer.name) unclear("The result does not show whose record it is.");
  else if (requirement.restricted) {
    // The name is part of a restricted result, so it stays there too.
    if (!knownAs(answer.name, subject)) add("mismatch", "Names differ", { now: `The ${source} shows a different name. Open the result to compare it with ${subject.name}.`, was: `The ${source} has another name. Open the result to compare it with ${subject.name}.` }, answer.name);
  } else checkName(answer.name, subject, source, add);
}
