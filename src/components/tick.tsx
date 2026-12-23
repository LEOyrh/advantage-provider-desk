// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** This box is filled in the way it should be. It is not a check mark on the evidence: only a source can give one of those. */
export function Tick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className}>
      <path d="M2.5 8.6 6.3 12.4 13.5 4.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
