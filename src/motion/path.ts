// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.

/** The place of an element inside the drawing, in pixels. */
export interface Place {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The space between an element and the line that starts or ends there. */
const GAP = 8;

const round = (value: number) => Math.round(value * 10) / 10;

/** A curve that ends at the element with this number. */
export interface Curve {
  to: number;
  path: string;
}

/**
 * The curves from each element to the next one, from the right side of the first to the left side of the second. On a
 * narrow screen the elements are below each other. A line between those would cross their text, so they get none.
 */
export function curves(places: Place[]): Curve[] {
  return places.slice(1).flatMap((next, i) => {
    const [from, to] = [places[i].right + GAP, next.left - GAP];
    if (to < from) return [];
    const [start, end] = [places[i], next].map(({ top, bottom }) => round((top + bottom) / 2));
    const half = round((from + to) / 2);
    return [{ to: i + 1, path: `M ${round(from)} ${start} C ${half} ${start}, ${half} ${end}, ${round(to)} ${end}` }];
  });
}
