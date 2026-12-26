// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import Link from "@/components/link";

/** In place of any page that fails, such as when the database does not answer. It cannot know whether the last click was saved. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-5 pt-10 sm:pt-16">
      <Link href="/" className="text-lg font-bold text-ink no-underline">
        Advantage Provider Desk
      </Link>
      <div className="sheet mt-5 p-6 sm:p-8">
        <h1>Something went wrong</h1>
        <p className="mt-3">This page cannot be shown right now. If you were saving something, check whether it was saved before you do it again.</p>
        <button onClick={retry} className="btn mt-5">
          Load the page again
        </button>
      </div>
    </main>
  );
}
