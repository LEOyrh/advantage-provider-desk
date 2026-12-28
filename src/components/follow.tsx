// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Scrolls to the evidence when an item is selected, because on a phone it is below the list. */
export function Follow({ watch, children }: { watch: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(watch);
  useEffect(() => {
    if (seen.current === watch) return;
    seen.current = watch;
    if (window.matchMedia("(max-width: 63.99rem)").matches) box.current?.scrollIntoView({ block: "start" });
  }, [watch]);
  return (
    <div ref={box} className="lg:sticky lg:top-[calc(var(--bar)+1rem)]">
      {children}
    </div>
  );
}
