// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** On a phone the evidence sits below the list, so choosing a line has to bring it into view. */
export function Follow({ watch, children }: { watch: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(watch);
  useEffect(() => {
    if (seen.current === watch) return;
    seen.current = watch;
    if (window.matchMedia("(max-width: 63.99rem)").matches) box.current?.scrollIntoView({ block: "start" });
  }, [watch]);
  return (
    <div ref={box} className="scroll-mt-4 lg:sticky lg:top-4">
      {children}
    </div>
  );
}
