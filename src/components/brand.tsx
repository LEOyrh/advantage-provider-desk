// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** The sign of the app: the three steps of an item, connected, and the last one ends in a check mark. */
export function BrandMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={`shrink-0 ${className}`}>
      <path d="M6 10.5C10.5 10.5 9.5 21.5 14.5 21.5S21 9.5 27 7.5" fill="none" stroke="#00b4b3" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="6" cy="10.5" r="3.6" fill="#ffffff" />
      <circle cx="14.5" cy="21.5" r="3.6" fill="#5fe0dc" />
      <circle cx="26.5" cy="7.7" r="3.6" fill="#d3aaea" />
    </svg>
  );
}
