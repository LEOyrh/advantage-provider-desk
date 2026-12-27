// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { driver } from "driver.js";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";
import { leaveTour, showStop } from "@/app/actions";
import { ROLE_NAMES } from "@/domain/labels";
import type { Person } from "@/domain/types";
import { goTo, isNew, usePlace, type Place } from "./place";
import { STOPS } from "./stops";
import { BUTTON_HELP } from "./texts";
import "driver.js/dist/driver.css";
import "./guide.css";

/**
 * The guided tour. It moves through the pages as different people and highlights one element at each stop. This
 * component chooses the page and the person, and `driver.js` dims the page and places the text.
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
  const now = `${path} ${person.id}`;

  const go = (next: number) => {
    goTo({ stop: next, open: true, before: whoBefore(place, person), leaving: now });
    move(() => showStop(next));
  };
  const end = () => {
    const before = whoBefore(place, person);
    goTo(null);
    if (before !== person.id) move(() => leaveTour(before));
  };

  // The visitor opened another page or switched to another person. The tour pauses, or ends if this was the first or
  // last stop.
  const left = place?.open === true && !here && !moving && place.leaving !== now;
  useEffect(() => {
    if (!left) return;
    const wait = setTimeout(() => goTo(at === 0 || at === STOPS.length - 1 ? null : { ...place!, open: false }), 300);
    return () => clearTimeout(wait);
  }, [left, at, place]);

  // The new page has opened. If the visitor now returns to the page before it, they have left the tour.
  useEffect(() => {
    if (open && place?.leaving) goTo({ ...place, leaving: undefined });
  }, [open, place]);

  // Show the welcome automatically on the first visit.
  useEffect(() => {
    if (path === "/overview" && isNew()) goTo({ stop: 0, open: true });
  }, [path]);

  useEffect(() => {
    if (!open) return;
    let leaving = false;
    const close = () => (at === 0 ? end() : goTo({ ...place, stop: at, open: false }));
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
      onNextClick: () => (at + 1 < STOPS.length ? go(at + 1) : end()),
      onPrevClick: () => (at === 0 ? end() : go(at - 1)),
      onPopoverRender: ({ previousButton }) => {
        // The library disables the back button on the first stop. Here that button skips the tour, so enable it again.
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
    // `go`, `end`, `place` and `people` are made again on each render and mean the same.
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
          <button type="button" onClick={end} className="underline underline-offset-4">
            End tour
          </button>
        </>
      )}
    </div>
  );
}

/**
 * The person to switch back to after the tour. If the visitor has switched to another person since then, that choice is
 * kept.
 */
const whoBefore = (place: Place | null, person: Person) => (place?.before && (STOPS[place.stop]?.as ?? person.id) === person.id ? place.before : person.id);

/** The line above the text that says whose page this is. */
function who(people: Person[], id: string | null): string {
  const person = people.find((p) => p.id === id);
  return person ? `<p class="guide-who">You are viewing this page as <strong>${person.name}</strong>, ${ROLE_NAMES[person.role].toLowerCase()}</p>` : "";
}

/** Starts the tour from the beginning, on any page. */
export function StartGuide({ person, className }: { person: Person; className: string }) {
  const path = usePathname();
  const place = usePlace();
  const [moving, move] = useTransition();
  return (
    <button
      type="button"
      disabled={moving}
      data-help={BUTTON_HELP.tour}
      className={className}
      onClick={() => {
        goTo({ stop: 1, open: true, before: whoBefore(place, person), leaving: `${path} ${person.id}` });
        move(() => showStop(1));
      }}
    >
      Take the tour
    </button>
  );
}
