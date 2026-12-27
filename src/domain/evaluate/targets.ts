// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "../dates";
import { REQUIREMENTS, isFor, type Requirement } from "../policy";
import type { CaseFile, Location } from "../types";
import { isWrong } from "./checks";
import { hasLeft, namedAtWork, staffOf, subjectOf } from "./confirmed";
import { everyOwner, onForm, ownersOf } from "./signed-form";

/**
 * Which items a file has: one for each requirement that applies, and for each location, owner or staff member it
 * covers.
 */

export interface Target {
  requirement: Requirement;
  target: string | null;
  targetName: string | null;
  location: Location | null;
  /** The person has left the organization. */
  gone?: boolean;
  needed?: boolean;
}

export function targetsFor(file: CaseFile, today: string): Target[] {
  const { subject, reason } = file.record;
  // Only a clear "no" on the form removes a requirement. An unreadable answer doesn't.
  const saysNo = (field: string) => onForm(file, field).some((r) => r.value.toLowerCase() === "no");
  const doesWithout = ({ id }: Requirement) => (id === "board_certification" ? saysNo("board_certified") : ["dea", "state_drug_registration"].includes(id) && saysNo("prescribes_controlled"));

  const applies = (requirement: Requirement) => {
    if (!isFor(requirement, subject)) return false;
    if (requirement.only && requirement.only !== reason) return false;
    // A monitoring file about something else still can't be approved while a name on the exclusion list hasn't been
    // compared.
    if (reason === "monitoring") return file.checks.some((check) => check.requirementId === requirement.id) || (requirement.id === "exclusion" && namedAtWork(subjectOf(file), file).length > 0);
    // A provider who lost a registration can say they no longer need it. A problem that the source reported stays on
    // the file.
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
      // A person who was checked stays on the file after leaving.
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

/** The name of the person or location an item is about, even if a newer form or roster has removed it from the file. */
export function targetNameOf(file: CaseFile, lineId: string): string | null {
  const target = lineId.slice(lineId.indexOf(":") + 1);
  return [...everyOwner(file), ...staffOf(file), ...file.record.subject.locations].find(({ id }) => id === target)?.name ?? null;
}
