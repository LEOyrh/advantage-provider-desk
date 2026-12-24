// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { readFileSync, writeFileSync } from "node:fs";

/**
 * Draws the counties of Oklahoma once, into src/geo/counties.ts, so the site needs no map library. The borders are the
 * cartographic boundary files of the Census Bureau, 2017 edition, from the package us-atlas (ISC).
 *
 *   npm run map
 */

type Point = [number, number];
interface Atlas {
  arcs: Point[][];
  transform: { scale: Point; translate: Point };
  objects: { counties: { geometries: { id: string; properties: { name: string }; type: "Polygon" | "MultiPolygon"; arcs: number[][] | number[][][] }[] } };
}

const OKLAHOMA = "40";
const WIDTH = 840;
const PAD = 4;
/** In pixels of the drawing. Less than this off a line cannot be seen. */
const CLOSE_ENOUGH = 0.4;

const atlas = JSON.parse(readFileSync("node_modules/us-atlas/counties-10m.json", "utf8")) as Atlas;
const counties = atlas.objects.counties.geometries.filter(({ id }) => id.startsWith(OKLAHOMA));

/** Each border is there once, as steps from its first point, and both of its counties use it. */
const border = (steps: Point[]): Point[] => {
  let x = 0;
  let y = 0;
  return steps.map(([dx, dy]) => [(x += dx) * atlas.transform.scale[0] + atlas.transform.translate[0], (y += dy) * atlas.transform.scale[1] + atlas.transform.translate[1]]);
};
const used = new Set(counties.flatMap(({ arcs }) => (arcs as number[][]).flat(2).map((i) => (i < 0 ? ~i : i))));
const degrees = new Map([...used].map((i) => [i, border(atlas.arcs[i])]));

// In a state this small, a degree of longitude has the same length everywhere.
const all = [...degrees.values()].flat();
const west = Math.min(...all.map(([x]) => x));
const east = Math.max(...all.map(([x]) => x));
const north = Math.max(...all.map(([, y]) => y));
const south = Math.min(...all.map(([, y]) => y));
const squeeze = Math.cos((((north + south) / 2) * Math.PI) / 180);
const scale = (WIDTH - 2 * PAD) / ((east - west) * squeeze);
const HEIGHT = Math.ceil((north - south) * scale + 2 * PAD);
const draw = ([x, y]: Point): Point => [PAD + (x - west) * squeeze * scale, PAD + (north - y) * scale];

/** Leaves out the points that make no difference (Douglas and Peucker). The ends stay, so neighbors still meet. */
function simplify(points: Point[]): Point[] {
  const [a, b] = [points[0], points[points.length - 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const off = ([x, y]: Point) => (length === 0 ? Math.hypot(x - a[0], y - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length);
  let far = 0;
  for (let i = 1; i < points.length - 1; i++) if (off(points[i]) > off(points[far])) far = i;
  if (far === 0 || off(points[far]) <= CLOSE_ENOUGH) return [a, b];
  return [...simplify(points.slice(0, far + 1)).slice(0, -1), ...simplify(points.slice(far))];
}
const lines = new Map([...degrees].map(([i, points]) => [i, simplify(points.map(draw))]));

const ring = (arcs: number[]): Point[] => arcs.flatMap((i) => (i < 0 ? [...lines.get(~i)!].reverse() : lines.get(i)!).slice(1));
/** Twice the area, and the middle of the area. */
function middle(points: Point[]): { area: number; at: Point } {
  let area = 0;
  let x = 0;
  let y = 0;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    const part = x1 * y2 - x2 * y1;
    area += part;
    x += (x1 + x2) * part;
    y += (y1 + y2) * part;
  });
  return { area: Math.abs(area), at: [x / (3 * area), y / (3 * area)] };
}

const round = (n: number) => Math.round(n * 10) / 10;
const rows = counties
  .map(({ properties, type, arcs }) => {
    const rings = (type === "Polygon" ? [arcs as number[][]] : (arcs as number[][][])).map(([outside]) => ring(outside));
    const { at } = rings.map(middle).sort((a, b) => b.area - a.area)[0];
    const path = rings.map((points) => `M${points.map((point) => point.map(round).join(" ")).join("L")}Z`).join("");
    return { name: properties.name, at: at.map(round), path };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

writeFileSync(
  "src/geo/counties.ts",
  `// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
// Made by scripts/map.ts from the Census Bureau's county borders, 2017 edition. Do not edit it here.

export const MAP = { width: ${WIDTH}, height: ${HEIGHT} } as const;

/** Every county of Oklahoma: its outline, and a point in the middle for a label. */
export const COUNTIES: { name: string; at: [number, number]; path: string }[] = [
${rows.map(({ name, at, path }) => `  { name: ${JSON.stringify(name)}, at: [${at.join(", ")}], path: "${path}" },`).join("\n")}
];
`,
);
console.log(`${rows.length} counties, ${WIDTH} by ${HEIGHT}`);
