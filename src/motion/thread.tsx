// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { curves, type Curve, type Place } from "./path";
import { playInView } from "./play";

/**
 * Connects the elements marked with `data-knot` with one line, in the order they have on the page, as long as they are
 * next to each other. The line is drawn once when it scrolls into view, and each element moves slightly when the line
 * reaches it.
 */
export function Thread({ className = "", children }: { className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const shade = useId();
  const [drawing, setDrawing] = useState<{ width: number; height: number; lines: Curve[] } | null>(null);

  // The line follows the layout, so it is measured again whenever the size changes.
  useEffect(() => {
    const box = root.current!;
    const measure = () => {
      const outer = box.getBoundingClientRect();
      const places = [...box.querySelectorAll("[data-knot]")].map((knot): Place => {
        const { left, top, right, bottom } = knot.getBoundingClientRect();
        return { left: left - outer.left, top: top - outer.top, right: right - outer.left, bottom: bottom - outer.top };
      });
      setDrawing({ width: outer.width, height: outer.height, lines: curves(places) });
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, []);

  const ready = drawing !== null;
  useEffect(() => {
    if (!ready) return;
    const box = root.current!;
    return playInView(box, ({ createTimeline, createDrawable }) => {
      const knots = box.querySelectorAll("[data-knot]");
      const steps = createTimeline({ defaults: { ease: "inOut(2)" } });
      box.querySelectorAll<SVGPathElement>(".thread-line").forEach((line, i) => {
        steps
          .add(createDrawable(line), { draw: ["0 0", "0 1"], duration: 480 }, i * 440)
          .add(knots[Number(line.dataset.to)], { scale: [1, 1.16, 1], duration: 420, ease: "out(3)" }, i * 440 + 400);
      });
    });
  }, [ready]);

  return (
    <div ref={root} className={`thread ${className}`}>
      {drawing && (
        <svg aria-hidden viewBox={`0 0 ${drawing.width} ${drawing.height}`} width={drawing.width} height={drawing.height}>
          {/* In pixels of the whole drawing, because a gradient that follows a line's own box disappears on a straight line. */}
          <linearGradient id={shade} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={drawing.width} y2="0">
            <stop offset="0.15" className="thread-from" />
            <stop offset="1" className="thread-to" />
          </linearGradient>
          {drawing.lines.map(({ to, path }) => (
            <path key={to} d={path} data-to={to} className="thread-line" stroke={`url(#${shade})`} />
          ))}
        </svg>
      )}
      {children}
    </div>
  );
}
