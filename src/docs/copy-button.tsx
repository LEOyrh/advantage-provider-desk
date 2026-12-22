// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [said, setSaid] = useState("Copy");
  const copy = async () => {
    await navigator.clipboard.writeText(text).then(
      () => setSaid("Copied"),
      () => setSaid("Could not copy"),
    );
    setTimeout(() => setSaid("Copy"), 2000);
  };
  return (
    <button type="button" onClick={copy} className="doc-copy" aria-live="polite">
      {said}
    </button>
  );
}
