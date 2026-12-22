import { createHash } from "node:crypto";
import { addDays, addMonths, daysBetween, isDate, longDate, monthIndex, monthName } from "./dates";
import { CLOCK, NEEDS_COMMITTEE, PLAN, REQUIREMENTS, SETTLED_BY, SOURCE_NAMES, type Requirement } from "./policy";
import type {
  CaseDocument,
  CaseFile,
  Decision,
  FindingKind,
  LineReview,
  Location,
  Outcome,
  Reading,
  Resolution,
  SourceCheck,
  SourceId,
} from "./types";

/**
 * Reads the evidence on a file and says what is true about it today. No AI, no database, no clock of its own:
 * the same file and the same date always give the same answer.
 */

export interface Finding {
  id: string;
  lineId: string;
  kind: FindingKind;
  title: string;
  detail: string;
  /** Ways a person may settle it. Empty means only new evidence can fix it. */
  settledBy: Outcome[];
  fingerprint: string;
  resolution: Resolution | null;
}

export type LineState = "ask_applicant" | "with_applicant" | "read" | "check" | "settle" | "review" | "done" | "barred";

export interface Line {
  id: string;
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  documents: CaseDocument[];
  /** Letters in which the applicant explains something on this line. */
  letters: CaseDocument[];
  readings: Reading[];
  source: SourceId | null;
  check: SourceCheck | null;
  attempts: number;
  findings: Finding[];
  fingerprint: string;
  review: LineReview | null;
  state: LineState;
  /** The day this proof becomes too old to decide on. */
  goodUntil: string | null;
}

export interface Clock {
  label: string;
  dueOn: string;
  daysLeft: number;
}

export type Stage = "with_applicant" | "working" | "ready" | "decided";

export interface Evaluation {
  lines: Line[];
  findings: Finding[];
  stage: Stage;
  barred: string[];
  route: "medical_director" | "committee";
  routeReasons: string[];
  clock: Clock | null;
  goodUntil: { on: string; line: string } | null;
  progress: { done: number; total: number };
  decision: Decision | null;
  /** Hash of every line and finding. Stored with the decision, so anyone can prove what was signed. */
  evidenceHash: string;
}

/** Same content, same hash. Postgres stores JSON with its keys in a different order, so keys are sorted first. */
const sorted = (_: string, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value, sorted)).digest("hex").slice(0, 16);
const plain = (text: string) => text.toLowerCase().replace(/\b(dr|md|do|np|aprn|phd)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const last = <T>(items: T[]): T | null => items[items.length - 1] ?? null;
const stateName = (code: string) => ({ OK: "Oklahoma", TX: "Texas" })[code] ?? code;
/** Only "Active" passes on its own. Any other word needs a person, including one we have never seen. */
const ACTIVE = /^active$/i;
/** Still allowed to work, with strings attached. The committee can weigh these. Anything else rules out approval. */
const LIMITED = /^(on probation|probation|restricted|conditional)$/i;
/** Without one of these in effect, federal rules leave the plan no choice (42 CFR 422.204(b)). */
const MUST_BE_IN_EFFECT = new Set(["license", "facility_license", "medicare_agreement"]);
const money = (value: string) => Number(value.replace(/[^0-9.]/g, "")) || 0;

export function evaluate(file: CaseFile, asOf: string): Evaluation {
  // A signed file always reads the way it did on the day it was signed.
  const today = file.decision?.decidedOn ?? asOf;
  const lines = targetsFor(file).map(({ requirement, target, targetName, location }) =>
    evaluateLine(file, requirement, target, targetName, location, today),
  );
  const findings = lines.flatMap((line) => line.findings);

  const barred = lines
    .filter((line) => line.state === "barred")
    .map((line) => `${line.requirement.per === "owner" ? line.targetName : file.record.subject.name} is on the ${SOURCE_NAMES[line.check!.source]}, confirmed by Social Security number.`);
  // Once a person has reviewed it, a license that is not in effect rules out approval, whoever is deciding.
  for (const line of lines) {
    const status = line.check?.answer?.status ?? "";
    if (MUST_BE_IN_EFFECT.has(line.requirement.id) && line.state === "done" && !ACTIVE.test(status) && !LIMITED.test(status)) {
      barred.push(`${line.requirement.title}: ${status.toLowerCase()}, according to the ${SOURCE_NAMES[line.check!.source]}.`);
    }
  }

  const routeReasons = [
    ...(file.record.subject.kind === "organization" ? ["Facilities always go to the committee."] : []),
    ...(file.record.reason === "monitoring" ? ["A new finding on an approved provider goes to the committee."] : []),
    ...findings
      .filter((f) => NEEDS_COMMITTEE.has(f.kind) || f.resolution?.outcome === "for_committee" || f.resolution?.outcome === "same_person")
      .map((f) => `${f.title}.`),
  ];

  const done = lines.filter((line) => line.state === "done" || line.state === "barred").length;
  const stage: Stage = file.decision
    ? "decided"
    : barred.length > 0 || done === lines.length
      ? "ready"
      : lines.some((line) => !["done", "barred", "with_applicant"].includes(line.state))
        ? "working"
        : "with_applicant";

  const aging = lines
    .filter((line) => line.goodUntil)
    .map((line) => ({ on: line.goodUntil!, line: line.requirement.title }))
    .sort((a, b) => a.on.localeCompare(b.on));

  return {
    lines,
    findings,
    stage,
    barred,
    route: routeReasons.length > 0 ? "committee" : "medical_director",
    routeReasons,
    clock: file.decision ? null : clockFor(file, lines, today),
    goodUntil: aging[0] ?? null,
    progress: { done, total: lines.length },
    decision: file.decision,
    evidenceHash: hash(lines.map((l) => [l.id, l.fingerprint, l.state, l.findings.map((f) => [f.kind, f.resolution?.id ?? null])])),
  };
}

interface Target {
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  location: Location | null;
}

/** Which requirements apply, once for the subject or once for each location or owner. */
function targetsFor(file: CaseFile): Target[] {
  const { subject, reason } = file.record;
  const said = (field: string) => last(file.readings.filter((r) => r.field === field))?.value.toLowerCase() ?? null;

  const applies = (requirement: Requirement) => {
    if (requirement.track !== subject.kind) return false;
    if (requirement.only && requirement.only !== reason) return false;
    if (reason === "monitoring") return file.checks.some((check) => check.requirementId === requirement.id);
    if (requirement.id === "board_certification") return said("board_certified") === "yes";
    if (requirement.id === "dea" || requirement.id === "state_drug_registration") return said("prescribes_controlled") !== "no";
    return true;
  };

  return REQUIREMENTS.filter(applies).flatMap((requirement): Target[] => {
    if (requirement.per === "location") {
      return subject.locations
        .filter((l) => reason !== "monitoring" || file.checks.some((c) => c.requirementId === requirement.id && c.target === l.id))
        .map((location) => ({ requirement, target: location.id, targetName: location.name, location }));
    }
    if (requirement.per === "owner" && subject.kind === "organization") {
      return subject.owners.map((owner) => ({ requirement, target: owner.id, targetName: owner.name, location: null }));
    }
    return [{ requirement, target: null, targetName: null, location: null }];
  });
}

function evaluateLine(
  file: CaseFile,
  requirement: Requirement,
  target: string | null,
  targetName: string | null,
  location: Location | null,
  today: string,
): Line {
  const id = target ? `${requirement.id}:${target}` : requirement.id;
  const documents = documentsFor(file, requirement, target, location);
  const readings = documents.flatMap((doc) => latestReadings(file, doc, requirement));
  const value = (field: string) => readings.find((r) => r.field === field && r.grounded)?.value ?? null;

  const licenseState = value("license_state") ?? location?.state ?? "OK";
  const source = requirement.source?.(file.record.subject, licenseState) ?? null;
  const checks = file.checks.filter((c) => c.requirementId === requirement.id && c.target === target);
  const check = last(checks);

  const letters = file.documents.filter((doc) => doc.kind === "explanation" && doc.target === id);

  const needsDocument = requirement.documents.length > 0 && file.record.reason !== "monitoring";
  const evidence = {
    documents: [...documents, ...letters].map((d) => d.id),
    readings: readings.map((r) => [r.field, r.value, r.grounded]),
    answer: check ? [check.outcome, check.answer] : null,
  };
  const problems: { kind: FindingKind; title: string; detail: string }[] = [];
  const add = (kind: FindingKind, title: string, detail: string) => problems.push({ kind, title, detail });

  if (needsDocument && documents.length === 0) {
    add("missing", `${requirement.title} is missing`, `Nothing on file for this yet. ${requirement.asks}`);
  } else {
    if (needsDocument) checkReadings(requirement, documents, readings, add);
    if (problems.length === 0) {
      checkDocument({ file, requirement, documents, value, readings, location, today }, add);
    }
  }
  const documentIsGood = !problems.some((p) => !SETTLED_BY[p.kind]);
  if (source && check && documentIsGood) {
    checkAnswer({ file, requirement, check, value, documents, targetName, today }, add);
  }

  const findings: Finding[] = problems.map((p) => {
    const findingId = `${id}/${p.kind}`;
    const fingerprint = hash([evidence, p.kind, p.detail]);
    return {
      ...p,
      id: findingId,
      lineId: id,
      settledBy: SETTLED_BY[p.kind] ?? [],
      fingerprint,
      resolution: last(file.resolutions.filter((r) => r.findingId === findingId && r.fingerprint === fingerprint)),
    };
  });

  const fingerprint = hash([evidence, check?.id ?? null]);
  const review = last(file.reviews.filter((r) => r.lineId === id && r.fingerprint === fingerprint));
  const settledByPerson = findings.length > 0 && findings.every((f) => f.resolution);
  const asked = file.requests.some((r) => r.requirementId === requirement.id && r.target === target);

  const line: Line = {
    id,
    requirement,
    target,
    targetName,
    documents,
    letters,
    readings,
    source,
    check,
    attempts: checks.length,
    findings,
    fingerprint,
    review,
    state: "done",
    goodUntil: goodUntil(requirement, check, value("attestation_date"), today),
  };
  line.state = stateOf(line, { asked, settledByPerson });
  if (line.state !== "done") line.goodUntil = null;
  return line;
}

function stateOf(line: Line, { asked, settledByPerson }: { asked: boolean; settledByPerson: boolean }): LineState {
  const open = line.findings.filter((f) => !f.resolution);
  if (line.findings.some((f) => f.resolution?.outcome === "same_person")) return "barred";
  if (open.some((f) => f.kind === "unreadable")) return "read";
  const fromApplicant = open.some((f) => f.kind === "missing" || (!line.source && (f.kind === "expired" || f.kind === "out_of_date")));
  if (fromApplicant) return asked ? "with_applicant" : "ask_applicant";
  if (line.source && !line.check) return "check";
  if (open.some((f) => ["source_down", "out_of_date", "not_found", "expired"].includes(f.kind))) return "check";
  if (open.length > 0) return "settle";
  // Settling a finding means the person had the evidence in front of them, so it counts as reviewing the line.
  return line.review || settledByPerson ? "done" : "review";
}

/** The documents that speak to this line. One about this exact location beats a general one. */
function documentsFor(file: CaseFile, requirement: Requirement, target: string | null, location: Location | null) {
  const candidates = file.documents.filter(
    (doc) => requirement.documents.includes(doc.kind) && (doc.target === null || doc.target === target),
  );
  if (requirement.shape === "accreditation") return candidates;
  const stateOf = (doc: CaseDocument) => last(file.readings.filter((r) => r.documentId === doc.id && r.field === "license_state"))?.value;
  const rank = (doc: CaseDocument) =>
    (location && requirement.id === "license" && stateOf(doc) === location.state ? 4 : 0) + (doc.target !== null ? 2 : 0);
  const best = [...candidates].sort((a, b) => rank(a) - rank(b) || a.receivedOn.localeCompare(b.receivedOn));
  return best.slice(-1);
}

/** A correction is a new row, so the last reading of a field wins. Jobs and owners repeat, so all of them count. */
function latestReadings(file: CaseFile, doc: CaseDocument, requirement: Requirement): Reading[] {
  const wanted = file.readings.filter((r) => r.documentId === doc.id && wantedFields(requirement, doc).includes(r.field));
  const repeated = wanted.filter((r) => r.field === "job" || r.field === "owner");
  const single = new Map(wanted.filter((r) => !repeated.includes(r)).map((r) => [r.field, r]));
  return [...single.values(), ...repeated];
}

export function wantedFields(requirement: Requirement, doc: Pick<CaseDocument, "kind">): string[] {
  if (doc.kind === "survey_report") return ["survey_date", "survey_result"];
  if (doc.kind === "federal_tort_letter") return ["covered_employer", "coverage_basis"];
  return requirement.fields;
}

type Add = (kind: FindingKind, title: string, detail: string) => void;
type Value = (field: string) => string | null;

function checkReadings(requirement: Requirement, documents: CaseDocument[], readings: Reading[], add: Add) {
  for (const doc of documents) {
    for (const field of wantedFields(requirement, doc)) {
      const found = readings.filter((r) => r.documentId === doc.id && r.field === field);
      if (found.length === 0) {
        add("unreadable", `${requirement.title}: could not read it`, `The ${label(field)} was not found in "${doc.title}". A person needs to read it.`);
        return;
      }
      if (found.some((r) => !r.grounded)) {
        add("unreadable", `${requirement.title}: reading not trusted`, `The words the AI quoted from "${doc.title}" do not show the ${label(field)}. A person needs to read it.`);
        return;
      }
    }
  }
}

interface DocumentContext {
  file: CaseFile;
  requirement: Requirement;
  documents: CaseDocument[];
  value: Value;
  readings: Reading[];
  location: Location | null;
  today: string;
}

function checkDocument({ file, requirement, documents, value, readings, location, today }: DocumentContext, add: Add) {
  switch (requirement.shape) {
    case "statement": {
      const signed = value("attestation_date");
      if (!signed || !isDate(signed)) {
        add("missing", `${requirement.title} is not signed`, "The statement that everything is correct has no signature date.");
      } else if (daysBetween(signed, today) > requirement.maxAgeDays!) {
        add("out_of_date", `${requirement.title} needs a new signature`, `Signed ${longDate(signed)}, more than ${requirement.maxAgeDays} days ago.`);
      }
      return;
    }
    case "work_history": {
      const gap = findGap(readings.filter((r) => r.field === "job").map((r) => r.value), file.record.receivedOn);
      if (gap === "unreadable") add("unreadable", "Work history: dates unclear", "One of the jobs has no clear start or end month. A person needs to read it.");
      else if (gap) add("gap", "Gap in work history", `Nothing listed from ${monthName(gap.from)} to ${monthName(gap.to)}, ${gap.months} months.`);
      return;
    }
    case "cover": {
      if (documents[0]?.kind === "federal_tort_letter") {
        add("tort_cover", "Federal tort cover instead of a policy", `${location?.name ?? "This employer"} relies on the Federal Tort Claims Act. It covers employees for work inside the program's federal contract. The plan has to accept it in place of a policy.`);
        return;
      }
      const expires = value("policy_expires")!;
      if (expires < today) add("expired", `${requirement.title} has ended`, `The document shows it ended ${longDate(expires)}.`);
      else if (money(value("per_claim")!) < PLAN.minimumCover.perClaim || money(value("aggregate")!) < PLAN.minimumCover.aggregate) {
        add("mismatch", `${requirement.title} is below the plan's minimum`, `The document shows ${value("per_claim")} per claim and ${value("aggregate")} a year.`);
      }
      return;
    }
    case "credential": {
      const state = value("license_state");
      if (requirement.id !== "license" || !location || !state || state === location.state) return;
      if (location.tribalProgram && location.employed) {
        add("license_exemption", `Licensed in ${stateName(state)}, working in ${stateName(location.state)}`, `${location.name} is run by a tribal health program and employs this practitioner. Federal law lets such a program employ someone licensed in any state, for work under its federal contract. Confirm both facts.`);
      } else {
        add("missing", `No ${stateName(location.state)} license for ${location.name}`, `The license on file is from ${stateName(state)}. ${location.name} is not a tribal health program, so the exemption does not reach it.`);
      }
      return;
    }
  }
}

interface AnswerContext {
  file: CaseFile;
  requirement: Requirement;
  check: SourceCheck;
  value: Value;
  documents: CaseDocument[];
  targetName: string | null;
  today: string;
}

function checkAnswer({ file, requirement, check, value, documents, targetName, today }: AnswerContext, add: Add) {
  const source = SOURCE_NAMES[check.source];
  if (check.outcome === "down" || !check.answer) {
    add("source_down", `${source} did not answer`, `Asked on ${longDate(check.checkedOn)}. No answer is not a pass. Try again, or check by hand and record how.`);
    return;
  }
  const age = daysBetween(check.checkedOn, today);
  if (requirement.maxAgeDays !== null && age > requirement.maxAgeDays) {
    add("out_of_date", `${requirement.title}: check is too old`, `Checked ${longDate(check.checkedOn)}, ${age} days ago. The limit is ${requirement.maxAgeDays}.`);
    return;
  }

  const { answer } = check;
  const { subject } = file.record;
  const who = targetName && requirement.per === "owner" ? targetName : subject.name;

  if (requirement.shape === "list") {
    if (answer.found) {
      const match = answer.matches?.[0];
      add("possible_match", `Possible match on the ${source}`, `The list has ${match?.name ?? "this name"}. ${match?.text ?? ""} A name is not proof. Someone has to compare the Social Security number.`.replace(/\s+/g, " "));
    }
    return;
  }
  if (requirement.shape === "discipline") {
    const action = answer.actions?.[0];
    if (action) {
      add("board_action", "A board has acted on a license", `${longDate(action.on)}: ${action.text}`);
      const told = last(file.readings.filter((r) => r.field === "discipline_disclosed" && r.grounded));
      if (file.record.reason !== "monitoring" && told?.value.toLowerCase() !== "yes") {
        add("not_disclosed", "The application says there was no discipline", `The application says: "${told?.quote ?? "nothing"}" The ${source} shows otherwise.`);
      }
      if (answer.name) checkName(answer.name, subject, source, add);
    }
    return;
  }
  if (requirement.shape === "performance") return; // Nothing here is right or wrong by rule. A person reads it.
  if (requirement.shape === "claims") {
    const report = answer.actions?.[0];
    // The content stays inside the result, where every opening is logged. A finding is copied into the log, so it only says there is something.
    if (report) add("claims_history", "Report in the Data Bank", `There is a report from ${longDate(report.on)}. Open the result to read it.`);
    return;
  }
  if (requirement.shape === "accreditation") {
    if (answer.found && answer.expires && answer.expires >= today) return;
    const surveyed = value("survey_date");
    if (surveyed && isDate(surveyed) && addMonths(surveyed, PLAN.surveyAcceptedForMonths) >= today) {
      add("accreditation_lapsed", "Accreditation has lapsed", `${answer.detail ?? "It is not current."} A government survey finished ${longDate(surveyed)}, inside the ${PLAN.surveyAcceptedForMonths}-month limit. It says: "${value("survey_result")}."`);
    } else {
      add("missing", "Accreditation has lapsed and there is no recent survey", "Ask for a government survey report from the last 36 months, or arrange a visit.");
    }
    return;
  }

  // Credentials and identity: the record exists, is in effect, and is the same one the applicant gave us.
  if (!answer.found) {
    add("not_found", `${source} has no record`, `Nothing found for ${who}. Check the number, then ask again or check by hand.`);
    return;
  }
  if (!answer.status) {
    add("not_found", `${source} gave no status`, `There is a record for ${who}, but it does not say whether it is in effect. Ask again or check by hand.`);
    return;
  }
  if (!ACTIVE.test(answer.status)) {
    add("board_action", `${requirement.title}: ${answer.status.toLowerCase()}`, answer.detail ?? `According to the ${source}.`);
    return;
  }
  if (answer.expires && answer.expires < today) {
    add("expired", `${requirement.title} has expired`, `The ${source} shows it ended ${longDate(answer.expires)}.`);
    return;
  }
  const given = documents.length > 0 ? value(requirement.fields.find((f) => /number|npi|ccn/.test(f)) ?? "") : null;
  if (given && answer.number && plain(given) !== plain(answer.number)) {
    add("mismatch", `${requirement.title}: numbers differ`, `The document says ${given}. The ${source} says ${answer.number}.`);
  } else if (answer.name) {
    checkName(answer.name, subject, source, add);
  }
}

function checkName(name: string, subject: CaseFile["record"]["subject"], source: string, add: Add) {
  const known = [subject.name, ...(subject.kind === "practitioner" ? subject.formerNames : [])].map(plain);
  if (!known.includes(plain(name))) {
    add("mismatch", "Names differ", `The ${source} has ${name}. This file is for ${subject.name}. Confirm they are the same person.`);
  }
}

/** The first gap longer than the limit in the last five years. */
export function findGap(jobs: string[], receivedOn: string): { from: string; to: string; months: number } | "unreadable" | null {
  const end = receivedOn.slice(0, 7);
  const start = addMonths(receivedOn, -12 * PLAN.workHistoryYears).slice(0, 7);
  const spans: { from: string; to: string }[] = [];
  for (const job of jobs) {
    const match = /^(\d{4}-\d{2}) to (\d{4}-\d{2}|present)\b/i.exec(job);
    if (!match) return "unreadable";
    spans.push({ from: match[1], to: match[2].toLowerCase() === "present" ? end : match[2] });
  }
  spans.sort((a, b) => a.from.localeCompare(b.from));
  let coveredTo = start;
  for (const span of [...spans, { from: end, to: end }]) {
    const months = monthIndex(span.from) - monthIndex(coveredTo);
    if (months > PLAN.longestUnexplainedGapMonths) return { from: coveredTo, to: span.from, months };
    if (span.to > coveredTo) coveredTo = span.to;
  }
  return null;
}

function goodUntil(requirement: Requirement, check: SourceCheck | null, signedOn: string | null, today: string): string | null {
  if (requirement.maxAgeDays === null) return null;
  const from = requirement.source ? check?.checkedOn : signedOn;
  if (!from || !isDate(from)) return null;
  const until = addDays(from, requirement.maxAgeDays);
  return until >= today ? until : null;
}

function clockFor(file: CaseFile, lines: Line[], today: string): Clock | null {
  if (file.record.reason === "monitoring") return null;
  const { receivedOn } = file.record;
  const clock = (label: string, dueOn: string): Clock => ({ label, dueOn, daysLeft: daysBetween(today, dueOn) });
  const whole = clock("Finish the whole file", addDays(receivedOn, CLOCK.whole));

  if (lines.some((line) => line.state === "ask_applicant")) return clock("Tell the applicant what is missing", addDays(receivedOn, CLOCK.tellApplicant));
  if (lines.some((line) => line.state === "with_applicant")) return whole;

  const completeOn = file.documents.map((d) => d.receivedOn).sort().at(-1) ?? receivedOn;
  if (lines.some((line) => line.source && !line.check)) return clock("Start every source check", addDays(completeOn, CLOCK.startChecks));

  const answeredOn = file.checks.filter((c) => c.outcome === "answered").map((c) => c.checkedOn).sort().at(-1);
  const decide = clock("Decide", addDays(answeredOn ?? completeOn, CLOCK.decideClean));
  return decide.dueOn < whole.dueOn ? decide : whole;
}

const LABELS: Record<string, string> = {
  full_name: "name",
  legal_name: "legal name",
  attestation_date: "signature date",
  discipline_disclosed: "answer about discipline",
  board_certified: "answer about board certification",
  prescribes_controlled: "answer about controlled drugs",
  npi: "NPI number",
  license_number: "license number",
  license_state: "state",
  license_expires: "expiry date",
  program: "program",
  completed_on: "completion date",
  certified_specialty: "specialty",
  certificate_expires: "expiry date",
  dea_number: "DEA number",
  dea_expires: "expiry date",
  registration_number: "registration number",
  registration_expires: "expiry date",
  insured_name: "insured name",
  per_claim: "limit per claim",
  aggregate: "yearly limit",
  policy_expires: "end date",
  covered_employer: "employer",
  coverage_basis: "basis for cover",
  job: "job",
  owner: "owner",
  ccn: "Medicare number",
  accreditor: "accrediting body",
  accreditation_expires: "expiry date",
  survey_date: "survey date",
  survey_result: "survey result",
};

export const label = (field: string) => LABELS[field] ?? field;

/** Everyone who touched the evidence. None of them may decide the file. */
export function peopleWhoWorkedOn(file: CaseFile): Set<string> {
  return new Set(
    [
      ...file.reviews.map((r) => r.reviewedBy),
      ...file.resolutions.map((r) => r.resolvedBy),
      ...file.checks.map((c) => c.checkedBy),
      ...file.readings.filter((r) => r.readBy === "person").map((r) => r.reader),
    ].filter((id): id is string => id !== null),
  );
}
