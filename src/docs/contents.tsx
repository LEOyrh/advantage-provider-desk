// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { DOCS, docHref } from "./nav";

/** All pages, with the current one marked. */
export function Sidebar() {
  const here = usePathname();
  return (
    <nav aria-label="Documentation">
      {DOCS.map((group) => (
        <section key={group.title} className="mb-6">
          <h2 className="mb-1 px-3 text-base">{group.title}</h2>
          <ul>
            {group.pages.map(({ path, title }) => {
              const current = here === docHref(path);
              return (
                <li key={path}>
                  <Link
                    href={docHref(path)}
                    aria-current={current ? "page" : undefined}
                    className={`block border-l-4 px-3 py-1.5 text-ink no-underline ${current ? "border-ink bg-paper font-semibold" : "border-transparent hover:bg-paper/60"}`}
                  >
                    {title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

/** The same list on a small screen, folded away. It closes again when you pick a page. */
export function SidebarFold() {
  const here = usePathname();
  return (
    <details key={here} className="sheet mb-6 px-4 py-3 lg:hidden">
      <summary className="font-semibold">All pages</summary>
      <div className="mt-4">
        <Sidebar />
      </div>
    </details>
  );
}

/** The sections of this page. The one being read is marked. */
export function OnThisPage({ headings }: { headings: { id: string; text: string; level: number }[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const marks = headings.map((h) => document.getElementById(h.id)).filter((e) => e !== null);
    // The first heading in the upper part of the screen, below the bar. Between headings, the one that went by last.
    const top = (e: HTMLElement) => e.getBoundingClientRect().top;
    const look = () => setCurrent((marks.find((e) => top(e) >= 64 && top(e) < window.innerHeight * 0.4) ?? marks.findLast((e) => top(e) < 64))?.id ?? null);
    const watcher = new IntersectionObserver(look, { rootMargin: "-64px 0px -60% 0px", threshold: [0, 1] });
    marks.forEach((e) => watcher.observe(e));
    look();
    return () => watcher.disconnect();
  }, [headings]);
  return (
    <nav aria-label="On this page" className="text-sm">
      <h2 className="mb-2 text-sm">On this page</h2>
      <ul className="border-l border-line">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              aria-current={current === h.id ? "location" : undefined}
              className={`-ml-px block border-l-2 py-1 no-underline hover:text-ink ${h.level > 2 ? "pl-6" : "pl-3"} ${current === h.id ? "border-ink font-semibold text-ink" : "border-transparent text-soft"}`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
