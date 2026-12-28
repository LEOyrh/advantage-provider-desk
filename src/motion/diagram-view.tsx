// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import { playInView } from "./play";

/** The boxes and lines that belong to one box of a diagram: its own lines, and the boxes at their other ends. */
export function connectedTo(id: string, lines: { from: string; to: string }[]): Set<string> {
  return new Set([id, ...lines.filter(({ from, to }) => from === id || to === id).flatMap(({ from, to }) => [from, to])]);
}

/**
 * A diagram of the docs. Its lines are drawn when it scrolls into view. Pointing at a box highlights the boxes it is
 * connected to, which makes one path easy to follow in a large diagram.
 */
export function DiagramView({ says, width, svg }: { says: string | undefined; width: string; svg: string }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const figure = root.current!;
    return playInView(figure, ({ animate, stagger }) => {
      const lines = [...figure.querySelectorAll<SVGPolylineElement>(".edge")];
      if (lines.length === 0) return;
      // Each line is one dash as long as itself, which moves into place. Afterwards that dash is removed again, so a
      // dashed line gets its own dashes back.
      const finish = () =>
        lines.forEach((line) => {
          line.removeAttribute("pathLength");
          line.style.removeProperty("stroke-dasharray");
          line.style.removeProperty("stroke-dashoffset");
        });
      lines.forEach((line) => {
        line.setAttribute("pathLength", "1");
        line.style.strokeDasharray = "1";
      });
      animate(lines, { strokeDashoffset: [1, 0], duration: 520, ease: "inOut(2)", delay: stagger(Math.min(110, 1400 / lines.length)), onComplete: finish });
      return finish;
    });
  }, [svg]);

  const point = (event: PointerEvent) => {
    const figure = root.current!;
    const id = (event.target as Element).closest?.(".node")?.getAttribute("data-id") ?? null;
    if (id === (figure.dataset.at ?? null)) return;
    if (id === null) delete figure.dataset.at;
    else figure.dataset.at = id;
    const ends = (line: Element) => ({ from: line.getAttribute("data-from") ?? "", to: line.getAttribute("data-to") ?? "" });
    const near = id === null ? null : connectedTo(id, [...figure.querySelectorAll(".edge")].map(ends));
    figure.querySelectorAll(".node").forEach((box) => box.classList.toggle("near", near?.has(box.getAttribute("data-id") ?? "") ?? false));
    figure.querySelectorAll(".edge, .edge-label").forEach((line) => line.classList.toggle("near", id !== null && Object.values(ends(line)).includes(id)));
  };

  return (
    <figure
      ref={root}
      className="doc-diagram"
      role="img"
      aria-label={says}
      tabIndex={0}
      style={{ "--drawn": `${width}px` } as CSSProperties}
      onPointerMove={point}
      onPointerLeave={point}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
