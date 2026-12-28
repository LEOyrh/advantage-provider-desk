// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Link from "@/components/link";
import { BrandMark } from "./brand";

/** A page with one message, for when the page itself can't be shown. */
export function PlainPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="bar night">
        <div className="mx-auto max-w-lg px-5 py-3">
          <Link href="/" className="inline-flex items-center gap-2.5 font-head text-lg font-bold tracking-tight text-ink no-underline">
            <BrandMark /> Advantage Provider Desk
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-lg px-5 pt-10 sm:pt-16">
        <div className="sheet p-6 sm:p-8">
          <h1>{title}</h1>
          {children}
        </div>
      </main>
    </>
  );
}
