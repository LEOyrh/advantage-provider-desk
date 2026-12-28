// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useState } from "react";

/** A button that returns to the top of a long page. Its ring shows how much of the page is above. */
export function ToTop() {
  const [far, setFar] = useState(false);
  useEffect(() => {
    const look = () => setFar(window.scrollY > window.innerHeight * 0.9);
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  if (!far) return null;
  return (
    <button
      type="button"
      aria-label="Back to top"
      className="to-top"
      onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
    >
      <svg viewBox="0 0 48 48" aria-hidden>
        <circle cx="24" cy="24" r="21" className="to-top-track" />
        <circle cx="24" cy="24" r="21" pathLength="1" className="to-top-ring" />
        <path d="M16.5 27 24 19.5 31.5 27" className="to-top-arrow" />
      </svg>
    </button>
  );
}
