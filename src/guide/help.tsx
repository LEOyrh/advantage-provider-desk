// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { termAt, termsIn } from "./glossary";

/**
 * Explanations on hover, for every page. They appear on elements with a `data-help` attribute and on trade terms in any
 * text. Keyboard users see them when an element with `data-help` has the focus, and touch users when they tap. Escape
 * closes them. This also works during the tour.
 */
interface Shown {
  /** Identifies the element, or the word and its position in a text. */
  of: string;
  name: string | null;
  says: string;
  box: { left: number; top: number; bottom: number };
}

const REST = 350;
const NEXT = 90;
const LEAVE = 160;
const WIDTH = 352;
const NO_TERMS = "pre, code, textarea, input, select, [data-no-terms], .driver-popover, [role=tooltip]";
const DOES_SOMETHING = "a, button, input, select, textarea, label, summary";

let numbered = 0;
const numbers = new WeakMap<Node, number>();
const numberOf = (node: Node) => numbers.get(node) ?? (numbers.set(node, ++numbered), numbered);

/** The text and position under the pointer. Browsers offer this under two different names. */
function textAt(x: number, y: number): { node: Text; offset: number } | null {
  const old = document as unknown as { caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const spot = document.caretPositionFromPoint?.(x, y);
  const [node, offset] = spot ? [spot.offsetNode, spot.offset] : ((range) => [range?.startContainer, range?.startOffset ?? 0] as const)(old.caretRangeFromPoint?.(x, y));
  return node instanceof Text ? { node, offset } : null;
}

const isIn = (box: DOMRect, x: number, y: number) => x >= box.left - 1 && x <= box.right + 1 && y >= box.top - 1 && y <= box.bottom + 1;

function helpOn(element: Element): Shown | null {
  const says = element.getAttribute("data-help");
  if (!says) return null;
  const { left, top, bottom } = element.getBoundingClientRect();
  return { of: `element ${numberOf(element)}`, name: null, says, box: { left, top, bottom } };
}

function helpAt(target: EventTarget | null, x: number, y: number): Shown | null {
  if (!(target instanceof Element)) return null;
  const marked = target.closest("[data-help]");
  if (marked) return helpOn(marked);
  if (target.closest(NO_TERMS)) return null;
  const at = textAt(x, y);
  const spot = at && termAt(at.node.data, at.offset);
  if (!at || !spot) return null;
  const range = document.createRange();
  range.setStart(at.node, spot.start);
  range.setEnd(at.node, spot.end);
  // The browser returns the nearest text even if the pointer is next to it, so check that the pointer is on the word.
  const box = [...range.getClientRects()].find((one) => isIn(one, x, y));
  return box ? { of: `word ${numberOf(at.node)} ${spot.start}`, name: spot.term.name, says: spot.term.says, box: { left: box.left, top: box.top, bottom: box.bottom } } : null;
}

/**
 * During the tour, an overlay covers the page and receives all pointer events. This finds the element below it by its
 * position.
 */
function helpUnder(x: number, y: number): Shown | null {
  const here = (boxes: DOMRectList) => [...boxes].find((box) => isIn(box, x, y));
  const marked = [...document.querySelectorAll("[data-help]")].filter((one) => one.checkVisibility() && here(one.getClientRects())).at(-1);
  if (marked) return helpOn(marked);
  for (const range of ("highlights" in CSS && CSS.highlights.get("term")) || []) {
    const box = here((range as Range).getClientRects());
    const { startContainer: node, startOffset: start } = range;
    // A word in a collapsed section still has a position, so check that it is visible.
    const term = box && node instanceof Text && node.parentElement?.checkVisibility() && termAt(node.data, start)?.term;
    if (term) return { of: `word ${numberOf(node)} ${start}`, name: term.name, says: term.says, box: { left: box.left, top: box.top, bottom: box.bottom } };
  }
  return null;
}

/**
 * Underlines the first mention of each term with the CSS highlight API, which leaves the page's elements unchanged.
 * Browsers without that API show no underline.
 */
function underline(root: Element) {
  const met = new Set<string>();
  const ranges: Range[] = [];
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    if (node.data.trim().length < 2 || node.parentElement?.closest(`${NO_TERMS}, h1, h2, h3, ${DOES_SOMETHING}, .sr-only, .quoted`)) continue;
    for (const { start, end, term } of termsIn(node.data)) {
      // Two-letter credentials after a name, such as MD, are explained but not underlined.
      if (end - start === 2 || met.has(term.name)) continue;
      met.add(term.name);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      ranges.push(range);
    }
  }
  CSS.highlights.set("term", new Highlight(...ranges));
}

export function Help() {
  const path = usePathname();
  const [shown, setShown] = useState<Shown | null>(null);
  const [page, setPage] = useState(path);
  const now = useRef<Shown | null>(null);
  // Close the explanation when the page changes, because its element is gone.
  if (page !== path) {
    setPage(path);
    setShown(null);
  }

  useEffect(() => {
    now.current = shown;
    const element = shown && document.querySelector(":focus-visible[data-help]");
    element?.setAttribute("aria-describedby", "help");
    return () => element?.removeAttribute("aria-describedby");
  }, [shown]);

  useEffect(() => {
    let timer = 0;
    let waiting: string | null = null;
    const later = (what: Shown | null, wait: number) => {
      const of = what?.of ?? "nothing";
      if (waiting === of) return;
      window.clearTimeout(timer);
      waiting = null;
      if (of === (now.current?.of ?? "nothing")) return;
      waiting = of;
      timer = window.setTimeout(() => ((waiting = null), setShown(what)), wait);
    };
    const stop = () => {
      window.clearTimeout(timer);
      waiting = null;
      setShown(null);
    };
    const find = (target: Element | null, x: number, y: number) => {
      const covered = document.body.classList.contains("driver-active") && !target?.closest(".driver-active-element, .driver-popover");
      return covered ? helpUnder(x, y) : helpAt(target, x, y);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      // Keep the explanation open while the pointer is on it, so its text can be read and copied.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[role=tooltip]")) return later(now.current, 0);
      const what = find(target, event.clientX, event.clientY);
      later(what, what ? (now.current ? NEXT : REST) : LEAVE);
    };
    const tap = (event: MouseEvent) => {
      const touch = (event as PointerEvent).pointerType === "touch";
      const target = event.target instanceof Element ? event.target : null;
      if (!touch || target?.closest(DOES_SOMETHING)) return stop();
      const what = find(target, event.clientX, event.clientY);
      setShown(what?.of === now.current?.of ? null : what);
    };
    const focus = (event: FocusEvent) => {
      const target = event.target instanceof Element && event.target.matches(":focus-visible") ? event.target.closest("[data-help]") : null;
      if (target) setShown(helpOn(target));
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !now.current) return;
      // The first press closes the explanation, and the next one closes the tour.
      event.preventDefault();
      stop();
    };
    const options = { passive: true } as const;
    document.addEventListener("pointermove", move, options);
    // The tour stops clicks on its overlay from reaching the page, so this listener runs first, in the capture phase.
    window.addEventListener("click", tap, { passive: true, capture: true });
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", stop);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", stop, { passive: true, capture: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      window.removeEventListener("click", tap, { capture: true });
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", stop);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", stop, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!("highlights" in CSS)) return;
    let timer = 0;
    const draw = () => document.querySelector("main") && underline(document.querySelector("main")!);
    const soon = () => (window.clearTimeout(timer), (timer = window.setTimeout(draw, 150)));
    soon();
    const watch = new MutationObserver(soon);
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => (window.clearTimeout(timer), watch.disconnect(), void CSS.highlights.delete("term"));
  }, []);

  if (!shown) return null;
  const { left, top, bottom } = shown.box;
  const below = bottom + 150 < window.innerHeight || top < 150;
  return (
    <div
      id="help"
      role="tooltip"
      style={{ left: Math.max(12, Math.min(left, document.documentElement.clientWidth - WIDTH - 12)), maxWidth: `min(${WIDTH}px, calc(100vw - 24px))`, ...(below ? { top: bottom + 8 } : { bottom: window.innerHeight - top + 8 }) }}
      className="help fixed z-50 rounded-lg bg-night px-3.5 py-2.5 text-[0.9375rem] leading-snug text-white shadow-lg"
    >
      {shown.name && <strong className="block">{shown.name}</strong>}
      {shown.says}
    </div>
  );
}
