// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { PlainPage } from "@/components/plain-page";

/**
 * Replaces any page that fails, for example when the database is down. It can't tell whether the last action was saved.
 */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <PlainPage title="Something went wrong">
      <p className="mt-3">This page cannot be shown right now. If you were saving something, check whether it was saved before you do it again.</p>
      <button onClick={retry} className="btn mt-5">
        Load the page again
      </button>
    </PlainPage>
  );
}
