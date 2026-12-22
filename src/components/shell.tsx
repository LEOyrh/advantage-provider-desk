// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { actAs, openDemo, startOver } from "@/app/actions";
import { ROLE_NAMES } from "@/domain/describe";
import type { Person, Role } from "@/domain/types";

const PAGES = [
  ["/queue", "Work queue"],
  ["/network", "Network"],
  ["/monitoring", "Monthly check"],
  ["/rules", "Rules"],
  ["/log", "Log"],
] as const;
const INVITATIONS = ["/invitations", "Invitations"] as const;

/** Whoever recruits sees the invitations and nothing else. Compliance sees both. */
const pagesFor = (role: Role): readonly (readonly [string, string])[] =>
  role === "applicant" ? [] : role === "recruiter" ? [INVITATIONS] : role === "compliance" ? [...PAGES, INVITATIONS] : PAGES;

/** The bar on top: where you are, who you are acting as, and a way to start over. What someone signed cannot be started over. */
export function Shell({ person, people, today, owned }: { person: Person; people: Person[]; today: string; owned: boolean }) {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-[84rem] flex-wrap items-center gap-x-7 gap-y-2 px-5 py-3">
        <Link href="/" className="text-lg font-bold text-ink no-underline">
          Advantage Provider Desk
        </Link>
        {person.role !== "applicant" && (
          <nav aria-label="Main" className="flex flex-wrap gap-x-5 gap-y-1">
            {pagesFor(person.role).map(([href, name]) => {
              const here = path.startsWith(href) || (href === "/queue" && path.startsWith("/cases"));
              return (
                <Link key={href} href={href} aria-current={here ? "page" : undefined} className={`py-1 text-ink ${here ? "font-bold underline decoration-2" : "no-underline hover:underline"}`}>
                  {name}
                </Link>
              );
            })}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-4">
          <span className="hidden text-soft lg:inline">{today}</span>
          <details key={person.id} className="relative">
            <summary className="btn btn-quiet list-none px-3 py-1.5 font-normal [&::-webkit-details-marker]:hidden">
              Acting as <strong>{person.name}</strong>
              <span aria-hidden className="ml-2 inline-block h-1.5 w-1.5 -translate-y-0.5 rotate-45 border-b-2 border-r-2 border-ink" />
            </summary>
            <div className="sheet absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2.5rem)] p-2 shadow-lg">
              <form action={actAs}>
                <input type="hidden" name="from" value={path} />
                {people.map((p) => (
                  <button
                    key={p.id}
                    name="person"
                    value={p.id}
                    aria-current={p.id === person.id ? "true" : undefined}
                    className={`block w-full rounded px-3 py-2 text-left hover:bg-ground ${p.id === person.id ? "bg-ground" : ""}`}
                  >
                    <span className="block font-semibold">{p.name}</span>
                    <span className="block text-sm text-soft">{ROLE_NAMES[p.role]}</span>
                  </button>
                ))}
              </form>
              <form action={owned ? openDemo : startOver} className="mt-2 border-t border-line pt-2">
                <button className={`block w-full rounded px-3 py-2 text-left hover:bg-ground ${owned ? "" : "text-flag"}`}>{owned ? "Open the sample files" : "Start over with fresh files"}</button>
              </form>
              {owned && (
                <Link href="/apply" className="block rounded px-3 py-2 text-ink no-underline hover:bg-ground">
                  Back to your application
                </Link>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
