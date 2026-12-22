// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useSyncExternalStore } from "react";

/**
 * The code in a link we sent. It sits after the # in the address, which a browser does not send by itself, so it never
 * lands in a request log. Null until the page is up in a browser.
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
