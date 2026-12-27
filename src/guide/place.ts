// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useMemo, useSyncExternalStore } from "react";

/** The visitor's progress on the tour. It is stored for this browser tab, so reloading a page doesn't lose it. */
export interface Place {
  stop: number;
  /** False after the visitor closed the tour. They can continue from the same stop. */
  open: boolean;
  /** The person the visitor was before the tour. */
  before?: string;
  /**
   * The page and person when the visitor last pressed a button. While they are unchanged, the next page is still
   * loading.
   */
  leaving?: string;
}

const KEY = "desk-tour";
/** Set after the visitor has seen or skipped the welcome, so it doesn't open automatically again. */
const SEEN = "desk-tour-seen";
const listeners = new Set<() => void>();

/** Browsers can block storage. The tour is then unavailable, and the rest of the app still works. */
const attempt = <T,>(what: () => T): T | null => {
  try {
    return what();
  } catch {
    return null;
  }
};
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
const stored = () => attempt(() => sessionStorage.getItem(KEY));

export function usePlace(): Place | null {
  const text = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => (text ? attempt(() => JSON.parse(text) as Place) : null), [text]);
}

export function goTo(place: Place | null): void {
  attempt(() => (place ? sessionStorage.setItem(KEY, JSON.stringify(place)) : sessionStorage.removeItem(KEY)));
  attempt(() => localStorage.setItem(SEEN, "yes"));
  for (const tell of listeners) tell();
}

export const isNew = () => attempt(() => localStorage.getItem(SEEN) === null) ?? false;
