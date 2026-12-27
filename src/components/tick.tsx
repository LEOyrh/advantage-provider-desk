// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** Marks a form field as filled in correctly. It doesn't mean verified, because only a source can verify a value. */
export function Tick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className}>
      <path d="M2.5 8.6 6.3 12.4 13.5 4.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
