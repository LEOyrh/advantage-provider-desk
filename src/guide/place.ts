// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useMemo, useSyncExternalStore } from "react";

/** How far somebody is on the tour. This browser tab remembers it, so a page can be loaded again in the middle. */
export interface Place {
  stop: number;
  /** False after they closed it. They can go on from the same stop. */
  open: boolean;
  /** Who they were before the tour. */
  before?: string;
  /** The page and the person they had when they pressed the last button. Until that changes, the next page is on its way. */
  leaving?: string;
}

const KEY = "desk-tour";
/** Once somebody has seen the welcome, or turned it down, it does not come up by itself any more. */
const SEEN = "desk-tour-seen";
const listeners = new Set<() => void>();

/** A browser can refuse to store anything. Then there is no tour, and everything else works. */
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
