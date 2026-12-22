// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "next/link";

/** The foot of every page, as wide as the page above it. `real` is for pages where people enter their own details. */
export function Notice({ width, real }: { width: string; real?: boolean }) {
  return (
    <footer className={`mx-auto mt-12 flex ${width} flex-wrap gap-x-6 gap-y-1 px-5 pb-8 text-sm text-soft`}>
      <span>{real ? "This is a prototype. Do not enter license numbers or health information." : "Everyone and everything in here is made up."}</span>
      <span>
        &copy; 2026 Leo Yong. All rights reserved. <Link href="/docs/reference/license">You may look at it, not reuse it</Link>.
      </span>
      <Link href="/docs">Docs</Link>
    </footer>
  );
}
