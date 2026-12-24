// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { driver } from "driver.js";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";
import { showStop } from "@/app/actions";
import { ROLE_NAMES } from "@/domain/describe";
import type { Person } from "@/domain/types";
import { goTo, isNew, usePlace } from "./place";
import { STOPS } from "./stops";
import { BUTTON_HELP } from "./texts";
import "driver.js/dist/driver.css";
import "./guide.css";

/**
 * Takes people from page to page, as one person after the other, and points at what matters. `driver.js` greys out the
 * page and places the words. Which page, and as whom, is decided here.
 */
export function Guide({ person, people }: { person: Person; people: Person[] }) {
  const path = usePathname();
  const search = useSearchParams();
  const place = usePlace();
  const [moving, move] = useTransition();

  const at = place?.stop ?? 0;
  const stop = place ? STOPS[at] : undefined;
  const [page, line] = stop ? stop.page.split("?line=") : [];
  const here = stop !== undefined && page === path && (stop.as ?? person.id) === person.id && (line === undefined || decodeURIComponent(line) === search.get("line"));
  const open = place?.open === true && here && !moving;

  const go = (next: number) => {
    goTo({ stop: next, open: true });
    move(() => showStop(next));
  };

  // The first time somebody is here, the welcome comes up by itself.
  useEffect(() => {
    if (path === "/overview" && isNew()) goTo({ stop: 0, open: true });
  }, [path]);

  useEffect(() => {
    if (!open) return;
    let leaving = false;
    const close = () => goTo(at === 0 ? null : { stop: at, open: false });
    const tour = driver({
      steps: STOPS.map((one, i) => ({
        element: one.at ? `[data-guide="${one.at}"]` : undefined,
        popover: { title: one.title, description: `${who(people, one.as)}<p>${one.words}</p>`, progressText: `${i} of ${STOPS.length - 1}`, showProgress: i > 0 },
      })),
      popoverClass: "guide",
      overlayColor: "#17233a",
      overlayOpacity: 0.6,
      stagePadding: 6,
      stageRadius: 4,
      animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      duration: 250,
      waitForElement: 3000,
      overlayClickBehavior: "none",
      nextBtnText: at === 0 ? "Take the tour" : "Next",
      prevBtnText: at === 0 ? "Skip the tour" : "Back",
      doneBtnText: "Finish",
      closeBtnLabel: "Close the tour",
      onNextClick: () => (at + 1 < STOPS.length ? go(at + 1) : goTo(null)),
      onPrevClick: () => (at === 0 ? goTo(null) : go(at - 1)),
      onPopoverRender: ({ previousButton }) => {
        // On the first stop there is nothing to go back to, and the library switches the button off. Here it says no.
        previousButton.disabled = false;
        previousButton.classList.remove("driver-popover-btn-disabled");
      },
      onDestroyed: () => {
        if (!leaving) close();
      },
    });
    tour.drive(at);
    return () => {
      leaving = true;
      tour.destroy();
    };
    // `go` and `people` are made again on each render and mean the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, at]);

  if (!place || open) return null;
  return (
    <div role="region" aria-label="Tour" className="fixed bottom-4 left-4 z-30 flex items-center gap-3 rounded-md bg-ink px-4 py-2.5 text-paper shadow-lg">
      <span role="status">{moving ? "One moment" : `Tour, ${at} of ${STOPS.length - 1}`}</span>
      {!moving && (
        <>
          <button type="button" onClick={() => go(at)} className="font-bold underline underline-offset-4">
            Continue
          </button>
          <button type="button" onClick={() => goTo(null)} className="underline underline-offset-4">
            End tour
          </button>
        </>
      )}
    </div>
  );
}

/** Whose page this is, above the words. */
function who(people: Person[], id: string | null): string {
  const person = people.find((p) => p.id === id);
  return person ? `<p class="guide-who">You are viewing this page as <strong>${person.name}</strong>, ${ROLE_NAMES[person.role].toLowerCase()}</p>` : "";
}

/** Starts the tour from the beginning, wherever somebody is. */
export function StartGuide({ className }: { className: string }) {
  const [moving, move] = useTransition();
  return (
    <button
      type="button"
      disabled={moving}
      data-help={BUTTON_HELP.tour}
      className={className}
      onClick={() => {
        goTo({ stop: 1, open: true });
        move(() => showStop(1));
      }}
    >
      Take the tour
    </button>
  );
}
