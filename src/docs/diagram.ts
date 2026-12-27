// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { renderMermaidSVG } from "beautiful-mermaid";

type Point = [x: number, y: number];
type Box = { from: Point; to: Point };
type Node = Box & { id: string; flat: boolean };
type Label = Box & { of: string; moved: Point };
type Line = { of: string; ends: [from: string, to: string]; points: Point[] };
type Drawing = { nodes: Node[]; labels: Label[]; lines: Line[] };

/** Sideways steps shorter than this many pixels look like drawing errors, so they are removed. */
export const SMALL_STEP = 24;
/** The minimum distance between parallel lines, and between a line and the corner of a box. */
const APART = 8;
/** How far above a box to move a line that runs along its top edge. The first distance is preferred. */
const ABOVE = [12, 4];
/** How far the curved top and bottom of a database symbol extend beyond its rectangle. */
const ROUND = 7;

const LINE = /(<polyline class="edge" [^>]*points=")([^"]+)"/g;
const LABEL = /<g class="edge-label"[^>]*?(?: transform="translate\(([^ ]+) ([^)]+)\)")?>(?=\s*<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)")/g;
const NODE = /<g class="node"[^>]*>\s*<(rect|polygon|circle) [^>]*>/g;

/**
 * Draws a Mermaid diagram as SVG. The comment with its description is removed here, because the page passes it to
 * screen readers.
 */
export function drawDiagram(text: string): string {
  const svg = renderMermaidSVG(text.replace(/^\s*%%.*\n/gm, ""), {
    bg: "#ffffff", fg: "#17233a", line: "#646b74", accent: "#17233a", muted: "#4b5667", surface: "#f3f6f8", border: "#8592a1",
    transparent: true, padding: 8,
  })
    .replace(/@import[^;]*;[^;]*;[^;]*;[^;]*;/, "") // would load a font from another site
    .replace(/font-family:[^;]*;/, "font-family: var(--font-sans);");
  return tidyLines(svg);
}

/**
 * Corrects lines that the library draws back over themselves, along the top edge of a box, or with a small sideways
 * step.
 */
export function tidyLines(svg: string): string {
  const drawing = readDrawing(svg);
  // The library sometimes returns infinite coordinates. Those drawings are left unchanged, because nothing can be
  // measured in them.
  const places = [...drawing.lines.flatMap((line) => line.points), ...[...drawing.nodes, ...drawing.labels].flatMap((box) => [box.from, box.to])];
  if (!places.flat().every(Number.isFinite)) return svg;
  for (const line of drawing.lines) line.points = withoutDetours(line.points);
  for (const line of drawing.lines) liftOffBoxes(line, drawing);
  for (const line of drawing.lines) straighten(line, drawing);
  let line = 0, label = 0;
  return svg
    .replace(LINE, (_, tag) => `${tag}${drawing.lines[line++].points.map((point) => point.join(",")).join(" ")}"`)
    .replace(LABEL, (tag: string) => {
      const { moved } = drawing.labels[label++];
      return moved[0] || moved[1] ? tag.replace(/>$/, ` transform="translate(${moved.join(" ")})">`) : tag;
    });
}

export function readDrawing(svg: string): Drawing {
  const attribute = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
  const pointsOf = (list: string) => list.trim().split(/\s+/).map((point) => point.split(",").map(Number) as Point);
  const boxAt = ([x, y, width, height]: number[]): Box => ({ from: [x, y], to: [x + width, y + height] });
  const name = (tag: string) => ["data-from", "data-to", "data-label"].map((one) => attribute(tag, one)).join("|");
  return {
    lines: [...svg.matchAll(LINE)].map(([, tag, points]) => ({ of: name(tag), ends: [attribute(tag, "data-from"), attribute(tag, "data-to")], points: pointsOf(points) })),
    labels: [...svg.matchAll(LABEL)].map(([tag, right, down, x, y, ...size]) =>
      ({ of: name(tag), moved: [0, 0], ...boxAt([Number(x) + Number(right ?? 0), Number(y) + Number(down ?? 0), ...size.map(Number)]) })),
    nodes: [...svg.matchAll(NODE)].map(([tag, shape]) => {
      const number = (key: string) => Number(attribute(tag, key));
      const known = { id: attribute(tag, "data-id"), flat: ["rectangle", "rounded"].includes(attribute(tag, "data-shape")) };
      const round = attribute(tag, "data-shape") === "cylinder" ? ROUND : 0;
      if (shape === "rect") return { ...known, ...boxAt([number("x"), number("y") - round, number("width"), number("height") + 2 * round]) };
      if (shape === "circle") return { ...known, ...boxAt([number("cx") - number("r"), number("cy") - number("r"), 2 * number("r"), 2 * number("r")]) };
      const [x, y] = [0, 1].map((axis) => pointsOf(attribute(tag, "points")).map((point) => point[axis]));
      return { ...known, from: [Math.min(...x), Math.min(...y)], to: [Math.max(...x), Math.max(...y)] };
    }),
  };
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Removes points that lie on a straight line between their neighbors, or beyond them. */
function withoutDetours(line: Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of line) {
    while (kept.length > 1 && [0, 1].some((axis) => near(kept.at(-1)![axis], point[axis]) && near(kept.at(-2)![axis], point[axis]))) kept.pop();
    if (kept.length === 0 || !near(kept.at(-1)![0], point[0]) || !near(kept.at(-1)![1], point[1])) kept.push([...point]);
  }
  return kept;
}

/**
 * Moves each segment that runs along the top edge of a box slightly higher, to the distance with the fewest collisions.
 */
function liftOffBoxes(line: Line, drawing: Drawing): void {
  const alongTop = (p: Point, q: Point) => near(p[1], q[1]) && drawing.nodes.some((node) =>
    Math.abs(node.from[1] - p[1]) < 1 && Math.min(p[0], q[0]) < node.to[0] - 1 && Math.max(p[0], q[0]) > node.from[0] + 1);
  for (let i = 1; i < line.points.length; i++) {
    const { points } = line;
    const [p, q] = [points[i - 1], points[i]];
    if (!alongTop(p, q)) continue;
    const ways = ABOVE.map((by): Point[] => [
      ...points.slice(0, i === 1 ? 1 : i - 1), [p[0], p[1] - by], [q[0], q[1] - by], ...points.slice(i === points.length - 1 ? i : i + 1),
    ]);
    const met = ways.map((way) => inTheWay(Object.assign(line, { points: way }), undefined, drawing));
    line.points = ways[met.indexOf(Math.min(...met))];
  }
}

/**
 * Removes small steps one at a time. A step stays if removing it would make the line or its label collide with
 * something else.
 */
function straighten(line: Line, drawing: Drawing): void {
  const label = drawing.labels.find((one) => one.of === line.of);
  const [from, to] = line.ends.map((id) => drawing.nodes.find((node) => node.id === id));
  for (let i = 1; i + 2 < line.points.length; i++) {
    const [a, b, c, d] = line.points.slice(i - 1, i + 3);
    const across = Math.abs(b[0] - c[0]) > Math.abs(b[1] - c[1]) ? 0 : 1;
    if (Math.abs(b[across] - c[across]) >= SMALL_STEP) continue;
    // Either the segment before the step or the one after it can move. An endpoint can only slide along the side of its
    // box, and it stays in place if another line ends there too.
    const joined = (end: Point) => drawing.lines.some((one) => one !== line && [one.points[0], one.points.at(-1)!].some((other) => near(other[0], end[0]) && near(other[1], end[1])));
    const fits = (node: Node | undefined, end: Point, place: number) => !!node?.flat && !joined(end) && place >= node.from[across] + APART && place <= node.to[across] - APART;
    const length = ([p, q]: Point[]) => Math.abs(p[1 - across] - q[1 - across]);
    const moves = [
      { part: [a, b], place: c[across], can: i > 1 || fits(from, a, c[across]) },
      { part: [c, d], place: b[across], can: i + 3 < line.points.length || fits(to, d, b[across]) },
    ].filter(({ can }) => can).sort((one, other) => length(one.part) - length(other.part));
    const before = { points: line.points, label: label && { ...label }, trouble: inTheWay(line, label, drawing) };
    const done = moves.some(({ part, place }) => {
      const old = part[0][across];
      line.points = withoutDetours(before.points.map((point) => (part.includes(point) ? (across === 0 ? [place, point[1]] : [point[0], place]) : point)));
      if (label && isOn(label, part, across, Math.abs(place - old))) moveLabel(label, across, place);
      if (inTheWay(line, label, drawing) <= before.trouble) return true;
      line.points = before.points;
      if (label) Object.assign(label, before.label);
      return false;
    });
    if (done) i = 0;
  }
}

const middle = (box: Box, axis: number) => (box.from[axis] + box.to[axis]) / 2;

function isOn(label: Label, [p, q]: Point[], across: 0 | 1, step: number): boolean {
  const at = middle(label, 1 - across);
  return Math.abs(middle(label, across) - p[across]) <= step + 1 && at >= Math.min(p[1 - across], q[1 - across]) - 1 && at <= Math.max(p[1 - across], q[1 - across]) + 1;
}

function moveLabel(label: Label, across: 0 | 1, place: number): void {
  const by = place - middle(label, across);
  const moved = (point: Point): Point => (across === 0 ? [point[0] + by, point[1]] : [point[0], point[1] + by]);
  Object.assign(label, { from: moved(label.from), to: moved(label.to), moved: moved(label.moved) });
}

const legs = (points: Point[]): Box[] => points.slice(1).map((point, i) => ({
  from: [Math.min(point[0], points[i][0]), Math.min(point[1], points[i][1])],
  to: [Math.max(point[0], points[i][0]), Math.max(point[1], points[i][1])],
}));

/** True if two boxes are closer than `distance`. With -1, they have to overlap by more than an edge. */
const meet = (a: Box, b: Box, distance: number) => [0, 1].every((axis) => a.from[axis] < b.to[axis] + distance && b.from[axis] < a.to[axis] + distance);

/** The number of collisions in a drawing, as counted by `inTheWay`. */
export const trouble = (drawing: Drawing) =>
  drawing.lines.reduce((sum, line) => sum + inTheWay(line, drawing.labels.find((one) => one.of === line.of), drawing), 0);

/**
 * Counts the collisions of a line and its label with other boxes, labels and lines. Being too close counts once, and
 * touching counts twice.
 */
function inTheWay(line: Line, label: Label | undefined, { nodes, labels, lines }: Drawing): number {
  const own = legs(line.points);
  const others = lines.filter((one) => one !== line).flatMap((one) => legs(one.points));
  const otherLabels = labels.filter((one) => one !== label);
  const upright = (leg: Box) => near(leg.from[0], leg.to[0]);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const met = (a: Box, b: Box, distance: number) => Number(meet(a, b, distance)) + Number(meet(a, b, Math.min(distance, 1)));
  return sum(own.flatMap((leg) => [
    ...nodes.filter((node) => !line.ends.includes(node.id)).map((node) => met(leg, node, -1)),
    ...otherLabels.map((one) => met(leg, one, 0)),
    ...others.map((other) => met(leg, other, upright(leg) === upright(other) ? APART : 1)),
  ])) + (label ? sum([...nodes, ...otherLabels, ...others].map((one) => met(label, one, APART / 2))) : 0);
}
