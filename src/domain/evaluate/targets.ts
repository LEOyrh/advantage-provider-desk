// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { longDate } from "../dates";
import { REQUIREMENTS, isFor, type Requirement } from "../policy";
import type { CaseFile, Location } from "../types";
import { isWrong } from "./checks";
import { hasLeft, namedAtWork, staffOf, subjectOf } from "./confirmed";
import { everyOwner, onForm, ownersOf } from "./signed-form";

/** Which lines a file has: one for each requirement that applies, and for each location, owner or person it is about. */

export interface Target {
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
