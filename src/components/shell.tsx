// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { actAs, openDemo, openNotice, readNotices, startOver } from "@/app/actions";
import { ROLE_DOES, ROLE_NAMES } from "@/domain/describe";
import type { Person, Role } from "@/domain/types";
import { StartGuide } from "@/guide/guide";
import { goTo } from "@/guide/place";
import { BUTTON_HELP, PAGE_HELP } from "@/guide/texts";
import type { Told } from "@/server/notices";
import { MarkAsRead, NoticeList } from "./notices";

const PAGES = [
  ["/overview", "Overview"],
  ["/queue", "Work queue"],
  ["/problems", "Issues"],
  ["/scans", "Read a scan"],
  ["/network", "Network"],
  ["/monitoring", "Monthly monitoring"],
  ["/feed", "Directory and claims"],
  ["/rules", "Rules"],
  ["/log", "Log"],
  ["/alerts", "Alerts (mock-up)"],
] as const;
const INVITATIONS = ["/invitations", "Invitations"] as const;

/** Whoever recruits sees the invitations and nothing else. Compliance sees both. */
const pagesFor = (role: Role): readonly (readonly [string, string])[] =>
  role === "applicant" ? [] : role === "recruiter" ? [INVITATIONS] : role === "compliance" ? [...PAGES, INVITATIONS] : PAGES;

interface Props {
  person: Person;
  people: Person[];
  today: string;
  owned: boolean;
  /** The newest few notices of this person. */
  latest: Told[];
  /** How many each person has not opened. */
  unread: Record<string, number>;
}

/** The bar on top: where you are, what is new, who you are acting as, and a way to start over. What someone signed cannot be started over. */
export function Shell({ person, people, today, owned, latest, unread }: Props) {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-paper">
      <div className="relative mx-auto flex max-w-[84rem] flex-wrap items-center gap-x-7 gap-y-2 px-5 py-3">
        <Link href="/" className="text-lg font-bold text-ink no-underline">
          Advantage Provider Desk
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {owned ? (
            <span className="hidden text-soft sm:inline">{today}</span>
          ) : (
            <span data-help={BUTTON_HELP.today} className="hidden text-soft sm:inline">
              Demo date: {today}
            </span>
          )}
          {!owned && <StartGuide person={person} className="btn btn-quiet px-3 py-1.5 font-normal" />}
          {/* A new key closes it: after a notice is opened, on another page, or for another person. One of the two is open at a time. */}
          <details key={`${person.id} ${path} ${unread[person.id] ?? 0}`} name="bar">
            <summary data-help={BUTTON_HELP.notices} className="btn btn-quiet list-none px-3 py-1.5 font-normal [&::-webkit-details-marker]:hidden">
              Notices
              <Count of={unread[person.id]} />
            </summary>
            <section aria-label="Notices" className="sheet absolute right-5 top-full z-20 mt-1 w-[26rem] max-w-[calc(100vw-2.5rem)] shadow-lg">
              {latest.length > 0 ? <NoticeList notices={latest} action={openNotice} /> : <p className="p-4 text-soft">There are no notices yet. You will be notified here when a file needs you.</p>}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-3">
                <Link href="/notices">See all notices</Link>
                <MarkAsRead notices={latest} action={readNotices} look="text-pen underline underline-offset-[0.18em]" />
              </div>
            </section>
          </details>
          <details key={person.id} name="bar" className="sm:relative">
            <summary data-help={BUTTON_HELP.person} className="btn btn-quiet list-none px-3 py-1.5 font-normal [&::-webkit-details-marker]:hidden">
              Viewing as <strong>{person.name}</strong>
              <span aria-hidden className="ml-2 inline-block h-1.5 w-1.5 -translate-y-0.5 rotate-45 border-b-2 border-r-2 border-ink" />
            </summary>
            <div className="sheet absolute right-5 top-full z-20 mt-1 w-80 max-w-[calc(100vw-2.5rem)] p-2 shadow-lg sm:right-0 sm:mt-2">
              <form action={actAs}>
                <input type="hidden" name="from" value={path} />
                {people.map((p) => (
                  <button
                    key={p.id}
                    name="person"
                    value={p.id}
                    data-help={ROLE_DOES[p.role]}
                    aria-current={p.id === person.id ? "true" : undefined}
                    className={`block w-full rounded px-3 py-2 text-left hover:bg-ground ${p.id === person.id ? "bg-ground" : ""}`}
                  >
                    <span className="flex items-center justify-between font-semibold">
                      {p.name}
                      <Count of={unread[p.id]} />
                    </span>
                    <span className="block text-sm text-soft">{ROLE_NAMES[p.role]}</span>
                  </button>
                ))}
              </form>
              <form action={owned ? openDemo : startOver} className="mt-2 border-t border-line pt-2">
                <button onClick={owned ? undefined : () => goTo(null)} data-help={owned ? undefined : BUTTON_HELP.reset} className={`block w-full rounded px-3 py-2 text-left hover:bg-ground ${owned ? "" : "text-flag"}`}>{owned ? "Open the sample files" : "Reset the demo"}</button>
              </form>
              {owned && (
                <Link href="/apply" className="block rounded px-3 py-2 text-ink no-underline hover:bg-ground">
                  Back to your application
                </Link>
              )}
            </div>
          </details>
        </div>
        {person.role !== "applicant" && (
          <nav aria-label="Main" className="flex w-full flex-wrap gap-x-5 gap-y-1">
            {pagesFor(person.role).map(([href, name]) => {
              const here = path.startsWith(href) || (href === "/queue" && path.startsWith("/cases"));
              return (
                <Link key={href} href={href} data-help={PAGE_HELP[href]} aria-current={here ? "page" : undefined} className={`py-1 text-ink ${here ? "font-bold underline decoration-2" : "no-underline hover:underline"}`}>
                  {name}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}

/** How many are new. Nothing at all when none are. */
function Count({ of }: { of: number | undefined }) {
  if (!of) return null;
  return (
    <span className="ml-2 rounded-full bg-pen px-2 text-sm font-bold text-white">
      {of}
      <span className="sr-only"> new</span>
    </span>
  );
}
