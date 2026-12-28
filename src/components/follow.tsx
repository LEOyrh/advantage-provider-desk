// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Keeps the open item in view and in the address. It scrolls to the evidence when an item is selected, because on a
 * phone it is below the list.
 */
export function Follow({ watch, children }: { watch: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(watch);
  useEffect(() => {
    if (seen.current === watch) return;
    seen.current = watch;
    if (window.matchMedia("(max-width: 63.99rem)").matches) box.current?.scrollIntoView({ block: "start" });
  }, [watch]);
  // Without the item in the address, the page chooses one again after every signature, and the item that was just signed
  // gives way to another one. Switching to another person opens the file without it, so this runs on every update.
  useEffect(() => {
    const address = new URL(window.location.href);
    if (address.searchParams.get("line") === watch) return;
    address.searchParams.set("line", watch);
    // The router puts its own function in this place when it starts, and on a new page it starts after this effect.
    queueMicrotask(() => window.history.replaceState(null, "", address.pathname + address.search + address.hash));
  });
  return (
    <div ref={box} className="lg:sticky lg:top-[calc(var(--bar)+1rem)]">
      {children}
    </div>
  );
}
