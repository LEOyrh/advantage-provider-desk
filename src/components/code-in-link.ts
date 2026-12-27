// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useSyncExternalStore } from "react";

/**
 * The code from an emailed link. It is in the part of the address after the #, which browsers don't send to the server,
 * so it never appears in request logs. Null until the page runs in a browser.
 */
export function useCodeInLink(): string | null {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("hashchange", changed);
      return () => window.removeEventListener("hashchange", changed);
    },
    () => window.location.hash.slice(1),
    () => null,
  );
}
