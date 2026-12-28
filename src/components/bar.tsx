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
    const menu = bar.current!.querySelector("nav");
    const line = menu?.querySelector<HTMLElement>(".bar-here");
    const measure = () => {
      root.style.setProperty("--bar", `${bar.current!.offsetHeight}px`);
      const here = menu?.querySelector<HTMLElement>("[aria-current=page]");
      menu?.toggleAttribute("data-measured", Boolean(here));
      place.current = here ? { translate: `${here.offsetLeft}px ${here.offsetTop + here.offsetHeight - 1}px`, width: `${here.offsetWidth}px` } : null;
      if (line) Object.assign(line.style, place.current);
    };
    const before = place.current;
    const watcher = new ResizeObserver(measure);
    // The names are watched too, because they change their width when the font arrives.
    for (const part of [bar.current!, ...(menu?.children ?? [])]) watcher.observe(part);
    measure();
    // It moves only when another page opens. A new measurement alone puts it in place at once.
    if (before && place.current && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      line?.animate([before, place.current], { duration: 380, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)" });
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
