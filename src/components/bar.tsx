// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * The bar that stays at the top. It tells the rest of the page how high it is, and it puts the line of `BarLine` under
 * the name of the open page. Both change when the menu wraps onto another line.
 */
export function Bar({ children }: { children: ReactNode }) {
  const path = usePathname();
  const bar = useRef<HTMLElement>(null);
  const place = useRef<{ translate: string; width: string } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const header = bar.current!;
    // Looked up each time, because an applicant has no menu and the person can change without another page.
    const find = (what: string) => header.querySelector<HTMLElement>(what);
    const measure = () => {
      if (!header.isConnected) return; // the page is gone, and the browser reports that as a new size too
      root.style.setProperty("--bar", `${header.offsetHeight}px`);
      const here = find("nav [aria-current=page]");
      find("nav")?.toggleAttribute("data-measured", Boolean(here));
      place.current = here ? { translate: `${here.offsetLeft}px ${here.offsetTop + here.offsetHeight - 1}px`, width: `${here.offsetWidth}px` } : null;
      const line = find(".bar-here");
      if (line) Object.assign(line.style, place.current);
    };
    const before = place.current;
    const watcher = new ResizeObserver(measure);
    // The names are watched too, because they change their width when the font arrives.
    for (const part of [header, ...(find("nav")?.children ?? [])]) watcher.observe(part);
    measure();
    // It moves only when another page opens. A new measurement alone puts it in place at once.
    if (before && place.current && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      find(".bar-here")?.animate([before, place.current], { duration: 380, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)" });
    }
    return () => {
      watcher.disconnect();
      root.style.removeProperty("--bar");
    };
  }, [path]);

  return (
    <header ref={bar} className="bar night">
      {children}
    </header>
  );
}

/** The line under the name of the open page. It belongs at the end of the menu, whose class has to include `group`. */
export const BarLine = () => <span aria-hidden className="bar-here hidden group-data-measured:block" />;
