// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { actAs } from "@/app/actions";
import { ROLE_DOES, ROLE_NAMES } from "@/domain/labels";
import { waitsForPerson } from "@/domain/overview";
import type { Moment } from "@/domain/evaluate/line";
import type { Person } from "@/domain/types";

interface Props {
  people: Person[];
  /** The person viewing the page. */
  person: Person;
  items: Moment[];
  /** When the next monthly monitoring is due. */
  monthly: { dueOn: string; daysLeft: number };
  /** The workspace belongs to an account, so it isn't the demo. */
  owned: boolean;
}

/** Everyone in the workspace, with their role, the work waiting for them, and a button to switch to them. */
export function PeopleList({ people, person, items, monthly, owned }: Props) {
  return (
    <section data-guide="people">
      <h2>People and roles</h2>
      {!owned && (
        <p className="text-soft">
          In this demo you can switch to any of these people. In a real system, each person would sign in with their own account.
        </p>
      )}
      <ul className="sheet mt-3 divide-y divide-line">
        {people.map((one) => {
          const waits = waitsForPerson(one, items, monthly);
          return (
            <li key={one.id} className="grid items-center gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[12.5rem_minmax(0,1fr)_6rem]">
              <div>
                <p className="font-bold">{one.name}</p>
                <p className="text-sm text-soft">{ROLE_NAMES[one.role]}</p>
              </div>
              <div>
                <p>{waits ?? <span className="text-soft">No open work.</span>}</p>
                <p className="text-sm text-soft">{ROLE_DOES[one.role]}</p>
              </div>
              {one.id === person.id ? (
                <p className="text-soft sm:justify-self-end">Current role</p>
              ) : (
                <form action={actAs} className="sm:justify-self-end">
                  <button name="person" value={one.id} aria-label={`Switch to ${one.name}`} className="btn btn-quiet px-3 py-1.5">
                    Switch
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
