// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState } from "react";

type Kind = "empty" | "read" | "checked" | "reviewed" | "problem" | "none";

/** One mark on a line of the file. It presses in when it appears while you are looking, and stays still otherwise. */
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
