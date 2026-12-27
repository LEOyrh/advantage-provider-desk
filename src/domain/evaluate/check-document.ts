// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { daysBetween, longDate, monthName } from "../dates";
import { isNotAsked, label, money, usable } from "../fields";
import { questionFor } from "../form";
import { findGaps } from "../gaps";
import { stateName } from "../labels";
import { same } from "../names";
import { DECLARED, DECLARED_BY_ORGANIZATION, LETTER_FOR_LICENSE, LETTER_FOR_POLICY, OPERATORS, PLAN, type Requirement } from "../policy";
import type { CaseDocument, CaseFile, Location, Reading, Subject } from "../types";
import { checkName, shown, stored, type Add, type Text, type Value } from "./finding-text";
import { notAsked, unread } from "./readings";
import { alsoSaid, everyOwner, formerOwners, listedOwners, saleOf } from "./signed-form";

/** Finds the problems in the documents of an item. */

const LIMITS = /n't\b|\b(not|no|never|none|cannot|fails?|failed|except(ion|ions|ing)?|excluding|other than|apart from|aside from|besides|but|unless|until|once|if|pending|some|most|nearly|almost|doubt|doubtful)\b/i;
/**
 * True if the letter clearly says that the facility meets all of the state's standards. A sentence with a word such as
 * "not" or "except" may mean something else, so it doesn't count, and the facility has to send a clearer letter or its
 * license. Names are removed first, because a hospital can be called "Not-for-Profit".
 */
const saysItMeetsAll = (sentence: string, names: string[]) => {
  const says = names.reduce((text, name) => text.replaceAll(name, ""), sentence).replaceAll("’", "'");
  return /\bmeets\b.*\b(all\b.*\bstandards|every\b.*\bstandard)\b/i.test(says) && !LIMITS.test(says);
};

/**
 * Adds only the first problem, because the item can't move on until every value is read. The page lists all of them.
 */
export function checkReadings(requirement: Requirement, documents: CaseDocument[], readings: Reading[], add: Add) {
  for (const doc of documents) {
    const [field] = unread({ requirement, readings }, doc);
    if (!field) continue;
    const bad = readings.find((r) => r.documentId === doc.id && r.field === field && !usable(r));
    const [title, detail] =
      !bad ? ["could not be read", `The ${label(field)} was not found in "${doc.title}". A person needs to read it.`]
      : !bad.grounded ? ["AI reading not confirmed", `The text the AI quoted from "${doc.title}" does not contain the ${label(field)}. A person needs to read it.`]
      : ["value is not valid", `The ${label(field)} was read as "${bad.value}" from the text "${bad.quote}", which is not a valid value. A person needs to read it.`];
    const questions = isNotAsked(field, doc.body) ? notAsked({ requirement, readings }, doc).map((one) => `"${questionFor(one)}"`) : [];
    const [nowTitle, nowDetail] =
      questions.length > 1 ? [`${questions.length} questions are missing`, `The form they sent does not contain ${questions.length} of our questions, so there are no answers to read. Ask the applicant for a complete form. The missing questions are: ${questions.join(" and ")}`]
      : questions.length === 1 ? ["a question is missing", `The form they sent does not contain one of our questions, so there is no answer to read. Ask the applicant for a complete form. The missing question is: ${questions[0]}`]
      : !bad ? [`${label(field)} not found`, `No ${label(field)} has been read from "${doc.title}". Look for it in the document. If it is missing or you cannot read it, ask the applicant for a clear copy.`]
      : [title, detail];
    add("unreadable", { now: `${requirement.title}: ${nowTitle}`, was: `${requirement.title}: ${title}` }, { now: nowDetail, was: detail });
    return;
  }
}

/** True if the law lets this facility's operator send a letter instead of the usual document. */
export const mayUseLetter = (subject: Subject, operators: ReadonlySet<string>) => subject.kind === "organization" && operators.has(subject.operatedBy ?? "");

interface DocumentContext {
  file: CaseFile;
  requirement: Requirement;
  documents: CaseDocument[];
  value: Value;
  readings: Reading[];
  location: Location | null;
  today: string;
}

export function checkDocument({ file, requirement, documents, value, readings, location, today }: DocumentContext, add: Add) {
  switch (requirement.shape) {
    case "statement": {
      const { subject } = file.record;
      const signed = value("attestation_date")!;
      if (signed > today) {
        add("missing", `${requirement.title}: the signature date is in the future`, `It is dated ${longDate(signed)}. Request a newly signed form with the correct date.`);
      } else if (daysBetween(signed, today) > requirement.maxAgeDays!) {
        add("out_of_date", `${requirement.title} needs a new signature`, `Signed ${longDate(signed)}, more than ${requirement.maxAgeDays} days ago.`);
      }
      checkName(value(subject.kind === "practitioner" ? "full_name" : "legal_name")!, subject, "application", add);
      for (const [field, what] of Object.entries({ ...DECLARED, ...DECLARED_BY_ORGANIZATION })) {
        const said = readings.find((r) => r.field === field && r.value.toLowerCase() === "yes");
        const was = field === "work_limits" ? "a limit on doing the work" : what;
        if (said) add("declared", { now: `The applicant reports ${what}`, was: `The applicant reports ${was}` }, { now: `The application says: "${said.quote}" The applicant's explanation is on the form.`, was: `The application says: "${said.quote}" What they wrote about it is on the form.` });
      }
      // Most forms don't have this field, so it isn't one of the values that must be read.
      for (const { value: changes } of alsoSaid(file, documents, "changes")) add("changed", "The provider reported a change", `The provider wrote: "${changes}" Record how this was handled.`, changes);
      for (const { value: question } of alsoSaid(file, documents, "taken_back")) {
        // The earlier yes would have gone to the committee, so a coordinator can't resolve this alone just because the
        // answer is no now.
        add("taken_back", "An answer changed from yes to no", `The answer was yes on an earlier signed form and is no on this one: "${question}" The committee reviews both.`, question);
      }
      if (subject.kind === "organization") {
        const former = formerOwners(file);
        for (const name of former) {
          const { id } = everyOwner(file).find((o) => same(o.name, name))!;
          add("owner_gone", `${name} is no longer an owner`, `The form says that ${name} no longer owns 5% or more. Review proof of the sale, such as the signed agreement. Until then we keep checking them as an owner.`, saleOf(file, id), saleOf(file, id));
        }
        const named = readings.filter((r) => r.field === "owner");
        const listed = listedOwners(file);
        const differences: Text[] = [
          ...(listed.length > 0 && listed.length < named.length ? [{ now: "The form lists owners but also says that nobody owns 5% or more.", was: "The form names owners, and also says that nobody owns 5% or more." }] : []),
          ...listed.filter((o) => !subject.owners.some((known) => same(known.name, o.name))).map((o) => ({ now: `${o.name} is on the form with ${o.share}% but is not in the profile.`, was: `${o.name} is on the form with ${o.share}%, and not in the profile.` })),
          ...subject.owners.flatMap((known): Text[] => {
            const form = listed.find((o) => same(o.name, known.name));
            if (former.some((name) => same(name, known.name))) return [];
            if (!form) return [{ now: `${known.name} is in the profile but is not on the form.`, was: `${known.name} is in the profile and not on the form.` }];
            return form.share === known.share ? [] : [`${known.name} has ${form.share}% on the form and ${known.share}% in the profile.`];
          }),
        ];
        if (differences.length > 0) add("mismatch", "Owners differ", { now: `${differences.map(shown).join(" ")} We check everyone on both lists against the exclusion list.`, was: `${differences.map(stored).join(" ")} Everyone on either list is checked against the exclusion list.` });
      }
      return;
    }
    case "work_history": {
      const gaps = findGaps(readings.filter((r) => r.field === "job").map((r) => r.value), file.record.receivedOn);
      if (gaps === "unreadable") add("unreadable", "Work history: missing dates", "One of the jobs has no clear start or end month. A person needs to read it.");
      else for (const gap of gaps) add("gap", "Gap in work history", { now: `No job is listed from ${monthName(gap.from)} to ${monthName(gap.to)}, which is ${gap.months} months.`, was: `Nothing listed from ${monthName(gap.from)} to ${monthName(gap.to)}, ${gap.months} months.` });
      return;
    }
    case "cover": {
      if (documents[0]?.kind === "federal_tort_letter") {
        const employer = value("covered_employer")!;
        const { subject } = file.record;
        if (subject.kind === "organization") {
          if (!mayUseLetter(subject, LETTER_FOR_POLICY)) {
            const why =
              subject.operatedBy === "urban"
                ? "The law that covers tribes and tribal organizations does not name urban Indian organizations. They can be covered under a different law, but the app has no rule for that yet."
                : `Nothing on file says that ${subject.name} is operated by the Indian Health Service, a tribe or a tribal organization.`;
            add("missing", `No liability policy for ${subject.name}`, `The organization sent a letter about federal tort coverage, but it cannot replace the policy here. ${why} Request the liability policy.`);
            return;
          }
          if (!same(employer, subject.name)) add("mismatch", "The letter is about another organization", `It covers work at ${employer}. This file is for ${subject.name}.`);
          add("tort_cover", { now: "Federal tort coverage instead of a policy", was: "Federal tort cover instead of a policy" }, `Decide whether the plan accepts this letter instead of a liability policy. The letter says that the Federal Tort Claims Act covers the care at ${subject.name}. For a tribe or tribal organization, the Act covers only work under its federal contract. Operator on the application: ${OPERATORS[subject.operatedBy!]}.`);
          return;
        }
        if (location && !same(employer, location.name)) {
          add("mismatch", "The letter is from another employer", { now: `It covers work at ${employer}. This item is for ${location.name}.`, was: `It covers work at ${employer}. This line is about ${location.name}.` });
        }
        const who = location?.name ?? "This employer";
        add(
          "tort_cover",
          { now: "Federal tort coverage instead of a policy", was: "Federal tort cover instead of a policy" },
          {
            now: `${who} relies on the Federal Tort Claims Act, which covers employees for work under the program's federal contract. The plan has to accept it in place of a policy.`,
            was: `${who} relies on the Federal Tort Claims Act. It covers employees for work inside the program's federal contract. The plan has to accept it in place of a policy.`,
          },
        );
        return;
      }
      const expires = value("policy_expires")!;
      if (expires < today) add("expired", `${requirement.title} has ended`, `The document shows an end date of ${longDate(expires)}.`);
      if (money(value("per_claim")!) < PLAN.minimumCover.perClaim || money(value("aggregate")!) < PLAN.minimumCover.aggregate) {
        add("low_cover", { now: `${requirement.title} is below the plan's minimum`, was: `${requirement.title.replace("coverage", "cover")} is below the plan's minimum` }, `The document shows ${value("per_claim")} per claim and ${value("aggregate")} a year.`);
      }
      checkName(value("insured_name")!, file.record.subject, "certificate", add);
      return;
    }
    case "credential": {
      if (documents[0]?.kind === "license_letter") {
        // In monthly monitoring, the letter only explains why the state may have no record. The committee has already
        // accepted it.
        if (file.record.reason === "monitoring") return;
        const { subject } = file.record;
        const place = location?.name ?? subject.name;
        if (subject.kind !== "organization" || !mayUseLetter(subject, LETTER_FOR_LICENSE)) {
          add("missing", `No state license for ${place}`, "The organization sent a letter instead of a license. Nothing on file says that this facility is operated by the Indian Health Service, a tribe, a tribal organization or an urban Indian organization, so the letter cannot replace the license.");
          return;
        }
        const named = value("facility_name")!;
        if (!same(named, place)) add("mismatch", "The letter is about another facility", `It is about ${named}. This item is for ${place}.`);
        if (!saysItMeetsAll(value("meets_standards")!, [place, subject.name, named])) {
          add("missing", "The letter does not confirm that the standards are met", `The letter has to say clearly that ${place} meets all of the state's standards for a license. It says: "${value("meets_standards")}" Request a new letter or the license.`);
          return;
        }
        add("facility_exemption", "Letter instead of a state license", `Confirm who operates this facility and that it meets the state's standards. The operator is "${OPERATORS[subject.operatedBy!]}" on the application and "${value("operator")}" in the letter. The letter also says: "${value("meets_standards")}" Under federal law, a facility like this can count as licensed even if the state has no license on record. It still cannot be approved if the state has suspended or revoked its license.`);
        return;
      }
      const state = value("license_state");
      if (requirement.id !== "license" || !location || !state || state === location.state) return;
      if (location.tribalProgram && location.employed) {
        add("license_exemption", `Licensed in ${stateName(state)}, working in ${stateName(location.state)}`, `${location.name} is run by a tribal health program and employs this practitioner. Federal law lets such a program employ someone licensed in any state, for work under its federal contract. Confirm both facts.`);
      } else {
        add("missing", `No ${stateName(location.state)} license for ${location.name}`, `The license on file is from ${stateName(state)}. ${location.name} is not a tribal health program, so the exemption does not apply.`);
      }
      return;
    }
  }
}
