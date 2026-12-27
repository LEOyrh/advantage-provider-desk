// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState } from "react";

type Kind = "empty" | "read" | "checked" | "reviewed" | "problem" | "none";

/** One mark in the item table. It is animated only if it changes while the page is open. */
export function Mark({ kind, text, says }: { kind: Kind; text?: string; says: string }) {
  const [first] = useState(kind);
  if (kind === "none") return <span className="sr-only">{says}</span>;
  return (
    <span data-help={says}>
      <span aria-hidden key={kind} className={`mark mark-${kind} ${kind !== first ? "mark-new" : ""}`}>
        {text}
      </span>
      <span className="sr-only">{says}</span>
    </span>
  );
}
