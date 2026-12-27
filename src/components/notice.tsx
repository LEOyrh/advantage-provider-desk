// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";

/**
 * The footer of every page, as wide as the page above it. `real` is for the home page, which says what is simulated,
 * and for pages where people enter their own details.
 */
export function Notice({ width, real }: { width: string; real?: boolean }) {
  return (
    <footer className={`mx-auto mt-12 flex ${width} flex-wrap gap-x-6 gap-y-1 px-5 pb-8 text-sm text-soft`}>
      <span>{real ? "This is a prototype, so please do not enter private information." : "All people in the demo are fictional. The source checks are simulated, except when you search the national provider registry."}</span>
      <span>
        &copy; 2026 Leo Yong. All rights reserved. <Link href="/docs/reference/license">You may view this work but not reuse it</Link>.
      </span>
      <Link href="/docs">Docs</Link>
    </footer>
  );
}
