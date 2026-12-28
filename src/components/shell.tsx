// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { actAs, openDemo, openNotice, readNotices, startOver } from "@/app/actions";
import { ROLE_DOES, ROLE_NAMES } from "@/domain/labels";
import type { Person, Role } from "@/domain/types";
import { StartGuide } from "@/guide/guide";
import { goTo } from "@/guide/place";
import { BUTTON_HELP, PAGE_HELP } from "@/guide/texts";
import type { Told } from "@/server/notices";
import { Bar, BarLine } from "./bar";
import { BrandMark } from "./brand";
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

/** Recruiters see only the invitations. Compliance sees the staff pages and the invitations. */
const pagesFor = (role: Role): readonly (readonly [string, string])[] =>
  role === "applicant" ? [] : role === "recruiter" ? [INVITATIONS] : role === "compliance" ? [...PAGES, INVITATIONS] : PAGES;

interface Props {
  person: Person;
  people: Person[];
  today: string;
  owned: boolean;
  latest: Told[];
  unread: Record<string, number>;
}

/**
 * The top bar: navigation, notices, switching between people and starting over. A workspace that belongs to an account
 * can't be started over.
 */
export function Shell({ person, people, today, owned, latest, unread }: Props) {
  const path = usePathname();

  return (
    <Bar>
      <div className="relative mx-auto flex max-w-[84rem] flex-wrap items-center gap-x-7 gap-y-1.5 px-5 pt-2.5 pb-2">
        <Link href="/" className="flex items-center gap-2.5 font-head text-lg font-bold tracking-tight text-ink no-underline">
          <BrandMark />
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
          {/* The key changes when a notice is opened, the page changes or the person changes, and that closes the
              menu. The shared name keeps only one menu open. */}
          <details key={`${person.id} ${path} ${unread[person.id] ?? 0}`} name="bar">
            <summary data-help={BUTTON_HELP.notices} className="btn btn-quiet list-none px-3 py-1.5 font-normal [&::-webkit-details-marker]:hidden">
              Notices
              <Count of={unread[person.id]} />
            </summary>
            <section aria-label="Notices" className="bar-menu absolute right-5 top-full z-20 mt-1 w-[26rem] max-w-[calc(100vw-2.5rem)] overflow-hidden">
              {latest.length > 0 ? <NoticeList notices={latest} action={openNotice} /> : <p className="p-4 text-soft">There are no notices yet. You will be notified here when a file needs you.</p>}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-3">
                <Link href="/notices">See all notices</Link>
                <MarkAsRead notices={latest} action={readNotices} look="text-link underline underline-offset-[0.18em]" />
              </div>
            </section>
          </details>
          <details key={person.id} name="bar" className="sm:relative">
            <summary data-help={BUTTON_HELP.person} className="btn btn-quiet list-none px-3 py-1.5 font-normal [&::-webkit-details-marker]:hidden">
              Viewing as <strong>{person.name}</strong>
              <span aria-hidden className="ml-2 inline-block h-1.5 w-1.5 -translate-y-0.5 rotate-45 border-b-2 border-r-2 border-ink" />
            </summary>
            <div className="bar-menu absolute right-5 top-full z-20 mt-1 w-80 max-w-[calc(100vw-2.5rem)] p-2 sm:right-0 sm:mt-2">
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
          <nav aria-label="Main" className="group relative flex w-full flex-wrap gap-x-5 gap-y-1 font-head text-[0.9375rem]">
            {pagesFor(person.role).map(([href, name]) => {
              const here = path.startsWith(href) || (href === "/queue" && path.startsWith("/cases"));
              return (
                <Link key={href} href={href} data-help={PAGE_HELP[href]} aria-current={here ? "page" : undefined} className={`rounded py-1.5 no-underline transition-colors ${here ? "font-semibold text-ink underline decoration-teal decoration-2 underline-offset-8 group-data-measured:no-underline" : "text-soft hover:text-ink"}`}>
                  {name}
                </Link>
              );
            })}
            <BarLine />
          </nav>
        )}
      </div>
    </Bar>
  );
}

function Count({ of }: { of: number | undefined }) {
  if (!of) return null;
  return (
    <span className="ml-2 rounded-full bg-teal px-2 text-sm font-bold text-[#1a1a2d]">
      {of}
      <span className="sr-only"> new</span>
    </span>
  );
}
