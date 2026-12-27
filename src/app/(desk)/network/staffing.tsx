// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Colleague } from "@/domain/roster";

/**
 * How many people on a roster can see members, and why the others can't. `open` means the organization itself is in the
 * network.
 */
export function Staffing({ people, open }: { people: Colleague[]; open: boolean }) {
  if (people.length === 0) return <span className="text-soft">No roster yet</span>;
  const count = (standing: Colleague["standing"]) => people.filter((p) => p.standing === standing).length;
  const never = count("nobody");
  const out = count("out");
  const excluded = people.filter((p) => p.held?.confirmed).length;
  const held = count("held") - excluded;
  return (
    <>
      {open
        ? `${people.filter((p) => p.may).length} of ${people.length} can see members`
        : `${people.length} people. No one can see members there yet`}
      {excluded > 0 && (
        <span className="block text-flag">
          {excluded === 1 ? "One person is" : `${excluded} people are`} excluded from federal health programs
        </span>
      )}
      {held > 0 && (
        <span className="block text-flag">
          {held === 1 ? "One person has" : `${held} people have`} the same name as someone on the exclusion list
        </span>
      )}
      {never > 0 && <span className="block text-wait">{never === 1 ? "One person has" : `${never} people have`} not applied</span>}
      {out > 0 && <span className="block text-flag">{out === 1 ? "One person is" : `${out} people are`} out of the network</span>}
    </>
  );
}
