// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { rank, type Found } from "./rank";
import type { Section } from "./read";

/** Searches every section of the docs. The index is fetched once, when the search is first opened. */
export function Search() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [sections, setSections] = useState<Section[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState("");
  const [at, setAt] = useState(0);
  const found = useMemo<Found[]>(() => (sections ? rank(sections, words) : []), [sections, words]);

  const open = () => {
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.select();
    if (sections) return;
    setFailed(false);
    fetch("/docs/search.json")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then(setSections, () => setFailed(true));
  };

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const typing = (event.target as HTMLElement).closest("input, textarea, select");
      const wants = (event.key === "k" && (event.ctrlKey || event.metaKey)) || (event.key === "/" && !typing);
      if (!wants) return;
      event.preventDefault();
      document.getElementById("open-search")?.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setAt((i) => Math.max(0, Math.min(found.length - 1, i + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Escape") {
      event.preventDefault(); // otherwise the browser only clears the field
      dialog.current?.close();
    } else if (event.key === "Enter" && found[at]) {
      event.preventDefault();
      go(found[at].href);
    }
  };

  return (
    <>
      <button id="open-search" type="button" onClick={open} className="field flex w-full items-center justify-between text-left text-soft sm:w-64">
        Search the docs <kbd className="font-sans text-sm">Ctrl K</kbd>
      </button>
      <dialog ref={dialog} aria-label="Search the docs" className="doc-search bar-menu" onClick={(event) => event.target === dialog.current && dialog.current.close()}>
        <div className="p-4">
          <input
            autoFocus
            type="search"
            role="combobox"
            aria-expanded={found.length > 0}
            aria-controls="search-results"
            aria-activedescendant={found[at] ? `result-${at}` : undefined}
            aria-label="Search the docs"
            placeholder="Try: fingerprint, committee, Data Bank"
            className="field text-lg"
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
              setAt(0);
            }}
            onKeyDown={onKeyDown}
          />
          <p role="status" className="mt-2 text-sm text-soft">
            {failed ? "Search did not load. Close this and try again." : words.trim() === "" ? "Every page and section." : !sections ? "Loading." : found.length === 0 ? "No results. Try another word." : `${found.length} found.`}
          </p>
        </div>
        <ul id="search-results" role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto border-t border-line">
          {found.map((result, i) => (
            <li key={result.href} id={`result-${i}`} role="option" aria-selected={i === at} className={`cursor-pointer border-l-4 px-4 py-2.5 ${i === at ? "border-teal bg-ground" : "border-transparent"}`} onMouseMove={() => setAt(i)} onClick={() => go(result.href)}>
              <span className="block font-semibold">{result.heading}</span>
              {result.page !== result.heading && <span className="block text-sm text-soft">{result.page}</span>}
              <span className="block text-sm">{result.excerpt}</span>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
